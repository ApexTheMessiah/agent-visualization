// The board's MCP server for one manager session (spec 12, 14a), over stdio. Hand-rolled JSON-RPC, no SDK.
// The claude CLI starts it from the --mcp-config the board passes, with env BOARD_PORT, BOARD_KEY, BOARD_CARD, BOARD_KIND (boss|lead).
// Every call returns at once: You decide a proposal later, and replies and reports come back as messages in the session (a held call would block its queue).
// Except permission: the CLI calls it (--permission-prompt-tool) and it is held until You (or, after 10 minutes, the Boss) decide.
const http = require('http'), { TOOLS, MODELS } = require('../web/logic'), E = process.env;
const STR = { type: 'string' };
const MEMBER = { type: 'object', required: ['name', 'description', 'model', 'tools', 'instructions'], properties: {
  name: { ...STR, description: 'department-role, lower-case, e.g. frontend-styling. A lead is named after its department, e.g. frontend.' },
  kind: { type: 'string', enum: ['agent', 'lead'], description: 'Default agent. Only the Boss proposes leads.' },
  description: { ...STR, description: 'One line (max 300 characters, no double quotes): when to hand it work.' },
  model: { type: 'string', enum: MODELS, description: 'opus plans; sonnet and haiku do the work.' },
  tools: { type: 'array', items: { type: 'string', enum: TOOLS } },
  skills: { type: 'array', items: STR, description: 'Installed skill ids. For an agent, only the project\'s own skills load unless load_my_setup is on for its lead.' },
  instructions: { ...STR, description: 'Its prompt: a real first draft (max 6000 characters) from what you know of the project and the job, never a stub.' },
  load_my_setup: { type: 'boolean', description: 'Leads only: run it with the human\'s own setup (their CLAUDE.md, plugins, hooks, MCP servers).' } } };
const ALL = {
  propose_team: { description: 'Propose new members for your team, changes to members already under you, members to let go (let_go), or changes to your own file (self), to You (the human). Send each member complete. Returns at once: nothing is written until You accept, and You may change a model (Override). You get a message with the decision. A new proposal replaces your pending one. An error says what to fix; fix it and call again. A lead you propose needs WebSearch and WebFetch in its tools, so it can look for skills on the web for its team.',
    inputSchema: { type: 'object', properties: { members: { type: 'array', maxItems: 8, items: MEMBER },
      self: { type: 'object', description: 'Changes to your own file: any of description, instructions, model, tools, skills (skill ids from the installed skills). Fields you leave out stay as they are. You restart with it after You accept.', properties: { description: STR, instructions: STR, model: STR, tools: { type: 'array', items: STR }, skills: { type: 'array', items: STR } } },
      let_go: { type: 'array', maxItems: 8, description: 'Members of your own team to let go: their cards come off the board and their files are deleted once You accept. A lead lets go its agents; the Boss its leads (with every agent under them, in the same list) and its own agents.',
        items: { type: 'object', required: ['name', 'why'], properties: { name: STR, why: { ...STR, description: 'Why, in one line (max 300 characters).' } } } },
      load_my_setup: { type: 'boolean', description: 'Ask to run yourself with the human\'s own setup (needed for personal or plugin skills on your agents).' }, note: { ...STR, description: 'Why this team, in a few lines.' } } } },
  assign: { description: 'Hand a task to one of your leads. It works in its own session; its final answer comes back to you as a message. Returns at once.',
    inputSchema: { type: 'object', required: ['lead', 'task'], properties: { lead: { ...STR, description: 'The lead\'s card name, e.g. frontend.' }, task: { ...STR, description: 'What to do and what done means.' } } } },
  message_manager: { description: 'Send a message to another manager through the board: a lead, or the Boss if you are a lead. Returns at once; a reply, if any, comes later as a message.',
    inputSchema: { type: 'object', required: ['to', 'text'], properties: { to: { ...STR, description: '"boss" or a lead\'s card name.' }, text: STR } } },
  decide_permission: { description: 'Allow or deny a permission card the board handed to you (a lead waited 10 minutes for You). Decide only what the board asked you about.',
    inputSchema: { type: 'object', required: ['id', 'allow'], properties: { id: { ...STR, description: 'The card id from the board\'s message.' }, allow: { type: 'boolean' }, reason: { ...STR, description: 'Why, in one line. A denied agent sees it.' } } } },
  merge_run: { description: 'When a piece of work is done and checked, merge it into the human\'s branch. The team works in a board worktree; the board commits everything there in one commit, brings in the human\'s new commits, then merges it. If those commits clash with the team\'s work, the conflict is left in the worktree: have a lead fix the files, then call merge_run again. If a file is also changed, uncommitted, in the human\'s checkout, nothing is merged and you are told which files. Refused while a lead is still working. Returns at once.',
    inputSchema: { type: 'object', required: ['summary'], properties: { summary: { ...STR, description: 'One line: what this merge brings, for the commit message.' } } } },
  find_skills: { description: 'Look for skills and plugins that would help you or your agents: installed skills, every marketplace catalog on this PC, and the Claude plugin directory (thousands); GitHub too when little fits, or with web: true. Each result says whether it is installed, and how to install it if not. A skill from GitHub is never installed by you: call find_skills with propose and why, and You (the human) read its files and decide.',
    inputSchema: { type: 'object', properties: { query: { ...STR, description: 'A few words for the know-how you need, like "transcribe audio" or "test driven development".' }, web: { type: 'boolean', description: 'true: search GitHub too, even when skills here fit.' }, propose: { ...STR, description: 'Instead of a search: a skill folder on GitHub to put to You, as owner/repo/path or its github.com link. The board fetches its files for You to read; nothing is installed until You accept.' }, why: { ...STR, description: 'With propose: what the skill would do in this project and which agent would use it, in one or two lines for You.' } } } },
  show_work: { description: 'Show You (the human) the work itself once you signed it off: every mockup or deliverable file (HTML, images, PDFs, documents, code), not a summary. In note give your own suggestion: which one you would pick and why, and what you would still improve. The board checks each file and shows it on the page; a lead under the Boss shows it to the Boss and You. Returns at once; You approve it or send feedback later, as a message. Showing the same title again is the next round. The page shows HTML with no network: fonts, images and scripts from the web do not load there, only files next to the page, so save them in the project. An error says what to fix.',
    inputSchema: { type: 'object', required: ['title', 'files'], properties: { title: { ...STR, description: 'What this is, in a few words (max 120 characters), like "Home page mockups". Use the same title when you show a revised version.' },
      files: { type: 'array', minItems: 1, maxItems: 12, items: STR, description: 'The files, relative to the folder you work in, like mockups/home-a.html. Files next to them (css, images) are served too, so relative links work.' },
      note: { ...STR, description: 'Your own suggestion (max 2000 characters): which one you would pick and why, what you would still improve, and what changed since the last round. You see it beside the work.' } } } },
  log_decision: { description: 'Record a decision you took alone that You (the human) might care about, so You can audit it and overrule it later. Returns at once; nobody gets a turn.',
    inputSchema: { type: 'object', required: ['what', 'why'], properties: { what: { ...STR, description: 'The decision, in one line (max 300 characters).' }, why: { ...STR, description: 'Why, in a line or two (max 600 characters).' } } } },
  permission: { description: 'Board internal: Claude Code asks You for permission through this. Never call it yourself.',
    inputSchema: { type: 'object', properties: { tool_name: STR, input: { type: 'object' }, tool_use_id: STR } } },
};
const mine = (E.BOARD_KIND === 'boss' ? ['propose_team', 'assign', 'message_manager', 'decide_permission', 'merge_run', 'find_skills', 'show_work', 'log_decision', 'permission'] : ['propose_team', 'message_manager', 'find_skills', 'show_work', 'permission']).map(name => ({ name, ...ALL[name] }));
const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');

function call(payload, cb, where = '/api/mcp', timeout = 30e3) {
  const data = JSON.stringify(payload);
  const r = http.request({ host: '127.0.0.1', port: +E.BOARD_PORT, path: where, method: 'POST', agent: false, timeout, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, res => {
    let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d);
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* not json */ } cb(res.statusCode, j); });
  });
  r.on('timeout', () => r.destroy()); r.on('error', () => cb(0, null));
  r.end(data);
}
function handle({ id, method, params }) {
  if (method == 'initialize') return send({ id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'board', version: '0.1.0' } } });
  if (method == 'ping') return send({ id, result: {} });
  if (method == 'tools/list') return send({ id, result: { tools: mine } });
  if (method == 'tools/call') {
    if (!mine.some(t => t.name === params?.name)) return send({ id, result: { isError: true, content: [{ type: 'text', text: 'unknown tool' }] } });
    if (params.name === 'permission') { // held until decided (no timeout); anything but a decision denies, as JSON the CLI can read (step 0)
      const a = params.arguments ?? {};
      return call({ key: E.BOARD_KEY, card: E.BOARD_CARD, tool: a.tool_name, input: a.input, tuid: a.tool_use_id }, (c, j) => {
        const ok = c == 200 && ['allow', 'deny'].includes(j?.behavior);
        send({ id, result: { content: [{ type: 'text', text: JSON.stringify(ok ? j : { behavior: 'deny', message: j?.error || 'The board is not running, so nobody could allow it.' }) }] } });
      }, '/api/perm', 0);
    }
    return call({ key: E.BOARD_KEY, card: E.BOARD_CARD, tool: params.name, args: params.arguments ?? {} }, (c, j) => {
      const ok = c == 200 && typeof j?.result == 'string', text = ok ? j.result : j?.error || (c ? `The board refused it (${c}).` : 'The board is not running.');
      send({ id, result: { ...(!ok && { isError: true }), content: [{ type: 'text', text }] } });
    });
  }
  if (id !== undefined) send({ id, error: { code: -32601, message: 'method not found' } });
}
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { if (l.trim()) handle(JSON.parse(l)); } catch { /* not json: skip */ } } });
process.stdin.on('end', () => process.exit(0));
