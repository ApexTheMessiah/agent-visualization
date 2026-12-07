// Permission cards (spec 13): the CLI asks through the board's MCP server (--permission-prompt-tool) and the call is held until
// You decide. A lead's card that waits 10 minutes goes to the Boss to decide; the Boss's own cards wait for You (user, step 5).
const fs = require('fs'), path = require('path'), SHELL = ['Bash', 'PowerShell'], WAIT = 10 * 60e3;
// What "Always" remembers for a call: a shell command's first two words, any other tool by name. A chain ("a && b | c") is
// split into its commands and gets one rule per command (an array); allowing it then needs a rule for every command in it.
// null: never Always. Kept out: backticks, $(…), $VAR, { } blocks, < and > (other than 2>&1 and >/dev/null), and a command that runs its
// arguments as a command (bash, xargs, ForEach-Object, sudo…), since a rule for it would allow anything behind it
// A flag as the second word gives no rule: "git -C x" would allow every git command (commit, push) in x, so "git -C x <cmd>" keeps
// the folder and the command; Windows flags start with / ("taskkill /PID")
// Deleting or moving gives no rule either: "rm a" would also allow "rm a <anything>"
// head, tail, wc and grep only read, so their rule is the name alone ("x | head -3" asks once, not once per count)
// Wrapped commands (live runs 2026-11-30/12-01: about 150 of 217 clicks were cards that could get no rule): "NAME=v cmd" and "env NAME=v cmd"
// keep the setting's name in the rule ("NOTES_FILE=… node notes.js"), never a setting that changes where programs look (PATH, HOME, NODE_OPTIONS…);
// bash -c "<one command>" is read as that command; a leading cd into the project needs no rule; a command with nothing left to
// generalise may get a rule for exactly itself ("Bash exactly: google-chrome --headless …")
const RISKY = /^(rm|rmdir|del|erase|rd|mv|move|remove-item|move-item|kill|taskkill|stop-process|wmic)$/i;
const NEST = /^(sh|bash|zsh|cmd|powershell|pwsh|wsl|iex|invoke-expression|invoke-command|icm|start-process|start|xargs|eval|exec|env|sudo|nohup|time|timeout|nice|foreach-object|%)$/i;
const KEYW = /^(for|while|until|do|done|if|then|elif|else|fi|case|esac|select|function|in|\[\[|]]|!)$/; // a loop or condition: never split into "commands"
const FILTER = /^(head|tail|wc|grep)$/i;
// Settings that change where programs look for code or settings (the live run's "fake home folder" wrote the real ~/.npmrc): no rule, and the card says so
const SENS = /^(PATH|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|TEMP|TMP|TMPDIR|SHELL|ENV|BASH_ENV|IFS|PS4|PROMPT_COMMAND|SHELLOPTS|BASHOPTS|CDPATH|GLOBIGNORE|COMSPEC|PATHEXT|PSMODULEPATH|LD_\w+|DYLD_\w+|NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|NPM_CONFIG_\w+|PNPM_\w+|YARN_\w+|BUN_\w+|PYTHON\w*|PIP_\w+|VIRTUAL_ENV|CONDA_\w+|PERL5\w*|PERLLIB|RUBY\w*|GEM_\w+|BUNDLE_\w+|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|JAVA_HOME|GIT_\w+|SSH_\w+|GNUPGHOME|XDG_\w+|EDITOR|VISUAL|PAGER|BROWSER|CLAUDE\w*|ANTHROPIC\w*|BOARD_\w+|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|CURL_\w+|WGETRC|PUB_\w+|FLUTTER_\w+|ANDROID_\w+|CARGO_\w+|RUSTUP_\w+|GO\w*|DOTNET_\w+|NUGET_\w+|MAKEFLAGS|DOCKER_\w+|KUBECONFIG|AWS_\w+|AZURE_\w+|GOOGLE_\w+|CHROME_\w+|PUPPETEER_\w+|PLAYWRIGHT_\w+)$/i;
const name = w => w.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat)$/i, ''); // "/usr/bin/rm" and "rm.exe" are rm
const unq = w => w.replace(/^(["'])(.*)\1$/s, '$2');

// ---- The shell reader: a command as its simple commands, each as words, redirects and the separator after it. Bash, or PowerShell (ps) read
// the same way where they agree; anything it cannot read for sure gives { why } and is never guessed. A word: raw (as typed), s (its parts:
// [0, text] or [1, a variable's name]), q (quoted), e (an escape changed its meaning), g (an unquoted * ? [ or { }), t (an unquoted ~ first)
function parse(src, ps = false) {
  const out = [], hd = [], bad = why => ({ why }); let part = { words: [], redir: [], sep: '' }, w = null, rd = null, i = 0;
  const W = () => w ||= { raw: '', s: [], q: false, e: false, g: false, t: false };
  const lit = (s, raw = s) => { const x = W(); x.raw += raw; const l = x.s.at(-1); if (l?.[0] === 0) l[1] += s; else if (s) x.s.push([0, s]); };
  const endw = () => { if (!w) return; if (rd) { rd.to = w; if (rd.op === '<<') hd.push(rd); rd = null; } else part.words.push(w); w = null; };
  const endp = sep => { endw(); if (rd) return false; if (!part.words.length && !part.redir.length) return !sep || sep === '\n' || sep === ';' && !out.length ? true : false; part.sep = sep; out.push(part); part = { words: [], redir: [], sep: '' }; return true; };
  const dollar = () => { // at a $ outside single quotes
    const m = ps ? /^\$(?:\{([^}]+)\}|([A-Za-z_]\w*(?::[A-Za-z_]\w*)?)|([?^$_]))/.exec(src.slice(i)) : /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*)|([0-9?#@*!$_-]))/.exec(src.slice(i));
    if (!m) { if (/^\$(\s|"|$)/.test(src.slice(i))) { lit('$'); i++; return true; } return false; } // a lone $ is text; ${x:-y}, $'…', $(…) are not read
    W().raw += m[0]; w.s.push([1, ps ? 'ps:' + m[0] : m[1] || m[2] || m[3]]); i += m[0].length; return true;
  };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '\\' && !ps) { if (d === '\n') { i += 2; continue; } if (d === undefined) return bad('it ends with a backslash'); lit(d, c + d); w.e = true; i += 2; continue; }
    if (c === "'") { let e = i + 1, t = ''; for (;;) { const k = src.indexOf("'", e); if (k < 0) return bad('a quote is not closed'); t += src.slice(e, k); if (ps && src[k + 1] === "'") { t += "'"; e = k + 2; continue; } e = k; break; }
      lit(t, src.slice(i, e + 1)); w.q = true; i = e + 1; continue; }
    if (c === '"') { W().q = true; w.raw += '"'; i++;
      for (;;) { const k = src[i]; if (k === undefined) return bad('a quote is not closed'); if (k === '"') { w.raw += '"'; i++; break; }
        if (k === '`' || k === '$' && src[i + 1] === '(') return bad('a command inside a command');
        if (k === '$') { if (!dollar()) return bad('a $ form the board cannot read'); continue; }
        if (k === '\\' && !ps && /["\\$`\n]/.test(src[i + 1] || '')) { lit(src[i + 1] === '\n' ? '' : src[i + 1], k + src[i + 1]); w.e = true; i += 2; continue; }
        lit(k); i++; }
      continue; }
    if (c === '`') return bad(ps ? 'a PowerShell escape' : 'a command inside a command');
    if (c === '$') { if (d === '(') return bad('a command inside a command'); if (!dollar()) return bad('a $ form the board cannot read'); continue; }
    if (c === ' ' || c === '\t' || c === '\r') { endw(); i++; continue; }
    if (c === '\n') { if (!endp('\n')) return bad('a redirect with no file'); i++;
      while (hd.length) { const h = hd.shift(), dl = h.to.s.map(x => x[1]).join(''), lines = []; let ok = false; // a here-document: its lines up to the delimiter are the command's input
        while (i <= src.length) { const e = src.indexOf('\n', i), l = src.slice(i, e < 0 ? src.length : e); i = e < 0 ? src.length + 1 : e + 1; if ((h.dash ? l.replace(/^\t+/, '') : l) === dl) { ok = true; break; } lines.push(l); }
        if (!ok) return bad('a here-document with no end'); h.body = lines.join('\n'); if (!h.to.q && /\$\(|`/.test(h.body)) return bad('a command inside a command'); }
      i = Math.min(i, src.length); continue; }
    if (c === '#' && !w) { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue; }
    if (c === '(' || c === ')') return bad('a group in brackets');
    if ((c === '{' || c === '}') && (ps || !w && (!d || /[\s;]/.test(d)))) return bad('a block in braces');
    if (c === '<' || c === '>' || c === '&' && d === '>') { // a redirect, its fd the digit just before it
      if (ps && c === '<') return bad('a < in PowerShell');
      let fd = ''; if (w && /^\d$/.test(w.raw) && !w.q) { fd = w.raw; w = null; } endw(); if (rd) return bad('a redirect with no file');
      const m = /^(&>>|&>|>>|>\||>&|>|<<<|<<-|<<|<&|<>|<\(|>\(|<)/.exec(src.slice(i)); i += m[0].length;
      if (/^(<>|<\(|>\()$/.test(m[0])) return bad('a redirect the board cannot read');
      if (m[0] === '>&' || m[0] === '<&') { const n = /^(\d+|-)/.exec(src.slice(i)); if (!n) return bad('a redirect the board cannot read'); i += n[0].length; part.redir.push({ op: 'dup' }); continue; }
      rd = { op: m[0] === '<<-' ? '<<' : m[0], fd, dash: m[0] === '<<-' }; part.redir.push(rd); continue;
    }
    if (c === '|' || c === '&' || c === ';') {
      const op = src.startsWith('&&', i) ? '&&' : src.startsWith('||', i) ? '||' : src.startsWith(';;', i) ? null : src.startsWith('|&', i) ? '|&' : c;
      if (!op) return bad('a case block'); if (ps && op === '&') return bad('a PowerShell call operator');
      if (!endp(op === '|&' ? '|' : op) || (op !== ';' && op !== '&' && !out.length)) return bad('a chain with a missing command'); i += op.length; continue;
    }
    if (c === '!' && !w && !part.words.length) return bad('a negation');
    if (!w && c === '~') { W().t = true; }
    if ('*?['.includes(c) || c === '{' || c === '}') W().g = true;
    lit(c); i++;
  }
  const last = out.at(-1); endw();
  if (rd) return bad('a redirect with no file');
  if (hd.length) return bad('a here-document with no end');
  if (part.words.length || part.redir.length) out.push(part); else if (last && /^(&&|\|\||\|)$/.test(last.sep)) return bad('a chain with a missing command');
  return out.length ? { parts: out } : bad('it is empty');
}
const val = (w, vars) => { let v = ''; for (const [k, s] of w.s) { if (!k) v += s; else if (vars && Object.hasOwn(vars, s) && vars[s] != null) v += vars[s]; else return null; } return v; }; // null: a variable the board cannot know
const ASG = /^[A-Za-z_]\w*=/, ENVT = /^[A-Za-z_]\w*=…$/; // an assignment; the setting's name as a rule keeps it

// Each command of a chain as its words, as typed, a quoted text being one word ("C:/Agent Visualization"), settings first as NAME=….
// null: not readable safely for a rule
function segs(input, bash = true, depth = 0) {
  const c = typeof input?.command == 'string' ? input.command : '', r = c.trim() ? parse(c, !bash) : null;
  if (!r || r.why) return null;
  const out = [];
  for (const p of r.parts) {
    if (p.sep === '\n') return null; // two lines: the card's one line could hide the second
    if (p.redir.some(x => x.op !== 'dup' && !(/^[12]?>$/.test(x.op) && /^(\/dev\/null|\$null)$/i.test(x.to.raw)))) return null;
    if (p.words.some(w => w.s.some(s => s[0] === 1) || !bash && /\\$/.test(w.raw))) return null; // a variable whose value a rule could not pin; "a\ b" in PowerShell is two words
    if (p.words.some((w, i) => w.e && (i === 0 || !LIST.test(name(p.words[0].raw))))) return null; // an escape: only in what a listing lists (C:\x in Git Bash is C:x, and a listing shows names)
    let w = p.words.map(x => x.raw), k = 0; const env = [];
    const take = () => { while (k < w.length && ASG.test(w[k])) env.push(w[k++].split('=')[0]); };
    take(); if (k < w.length && /^env$/i.test(name(w[k]))) { k++; take(); }
    if (env.some(n => SENS.test(n))) return null;
    w = w.slice(k);
    if (!w.length) { if (env.length) continue; return null; } // a setting alone: nothing to remember
    if (bash && !depth && !env.length && /^(ba|da|z)?sh$/i.test(name(w[0])) && w.length === 3 && w[1] === '-c') { // bash -c "<a command>": that command
      const s = segs({ command: val(p.words[2]) ?? '' }, true, 1); if (!s) return null; out.push(...s); continue;
    }
    if (NEST.test(name(w[0])) || KEYW.test(w[0])) return null;
    out.push([...env.map(n => n + '=…'), ...w]);
  }
  return out.length ? out : null;
}
function ruleOne(tool, w0) {
  const e = w0.findIndex(x => !ENVT.test(x)), pre = w0.slice(0, e), w = w0.slice(e), at0 = pre.length ? pre.join(' ') + ' ' : '';
  const n = name(w[0]), at = /^git$/i.test(n) && w[1] === '-C' ? 3 : 1;
  if (RISKY.test(n) || !w[at] && at > 1) return null; // "git -C x" alone would allow every git command in x
  if (FILTER.test(n)) return `${tool}: ${at0}${w[0]}`;
  return /^(-|\/\/?[a-z?]+$)/i.test(w[at] || '') ? null : `${tool}: ${at0}${w.slice(0, at + 1).join(' ')}`;
}
// A "cd" into the project (with at): it only moves where the next commands run, so it needs no rule; the next ones are judged from there
const cdIn = (w, at) => w.length === 2 && /^(cd|chdir|pushd|set-location|sl)$/i.test(name(w[0])) && inside(unq(w[1]), at);
const moved = (w, at) => ({ ...at, cwd: pth(at).resolve(at.cwd, unq(w[1])) });
// exact: a command whose words give no rule gets one for exactly itself ("Bash exactly: rm -rf build"); the card offers it as a second choice
function ruleOf(tool, input, at = null, exact = false) {
  if (!SHELL.includes(tool)) return tool;
  const s = segs(input, tool === 'Bash'); if (!s) return null;
  const r = []; let a = at;
  for (const w of s) { if (a && cdIn(w, a)) { a = moved(w, a); continue; } const x = ruleOne(tool, w); if (x == null && !exact) return null; r.push(x ?? `${tool} exactly: ${w.join(' ')}`); }
  const u = [...new Set(r)]; return !u.length ? null : u.length === 1 ? u[0] : u;
}
// Basic calls never ask (user, 2026-11-19: "stop it from asking me for basic things"). at: { roots, cwd, os? }: the folders a manager
// may read in (the project, its board worktree, the skills it can load) and the folder its session runs in. os ('win32' or 'posix', for the
// tests): judge paths as that system does, without looking at the disk
// The real path (links, junctions and 8.3 short names resolved) of p, its missing last parts (a Glob pattern) kept as written: a link in
// the project to a folder outside is outside, and C:\Users\RUNNER~1\x is C:\Users\runneradmin\x. Windows folds case, other systems do not
const pth = at => at?.os ? path[at.os] : path, win = at => (at?.os || process.platform) === 'win32';
function real(p, P = path) {
  if (P !== path) return P.resolve(p); // another system's path: nothing on this disk to resolve
  const rest = []; let q = path.resolve(p);
  for (;;) { try { return path.join(fs.realpathSync.native(q), ...rest); } catch { const up = path.dirname(q); if (up === q) return path.resolve(p); rest.unshift(path.basename(q)); q = up; } }
}
const fold = (s, w = process.platform === 'win32') => w ? s.toLowerCase() : s;
function inside(p, at) {
  if (!at || typeof p != 'string' || !p || /(^|[^\w-])~|[$%]/.test(p) || /^[a-z][\w+.-]+:/i.test(p) && !(win(at) && /^[a-z]:[\\/]/i.test(p))) return false; // a ~ that starts a word or part, $ %: expanded by the shell (a ~ inside a part is an 8.3 short name, C:\Users\RUNNER~1); a URL or shell: link
  if (win(at) && /^[a-z]:(?![\\/])/i.test(p)) return false; // C:x is relative to drive C's own current folder, which the board does not know
  const P = pth(at), w = win(at), a = fold(real(P.resolve(at.cwd, p), P), w);
  return at.roots.some(r => { const R = fold(real(r, P), w).replace(/[\\/]+$/, ''); return a === R || a.startsWith(R + P.sep); });
}
const LIST = /^(ls|dir|pwd|where|which|get-childitem|gci|get-location|test-path)$/i; // they show names or whether a path exists, never contents (live run 5: a tester asked 4 cards to check that Chrome and Edge exist)
const GIT_RO = /^(status|log|diff|show|ls-files|rev-parse|blame|check-ignore|shortlog|describe)$/i;
const VIEW = /\.(html?|md|txt|pdf|png|jpe?g|gif|svg|webp|csv)$/i; // opens for looking; .bat, .lnk, .url would run
function basicCmd(w, at) {
  const n = name(w[0]);
  if (cdIn(w, at)) return true;
  if (LIST.test(n)) return true;
  if (/^(explorer|invoke-item|ii)$/i.test(n)) return w.length === 2 && VIEW.test(unq(w[1])) && inside(unq(w[1]), at);
  if (!/^git$/i.test(n)) return false;
  const k = w[1] === '-C' ? 3 : 1;
  if (k === 3 && !inside(unq(w[2] || ''), at)) return false;
  if (w.some(x => x === '-c' || /^--(output|ext-diff|exec)/i.test(x))) return false; // they write a file or run a program
  return GIT_RO.test(w[k] || '') || /^(branch|remote)$/i.test(w[k] || '') && w.slice(k + 1).every(x => /^(-a|-r|-v|-vv|--list|--all|--show-current)$/.test(x));
}
function basic(tool, input, at) {
  const i = input || {};
  if (tool === 'Read') return inside(i.file_path, at);
  if (tool === 'Grep') return inside(i.path || '.', at);
  if (tool === 'Glob') { const base = i.path || '.'; return inside(base, at) && typeof i.pattern == 'string' && inside(pth(at).resolve(at?.cwd || '', base, i.pattern), at); }
  return false;
}
// A saved rule allows a command that starts with it ("Bash: ls" allows "ls -la"); a "… exactly:" rule only that command; a chain needs, for each
// of its commands, a rule or a basic command (a cd into the project moves where the rest is judged). Without at, only the rules count
const allows = (rules, tool, input, at = null) => {
  const ok = r => (rules || []).some(x => r === x || r.startsWith(x + ' '));
  if (!SHELL.includes(tool)) return ok(tool) || basic(tool, input, at);
  const s = segs(input, tool === 'Bash'); let a = at;
  return !!s && s.every(w => { if (a && cdIn(w, a)) { a = moved(w, a); return true; } return ok(`${tool}: ${w.join(' ')}`) || (rules || []).includes(`${tool} exactly: ${w.join(' ')}`) || !!a && basicCmd(w, a); });
};

// A saved Always rule that lets a manager run other programs or delete things (the page warns about it): a whole shell tool, or a
// command that runs scripts or packages, or rewrites or pushes git history. A setting before the command (NAME=…) and "exactly" change nothing
const BROAD = /^(npm (run|exec)|pnpm|yarn|npx|node|python3?|py|find|git (push|reset|clean|checkout|rebase|rm)|source|\.|rm|rmdir|del|erase|rd|unlink|remove-item|mv|move|move-item)$/i;
function broad(rule) {
  if (SHELL.includes(rule)) return true;
  const m = /^(Bash|PowerShell)(?: exactly)?: (.*)$/s.exec(String(rule)), w = m ? (m[2].match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) || []).filter(x => !ENVT.test(x)) : [];
  if (!w.length) return false;
  const n = name(w[0]), k = /^git$/i.test(n) && w[1] === '-C' ? 3 : 1; // "git -C <dir> push" is git push
  return BROAD.test(n) || BROAD.test(`${n} ${w[k] || ''}`);
}

// ---- What a call touches, in plain words, by rules (never a model): the card says it first and keeps the command under "Show command".
// It never says "safe": it says what each part does and what it could not tell. touch(tool, input, at) -> {
//   sum: the first line, list: every line, a: the first line as an action ("run the tests", for "Allow: …"), kinds: what it does (KIND),
//   full: read to the end with every path and program known, own: every program it runs is the project's own (its tests, its scripts),
//   grp: a key that cards of the same kind and target share (null: never grouped), out / hosts: the paths outside the project, the hosts }
const KIND = ['out', 'del', 'push', 'inst', 'net', 'env', 'gitx', 'unk', 'run', 'rout', 'git', 'write', 'read']; // most telling first
const MARK = { out: 'Outside the project', del: 'Deletes', push: 'Sends out', inst: 'Installs', net: 'Internet', env: 'Settings', gitx: 'Cannot be undone', unk: 'Cannot tell', run: 'Runs a program', rout: 'Reads outside' };
const PROT = /^(\.git([\\/]|$)|\.claude[\\/](?!worktrees[\\/])|\.npmrc$|\.yarnrc|\.pypirc$)/i; // inside, but they change how git, the CLI or npm behave here
const short = s => s.length <= 64 ? s : (x => x.length > 4 ? [...x.slice(0, 3), '…', ...x.slice(-2)].join(s.includes('\\') && !s.includes('/') ? '\\' : '/') : s.slice(0, 30) + '…' + s.slice(-30))(s.split(/[\\/]/));
const hostOf = u => /^[a-z][\w+.-]*:\/\/(?:[^/?#\s@]*@)?(\[[^\]]+\]|[^/:?#\s]+)/i.exec(u || '')?.[1]?.toLowerCase() || null;
const TESTS = /^(pytest|py\.test|jest|vitest|mocha|ava|tap|karma|phpunit|rspec|ctest)$/i, CHECKS = /^(tsc|eslint|prettier|stylelint|black|ruff|flake8|mypy|pylint|rubocop|biome|svelte-check|vue-tsc|shellcheck|markdownlint|htmlhint)$/i;
const BROWSER = /^(google-chrome(-stable|-beta)?|chrome|chromium(-browser)?|msedge|microsoft-edge|brave(-browser)?)$/i;
const NOOP = /^(echo|printf|true|false|:|sleep|exit|return|wait|test|\[|shift|unset|type|hash|read|clear|cls|write-host|write-output|out-null|out-host|start-sleep|get-date|whoami|id|hostname|uname|nproc|locale|tty|seq|basename|dirname|history|jobs|umask|get-location|pwd|split-path|join-path)$/i;
const READS = /^(cat|tac|head|tail|less|more|wc|nl|od|xxd|hexdump|strings|file|stat|du|df|tree|ls|dir|ll|diff|cmp|comm|md5sum|sha\d*sum|cksum|b2sum|base64|realpath|readlink|grep|egrep|fgrep|rg|ag|ack|jq|yq|column|cut|paste|fold|fmt|expand|unexpand|uniq|tr|rev|sort|get-content|gc|select-string|sls|get-childitem|gci|get-item|gi|test-path|resolve-path|get-filehash|measure-object|select-object|sort-object|format-table|format-list|out-string|convertfrom-json|convertto-json|fc-list|fc-match|identify|pdfinfo|where|which|printenv|find|findstr|lsof|ps|top|free|uptime|env|tasklist|get-process)$/i;
const VALS = { head: 'nc', tail: 'nc', grep: 'efmABCd', egrep: 'efmABC', fgrep: 'efmABC', rg: 'egtTfmABCM', cut: 'dfcb', sort: 'kto', uniq: 'fs', column: 'stc', diff: 'U', du: 'd', tree: 'LIP', ls: 'IwT', xxd: 'lcsg', od: 'tAjN', jq: '', mkdir: 'm', chmod: '', ln: 'St', cp: 'tS', mv: 'tS', install: 'mogt', tar: 'fCbHT', unzip: 'dxP', zip: 'bnxi', sed: 'efl', awk: 'Fvf', curl: 'oXHdFTuAerbcKxwmEDYyzCQ', wget: 'OoPaeUiTtwYQ', ssh: 'iLlpoFJWbcDeEmOQRSw', scp: 'iPoFJlScD', git: 'C' };

function touch(tool, input, at) {
  const i = input || {}, E = [], cx = { at, ps: tool === 'PowerShell', cwd: at?.cwd ?? null, vars: { HOME: '~', PWD: at?.cwd ?? null, USERPROFILE: '~' }, depth: 0, full: true, own: true };
  if (SHELL.includes(tool)) shell(typeof i.command == 'string' ? i.command : '', cx, E);
  else if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) pathFx(cx, E, 'write', i.file_path ?? i.notebook_path ?? null);
  else if (tool === 'Read') pathFx(cx, E, 'read', i.file_path ?? null);
  else if (tool === 'Grep' || tool === 'Glob') { pathFx(cx, E, 'read', i.path || '.'); if (tool === 'Glob' && typeof i.pattern == 'string' && /(^|[\\/])\.\.([\\/]|$)|^[\\/~]|^[a-z]:/i.test(i.pattern)) pathFx(cx, E, 'read', i.pattern.replace(/[*?[{].*$/, '') || '.'); }
  else if (tool === 'WebFetch') E.push({ k: 'net', h: hostOf(i.url), t: `Fetches a page from ${hostOf(i.url) || 'the internet'}` });
  else if (tool === 'WebSearch') E.push({ k: 'net', t: `Searches the web for “${String(i.query ?? '').slice(0, 80)}”` });
  else { E.push({ k: 'unk', t: `Uses the tool ${tool}: the board cannot tell what it touches` }); cx.full = false; }
  return sumUp(E, cx, tool);
}
// a path's effect: inside the project (read, write, del) or outside it (rout, out, del + out); a path the board cannot work out counts as outside
function pathFx(cx, E, k, v, t) {
  const L = where(v, cx); if (!L) return null;
  const kk = k === 'del' ? 'del' : L.in ? (k === 'write' && PROT.test(L.rel) ? 'env' : k) : k === 'read' ? 'rout' : 'out';
  const fx = { k: kk, p: L.show, in: L.in, ...(kk === 'env' && { t: `Changes the project's settings: ${L.show}` }), ...(t && { t: t(L.show) + (L.in || k !== 'write' ? '' : ', OUTSIDE the project') }) };
  if (k === 'del' && !L.in) fx.out = true;
  if (L.unknown) cx.full = false;
  E.push(fx); return fx;
}
function where(v, cx) {
  if (v == null) return { in: false, show: 'a path the board cannot work out', unknown: true };
  let p = String(v); const at = cx.at, P = pth(at), W = win(at);
  if (/^\/dev\/(null|stdout|stderr|tty|fd\/[0-2])$/.test(p) || cx.ps && /^\$null$/i.test(p) || p === '-') return null; // nowhere: no file
  if (/^file:\/\//i.test(p)) { p = decodeURIComponent(p.replace(/^file:\/\/(localhost)?/i, '').replace(/[?#].*$/, '')); if (W && /^\/[a-z]:/i.test(p)) p = p.slice(1); }
  if (W && !cx.ps && /^\/[a-z](\/|$)/i.test(p)) p = p[1] + ':' + (p.slice(2) || '/'); // Git Bash: /c/Users is C:\Users
  const show = short(String(v).replace(/^file:\/\//i, ''));
  if (/^~/.test(p)) return { in: false, show };
  if (cx.cwd == null && !P.isAbsolute(p)) return { in: false, show: show + ' (in a folder the board cannot work out)', unknown: true };
  if (/(^|[\\/])\.[*?[]|[{}]/.test(p)) return { in: false, show, unknown: true }; // .* matches .. ; {a,b} expands
  if (!at || !inside(p, { ...at, cwd: cx.cwd })) return { in: false, show };
  const u = real(P.resolve(cx.cwd, p), P), abs = fold(u, W), root = at.roots.map(r => fold(real(r, P), W).replace(/[\\/]+$/, '')).filter(R => abs === R || abs.startsWith(R + P.sep)).sort((a, b) => b.length - a.length)[0];
  let rel = P.relative(root, abs) || '.'; if (rel !== '.' && u.length === abs.length) rel = u.slice(u.length - rel.length); // shown as spelled (Windows folds case only to compare)
  return { in: true, show: short(rel === '.' ? 'the project folder' : rel.split(P.sep).join('/')), rel };
}
const vs = (ws, cx) => ws.map(w => val(w, cx.vars));
// one shell command line: its parts in order, the folder and plain settings followed from one to the next
function shell(src, cx, E) {
  const r = parse(src, cx.ps);
  if (r.why) { E.push({ k: 'unk', t: `Could not tell what it does: ${r.why}` }); cx.full = false; return; }
  for (const p of r.parts) {
    let ws = p.words, v = vs(ws, cx); const env = [];
    // a loop or condition: the commands in it are still said, with its loop setting unknown, and the whole is never "fully read"
    while (ws.length && KEYW.test(ws[0].raw) && !ws[0].q) {
      if (!cx.loop) { cx.loop = true; E.push({ k: 'unk', t: 'Could not tell everything it does: it has a loop or condition, so the commands below may run many times or not at all' }); } cx.full = false;
      if (/^(for|select)$/.test(ws[0].raw)) { if (ws[1]) cx.vars[ws[1].raw] = null; ws = []; v = []; break; }
      if (/^(case|function)$/.test(ws[0].raw)) { E.push({ k: 'unk', t: `Could not tell what it does: a ${ws[0].raw} block` }); ws = []; v = []; break; }
      ws = ws.slice(1); v = v.slice(1);
    }
    if (!ws.length && !p.redir.length) continue;
    while (ws.length && ASG.test(ws[0].raw) && !ws[0].raw.startsWith('=')) { const [n] = ws[0].raw.split('='); env.push([n, val({ s: ws[0].s.map((x, k) => k ? x : [0, x[1].slice(n.length + 1)]).filter(x => x[1] !== '' || x[0]) }, cx.vars)]); ws = ws.slice(1); v = v.slice(1); }
    for (const x of p.redir) if (x.op === '<') pathFx(cx, E, 'read', val(x.to, cx.vars)); else if (x.op !== 'dup' && x.op !== '<<' && x.op !== '<<<') pathFx(cx, E, 'write', val(x.to, cx.vars));
    const stdin = p.redir.find(x => x.op === '<<' || x.op === '<<<');
    if (!ws.length) { for (const [n, x] of env) { setting(cx, E, n, x, true); cx.vars[n] = x; } continue; } // NAME=value alone: a shell setting for what follows
    for (const [n, x] of env) setting(cx, E, n, x, false);
    one(ws, v, cx, E, stdin);
    cx.vars._ = v.at(-1) ?? null; // $_: the last word of the command before
  }
}
function setting(cx, E, n, x, keep) { // a setting given to a command (or kept for the rest of the line): one that changes where programs look is said; a path outside the project too
  if (SENS.test(n)) { E.push({ k: 'env', t: `Changes where programs look for their settings or code: ${n}${x != null ? '=' + short(x) : ''}` }); if (keep && /^(HOME|USERPROFILE)$/i.test(n)) cx.vars[n] = x; return; }
  if (x != null && /^(~|\.\.?[\\/]|[\\/]|[a-z]:[\\/]|\$)/i.test(x)) { const L = where(x, cx); if (L && !L.in) E.push({ k: 'out', p: L.show, t: `Points ${n} at a path outside the project: ${L.show}` }); }
}
const pos = (a, vals = '') => { const o = []; for (let k = 0; k < a.length; k++) { const x = a[k]; if (x != null && /^-/.test(x) && x !== '-') { if (/^-[^-]/.test(x) && vals.includes(x.at(-1)) && x.length === 2) k++; continue; } o.push(k); } return o; }; // the indexes of the words that are not flags (or a flag's value)
function one(ws, v, cx, E, stdin) {
  const raw = ws.map(w => w.raw), n0 = v[0];
  if (n0 == null) { E.push({ k: 'unk', t: 'Could not tell what it does: the program name comes from a setting' }); cx.full = false; return; }
  let n = name(n0).toLowerCase().replace(/^(python|pip|py|node|ruby|perl|php)\d[\d.]*$/, '$1');
  const a = v.slice(1), ar = ws.slice(1), R = x => pathFx(cx, E, 'read', x), Wr = (x, t) => pathFx(cx, E, 'write', x, t), D = x => pathFx(cx, E, 'del', x);
  const run = (t, own, p) => { const f = p !== undefined ? where(p, cx) : null; const o = own && (p === undefined || !!f?.in) && !!where('.', cx)?.in; if (!o) cx.own = false; E.push({ k: 'run', t, own: o }); };
  const unk = t => { E.push({ k: 'unk', t: 'Could not tell what it does: ' + t }); cx.full = false; };
  const net = (u, push, t) => E.push({ k: push ? 'push' : 'net', h: hostOf(u) || u, t });
  const P = vals => pos(a, vals).map(k => a[k]), has = re => a.some(x => x != null && re.test(x));
  // wrappers: the command they run is judged
  if (n === 'env' && !cx.ps) { let k = 0; while (k < a.length && /^-/.test(a[k] ?? '')) k += a[k] === '-u' ? 2 : 1; while (k < a.length && ASG.test(ar[k].raw)) { const [nm] = ar[k].raw.split('='); setting(cx, E, nm, a[k]?.slice(nm.length + 1) ?? null, false); k++; } if (k >= a.length) return; return one(ar.slice(k), a.slice(k), cx, E, stdin); }
  if (/^(timeout|time|nice|nohup|command|builtin|stdbuf)$/.test(n) && !cx.ps) {
    if (n === 'command' && has(/^-[vV]$/)) return; let k = 0;
    while (k < a.length && /^-/.test(a[k] ?? '')) k += /^-[nsk]$/.test(a[k]) ? 2 : 1;
    if (n === 'timeout') k++; if (n === 'nohup') Wr('nohup.out');
    return k < a.length ? one(ar.slice(k), a.slice(k), cx, E, stdin) : undefined;
  }
  if (/^(ba|da|z|k)?sh$/.test(n) && !cx.ps) {
    const c = a.findIndex(x => /^-[a-z]*c$/.test(x ?? ''));
    if (c >= 0) { if (a[c + 1] == null || cx.depth > 1) return unk('a command in a setting or nested too deep'); const sub = { ...cx, vars: { HOME: cx.vars.HOME, PWD: cx.cwd, USERPROFILE: '~' }, depth: cx.depth + 1 }; shell(a[c + 1], sub, E); cx.full &&= sub.full; cx.own &&= sub.own; return; }
    const f = P('o')[0]; if (f === undefined) return stdin ? run('Runs a shell script written in the command', false) : unk('a shell that reads its commands from elsewhere');
    return run(`Runs the script ${where(f, cx)?.show ?? f}`, true, f);
  }
  if (/^(cd|chdir|pushd|popd|set-location|sl)$/.test(n)) { const d = n === 'popd' ? null : a.filter(x => x !== '--' && x !== '-LiteralPath' && x !== '-Path')[0], t = d === undefined ? '~' : d;
    const L = t == null || t === '-' ? null : where(t, cx); // judged from where it was
    cx.cwd = !L || L.unknown || /^~/.test(t) ? null : pth(cx.at).resolve(cx.cwd, String(t).replace(/^file:\/\//i, '')); cx.vars.PWD = cx.cwd;
    if (!L || !L.in) E.push({ k: 'rout', p: L?.show ?? 'a folder the board cannot work out', t: `Works in a folder outside the project: ${L?.show ?? 'one the board cannot work out'}` });
    if (!L || L.unknown) cx.full = false;
    return; }
  if (/^(export|declare|typeset|local|readonly|set)$/.test(n) && !cx.ps) { for (let k = 0; k < a.length; k++) if (ASG.test(ar[k].raw)) { const [nm] = ar[k].raw.split('='); const x = a[k]?.slice(nm.length + 1) ?? null; setting(cx, E, nm, x, true); cx.vars[nm] = x; } return; }
  if (n === 'date') return a.some(x => x != null && !/^\+/.test(x)) ? unk('date with settings (it can set the clock)') : undefined;
  if (NOOP.test(n)) return;
  if (/^(source|\.)$/.test(n)) return run(`Runs the settings script ${where(a[0], cx)?.show ?? 'it names'}`, false, a[0]);
  if (/^(sudo|doas|su|runas|pkexec)$/.test(n)) return unk('it runs as administrator');
  if (/^(xargs|parallel|watch|eval|exec|iex|invoke-expression|invoke-command|icm|start-process|saps|foreach-object|%|cmd|powershell|pwsh|wsl|nohup|script|expect|alias)$/.test(n)) return unk(`${n} runs commands the board cannot see`);
  if (/^(kill|pkill|killall|taskkill|stop-process|spps|wmic|shutdown|reboot|systemctl|service|launchctl|sc)$/.test(n)) return unk(`${n} stops or changes running programs`);
  if (n === 'git') return gitFx(a, ar, cx, E, unk, run, net, R, Wr, D);
  if (BROWSER.test(n)) return browser(a, cx, E, unk, R, Wr, net);
  if (n === 'find') { const s = []; let k = 0; while (k < a.length && a[k] != null && !/^[-(!]/.test(a[k])) s.push(a[k++]); if (!s.length) s.push('.');
    if (has(/^-(exec|execdir|ok|okdir)$/)) return unk('find runs a command on each file it finds');
    for (let j = k; j < a.length; j++) if (/^-f(print|print0|printf|ls)$/.test(a[j] ?? '')) Wr(a[j + 1]);
    return void s.forEach(has(/^-delete$/) ? D : R); }
  if (n === 'sed') { const sc = a.findIndex(x => x === '-e' || x === '--expression' || x === '-f'); const ps = pos(a, 'efl'), files = (sc >= 0 ? ps : ps.slice(1)).map(k => a[k]), script = sc >= 0 ? a[sc + 1] : a[ps[0]];
    if (script == null || /(^|[;\n{}\s0-9$,/])[ewWrR](\s|$|;)|\/[gpiImMe0-9]*[we](\s|$)/.test(script) || has(/^-f$/)) return unk('a sed script that can read, write or run other things');
    return void files.forEach(has(/^(-i|--in-place)/) ? x => Wr(x) : R); }
  if (/^g?awk$/.test(n)) { const ps = pos(a, 'Fvf'), s = a[ps[0]]; if (has(/^-f$/) || s == null || /system|getline|>|\||close|fflush/.test(s)) return unk('an awk program that can write or run other things'); return void ps.slice(1).forEach(k => R(a[k])); }
  if (READS.test(n)) {
    if (/^(tr|env|printenv|ps|top|free|uptime|lsof|tasklist|get-process|which|where|measure-object|select-object|sort-object|format-table|format-list|out-string|convertfrom-json|convertto-json|fc-list|fc-match|df)$/.test(n)) return;
    const k = pos(a, VALS[n] || ''), out = n === 'sort' ? a.findIndex(x => x === '-o' || /^--output/.test(x ?? '')) : -1;
    if (out >= 0) Wr(a[out] === '-o' ? a[out + 1] : a[out].replace(/^--output=/, ''));
    let files = k.map(j => a[j]).filter(x => n !== 'findstr' || !/^\/[a-z]/i.test(x ?? '')); if (/^(grep|egrep|fgrep|rg|ag|ack|select-string|sls|findstr|jq|yq)$/.test(n) && !has(/^(-e|--regexp|-f|--file)$/)) files = files.slice(1);
    if (n === 'uniq' && files.length > 1) Wr(files.pop());
    if (/^(grep|egrep|fgrep|rg|ag|ack)$/.test(n) && !files.length && (has(/^-[a-zA-Z]*[rR]/) || n !== 'grep' && n !== 'egrep' && n !== 'fgrep')) files = ['.'];
    if (/^(ls|dir|ll|tree|du|get-childitem|gci)$/.test(n) && !files.length) files = ['.'];
    if (cx.ps) files = a.filter((x, j) => x != null && !/^-/.test(x) && !/^-(Pattern|Encoding|Filter|Include|Exclude|First|Last|Property|Depth|Delimiter|Raw|Tail|TotalCount|Head)$/i.test(a[j - 1] ?? ''));
    return void files.forEach(R);
  }
  if (/^(rm|rmdir|unlink|shred|del|erase|rd|remove-item|ri|srm|trash)$/.test(n)) return void a.filter((x, j) => x == null || !/^-/.test(x) && !(cx.ps && /^-(Include|Exclude|Filter)$/i.test(a[j - 1] ?? ''))).forEach(D);
  if (/^(cp|mv|ln|install|copy|move|copy-item|cpi|move-item|mi|rename-item|ren|rni|robocopy|xcopy)$/.test(n)) {
    const ps = cx.ps || /^(copy|move|robocopy|xcopy)$/.test(n) ? a.map((x, j) => j).filter(j => a[j] == null || !/^[-/]/.test(a[j])) : pos(a, VALS[n] || 'tS'), t = a.findIndex(x => x === '-t' || /^--target-directory/.test(x ?? ''));
    const ds = t >= 0 ? [a[t] === '-t' ? a[t + 1] : a[t].replace(/^--target-directory=/, '')] : [a[ps.at(-1)]], src = (t >= 0 ? ps : ps.slice(0, -1)).map(j => a[j]);
    src.forEach(/^(mv|move|move-item|mi|rename-item|ren|rni)$/.test(n) ? x => Wr(x) : R); ds.forEach(x => Wr(x)); return;
  }
  if (/^(mkdir|md|touch|tee|truncate|chmod|chown|chgrp|new-item|ni|set-content|sc|add-content|ac|out-file|clear-content|set-itemproperty|attrib|icacls|mklink)$/.test(n)) {
    const k = cx.ps || /^(md|attrib|icacls|mklink)$/.test(n) ? a.map((x, j) => j).filter(j => a[j] == null || !/^[-/]/.test(a[j]) && !/^-(Value|Encoding|ItemType|Type|Name)$/i.test(a[j - 1] ?? '')) : pos(a, n === 'truncate' ? 's' : VALS[n] || 'm');
    return void (/^(chmod|chown|chgrp)$/.test(n) ? k.slice(1) : k).forEach(j => Wr(a[j], n === 'mkdir' || n === 'md' ? s => `Makes the folder ${s}` : undefined));
  }
  if (n === 'dd') { for (const x of a) if (/^if=/.test(x ?? '')) R(x.slice(3)); else if (/^of=/.test(x ?? '')) Wr(x.slice(3)); else if (x == null) unk('dd with a setting'); return; }
  if (n === 'tar' || n === 'bsdtar') { const f0 = (a[0] ?? '').replace(/^-/, ''), mode = /[cxtru]/.exec(a.filter(x => /^-?[a-zA-Z]+$/.test(x ?? '') && !/^--/.test(x)).join(''))?.[0], ps = pos(a, 'fCbHT');
    let file = null, dir = null; for (let k = 0; k < a.length; k++) { const x = a[k] ?? ''; if (/^-?[A-Za-z]*f$/.test(x) && !x.startsWith('--') && (k || /f/.test(f0))) file = a[k + 1]; else if (/^--file=/.test(x)) file = x.slice(7); if (x === '-C' || x === '--directory') dir = a[k + 1]; else if (/^--directory=/.test(x)) dir = x.slice(12); }
    if (!mode) return unk('tar without a mode the board knows');
    if (mode === 'x') { if (file && file !== '-') R(file); return void Wr(dir ?? '.', s => `Unpacks files into ${s}`); }
    if (mode === 't') return void (file && file !== '-' && R(file));
    if (file && file !== '-') Wr(file); ps.filter(k => a[k] !== file && a[k] !== dir && !(k === 0 && /^[a-zA-Z]+$/.test(a[0]))).forEach(k => R(a[k])); return; }
  if (n === 'unzip') { const d = a.indexOf('-d'); R(a[pos(a, 'dxP')[0]]); return void Wr(d >= 0 ? a[d + 1] : '.', s => `Unpacks files into ${s}`); }
  if (/^(zip|7z|gzip|gunzip|xz|unxz|bzip2|bunzip2|zstd|expand-archive|compress-archive)$/.test(n)) return void a.filter(x => x == null || !/^-/.test(x)).forEach(x => Wr(x));
  if (n === 'patch') { const o = a.indexOf('-o'), d = a.indexOf('-d'); return void Wr(o >= 0 ? a[o + 1] : d >= 0 ? a[d + 1] : '.'); }
  if (/^(curl|wget|invoke-webrequest|iwr|invoke-restmethod|irm|http|https|xh)$/.test(n)) return web(n, a, ar, cx, E, unk, Wr, R, net);
  if (/^(ssh|scp|sftp|rsync|ftp|nc|ncat|netcat|telnet|socat)$/.test(n)) { const h = a.map(x => /^(?:[^@\s/]+@)?([a-z0-9.-]+\.[a-z]{2,}|\d+\.\d+\.\d+\.\d+)(:|$)/i.exec(x ?? '')?.[1]).find(Boolean); return net(h, true, `Connects to ${h || 'another computer'} and can send files or run commands there`); }
  if (/^(ping|nslookup|dig|host|traceroute|tracert|test-connection|test-netconnection)$/.test(n)) return net(a.filter(x => x && !/^-/.test(x)).at(-1), false, `Looks up ${a.filter(x => x && !/^-/.test(x)).at(-1) || 'a host'} on the network`);
  if (n === 'gh') { const s = P('R')[0], m = a.findIndex(x => /^(-X|--method)$/.test(x ?? '')), mv = m >= 0 ? a[m + 1] : a.map(x => /^(?:-X|--method=)(\w+)$/.exec(x ?? '')?.[1]).find(Boolean); // gh api only writes with a method other than GET or with fields (it then POSTs): live test 2026-12-01
    const ro = /^(view|list|status|diff|checks|search)$/.test(P('R')[1] ?? '') || s === 'search' || s === 'status' || s === 'auth' && P('R')[1] === 'status' || s === 'api' && (mv ? /^get$/i.test(mv) : !has(/^(-f|-F|--field|--raw-field|--input)$|^(-f|-F)\S|^--(field|raw-field|input)=/)); return net('github.com', !ro, ro ? 'Reads from GitHub' : `Changes things on GitHub (gh ${s ?? ''})`); }
  if (/^(docker|podman|kubectl|helm|terraform|aws|gcloud|gsutil|bq|az|heroku|vercel|netlify|firebase|fly|flyctl|wrangler|railway|supabase)$/.test(n)) { net(n, true, `Uses ${n}, which reaches services on the internet`); return unk(`${n} commands`); }
  if (/^(npm|pnpm|yarn|bun)$/.test(n)) return pkg(n, a, ar, cx, E, unk, run, net, R, Wr, D, stdin);
  if (/^(npx|pnpx|bunx)$/.test(n)) { net('registry.npmjs.org', false); return run(`Runs ${P('pc')[0] ?? 'a package'} with ${n}; it may download it first`, false); }
  if (/^(pip|pipx|uv|poetry|pipenv|conda)$/.test(n)) return pip(n, P('')[0], a, E, unk, net, R);
  if (/^(apt|apt-get|dpkg|yum|dnf|brew|winget|choco|scoop|snap|port|pacman|apk|gem|install-module|install-package|install-script|update-module)$/.test(n)) { if (/^(list|search|show|info|outdated|-l|--list)$/.test(P('')[0] ?? '') && !/^install-/.test(n)) return; E.push({ k: 'inst', t: `Installs software on this computer (${n}${P('')[0] ? ' ' + P('')[0] : ''})` }); return net(n, false); }
  if (n === 'flutter' || n === 'dart') return flutter(n, a, cx, E, unk, run, net, Wr, D);
  if (/^(cargo|go|dotnet|mvn|gradle|gradlew|make|cmake|ninja|ant|sbt|mix|swift|xcodebuild|deno)$/.test(n)) {
    const s = P('C')[0] ?? '';
    if (/^(install|get|add|update|fetch|publish|login|restore|tool)$/.test(s) && n !== 'make') { if (s === 'publish') return net(n, true, `Publishes this project with ${n}`); E.push({ k: 'inst', t: `Installs packages (${n} ${s})` }); return net(n, false); }
    if (n === 'deno' && s !== 'test' && s !== 'check' && s !== 'fmt' && s !== 'lint') return run(`Runs ${a.find(x => x && !/^-/.test(x) && x !== 'run') ?? 'a script'} with deno`, false);
    return run(/test/.test(s) ? 'Runs the tests' : /^(check|vet|clippy|lint|fmt|format)$/.test(s) ? 'Checks the code' : /^(build|compile|assemble|all|)$/.test(s) ? `Builds the project (${n}${s ? ' ' + s : ''})` : `Runs ${n} ${s}`.trim(), true);
  }
  if (TESTS.test(n)) return run('Runs the tests', true);
  if (n === 'playwright' || n === 'cypress') { if (P('')[0] === 'install') { E.push({ k: 'inst', t: `Installs browsers for ${n}` }); return net(n, false); } return run('Runs the tests', true); }
  if (CHECKS.test(n)) { const w = has(/^(--write|-w|--fix|format)$/) || /^(black)$/.test(n); if (w) pos(a, '').map(k => a[k]).filter(x => x !== 'format' && x !== 'check').forEach(x => Wr(x)); return run(w ? 'Formats or fixes the code' : 'Checks the code', true); }
  if (/^(node|nodejs|python|py|ruby|perl|php|lua|rscript|java|bun)$/.test(n)) return interp(n, a, cx, E, unk, run, net, R, Wr, stdin);
  if (/^(explorer|open|xdg-open|start|invoke-item|ii|code|cursor|notepad|mspaint)$/.test(n)) return run(`Opens ${a.filter(x => x && !/^-/.test(x)).map(x => where(x, cx)?.show ?? x).join(', ') || 'a program'} in its app`, false);
  if (/^(convert|magick|ffmpeg|cwebp|pngquant|optipng|svgo|sips|inkscape|rsvg-convert)$/.test(n)) { const ps = a.filter(x => x == null || !/^-/.test(x)); ps.slice(0, -1).forEach(R); Wr(ps.at(-1)); return run(`Runs ${n} on images or media`, true); }
  if (/^(claude|claude-code)$/.test(n)) { // claude plugin …: changes your Claude Code's plugins, it does not start another Claude (live test 2026-12-01)
    const [s, t, u, v] = P(''), from = x => { const [p, m] = String(x ?? '').split('@'); return p ? `the plugin ${p}${m ? ` (from the ${m} marketplace)` : ''}` : 'a plugin'; };
    if (s !== 'plugin' && s !== 'plugins') return unk('it starts another Claude');
    if (/^(list|ls)$/.test(t ?? '') || t === 'marketplace' && /^(list|ls)$/.test(u ?? '')) return run('Lists your Claude Code plugins', true);
    if (/^(install|i)$/.test(t ?? '')) { E.push({ k: 'inst', t: `Installs ${from(u)} into your Claude Code, for every project` }); return net('github.com', false); }
    if (t === 'marketplace' && u === 'add') { E.push({ k: 'inst', t: `Adds the plugin marketplace ${v ?? ''} to your Claude Code, for every project` }); return net(/^https?:/.test(v ?? '') ? v : 'github.com', false); }
    E.push({ k: 'inst', t: `Changes your Claude Code plugins (${[t, u].filter(Boolean).join(' ')}), for every project` }); return;
  }
  if (/[\\/]/.test(n0) || /\.(sh|py|js|mjs|cjs|ts|rb|pl|ps1|bat|cmd|exe)$/i.test(n0)) return run(`Runs ${where(n0, cx)?.show ?? n0}`, true, n0);
  cx.full = false; return run(`Runs ${n0}, a program the board does not know`, false);
}
function gitFx(a, ar, cx, E, unk, run, net, R, Wr, D) {
  let k = 0, dir = '.';
  while (k < a.length && /^-/.test(a[k] ?? '')) { const x = a[k]; if (x === '-C') { dir = a[k + 1]; k += 2; } else if (/^(-c|--git-dir|--work-tree|--exec-path|--namespace|--config-env)/.test(x) || x == null) return unk(`git with ${x ?? 'a setting'}`); else k++; }
  const s = a[k], rest = a.slice(k + 1), L = where(dir, cx), sub = { ...cx, cwd: L && dir != null ? pth(cx.at).resolve(cx.cwd ?? '', dir) : null };
  if (dir == null || cx.cwd == null && !pth(cx.at).isAbsolute(dir)) cx.full = false;
  const here = k => { const fx = pathFx(sub, E, k, '.', k === 'read' ? () => `Reads git's records (git ${s})` : undefined); if (fx && !fx.in && k === 'read') fx.t = `Reads the git repository outside the project: ${L?.show ?? dir}`; return fx; }, f = re => rest.some(x => x != null && re.test(x));
  const G = (kind, t) => { const fx = here(kind === 'read' ? 'read' : 'write'); if (fx && fx.in && kind !== 'read') Object.assign(fx, { k: kind, t }); else if (fx && !fx.in && kind !== 'read') fx.t = `${t}, OUTSIDE the project: ${L?.show}`; };
  const P = rest.filter(x => x != null && !/^-/.test(x));
  if (s == null) return unk('git with no command');
  if (rest.some(x => x == null)) cx.full = false;
  if (f(/^--(output|ext-diff|exec|upload-pack|receive-pack|textconv)/) || f(/^--?(open-files-in-pager|O)/)) return unk('a git option that writes a file or runs a program');
  if (/^(status|log|diff|show|ls-files|rev-parse|blame|check-ignore|shortlog|describe|grep|cat-file|ls-tree|for-each-ref|show-ref|name-rev|merge-base|count-objects|var|help|version|fsck|whatchanged|range-diff|cherry|show-branch|check-attr|annotate|reflog)$/.test(s) && !(s === 'reflog' && /^(expire|delete)$/.test(P[0] ?? ''))) return void here('read');
  if (s === 'branch') { if (f(/^-(d|D|-delete)$/)) return G('gitx', `Deletes the git branch ${P.join(', ')}`); if (f(/^-(f|-force|M|C)$/)) return G('gitx', `Moves or overwrites a git branch`); if (!P.length || f(/^(-a|-r|-v|-vv|--list|--all|--show-current|--contains|--merged|--no-merged)$/) && !P.length) return void here('read'); return G('git', `Makes the git branch ${P[0]}`); }
  if (s === 'tag') { if (f(/^-(d|-delete)$/)) return G('gitx', `Deletes the git tag ${P.join(', ')}`); if (!P.length || f(/^-(l|-list)$/)) return void here('read'); return G('git', `Makes the git tag ${P[0]}`); }
  if (s === 'remote') { if (!P.length || /^(show|get-url)$/.test(P[0])) return void here('read'); if (/^(update|prune)$/.test(P[0])) return net(null, false, 'Fetches from the git remote'); return G('git', `Changes the git remote ${P[1] ?? ''}`.trim()); }
  if (s === 'config') { if (f(/^(--get|--get-all|--get-regexp|-l|--list|--show-origin)$/) || P[0] === 'get' || P[0] === 'list' || P.length === 1 && !f(/^--(unset|add|replace|edit)/)) return void here('read');
    if (/^(alias\.|core\.(hookspath|sshcommand|pager|editor|fsmonitor|gitproxy|askpass)|.*helper|.*command|filter\.|.*\.textconv|include\.|includeif\.|sequence\.editor|gpg\.program)/i.test(P[P[0] === 'set' ? 1 : 0] ?? '')) return unk('a git setting that makes git run a program');
    if (f(/^--(global|system)$/)) return void E.push({ k: 'out', p: '~/.gitconfig', t: 'Changes your git settings for every project: ~/.gitconfig' }); return G('env', 'Changes this project\'s git settings'); }
  if (s === 'push') { net(P[0] && /:\/\/|@/.test(P[0]) ? P[0] : 'the git remote', true, `Pushes commits to ${P[0] ?? 'the git remote'}${f(/^(-f|--force|--force-with-lease|--mirror|--delete|-d)/) ? ', overwriting or deleting what is there' : ''}`); if (f(/^(-f|--force|--mirror|--delete|-d)$/)) G('gitx', 'Overwrites history on the git remote'); return; }
  if (/^(fetch|pull|ls-remote)$/.test(s)) { net(P[0] && /:\/\//.test(P[0]) ? P[0] : null, false, s === 'ls-remote' ? 'Reads the git remote' : `Downloads commits from ${P[0] ?? 'the git remote'}`); if (s === 'pull') G('git', 'Merges the downloaded commits'); return; }
  if (s === 'clone') { net(P[0], false, `Downloads the repository ${hostOf(P[0]) ? 'from ' + hostOf(P[0]) : P[0] ?? ''}`.trim()); return void pathFx(sub, E, 'write', P[1] ?? ((P[0] ?? '').replace(/^.*[\\/:]/, '').replace(/\.git$/, '') || '.'), x => `Makes the folder ${x}`); }
  if (s === 'submodule') { if (/^(update|add|sync|init)$/.test(P[0] ?? '')) return net(null, false, 'Downloads git submodules'); return void here('read'); }
  if (s === 'init') return void pathFx(sub, E, 'write', P[0] ?? '.', x => `Makes a git repository in ${x}`);
  if (s === 'add' || s === 'stage') return G('git', `Stages ${P.length === 1 ? P[0] : P.length ? P.length + ' paths' : 'changes'} for a commit`);
  if (s === 'commit') { if (f(/^--amend$/)) return G('gitx', 'Rewrites the last git commit (commit --amend)'); const m = rest.findIndex(x => x === '-m' || x === '--message'); return G('git', `Saves a git commit${m >= 0 && rest[m + 1] != null ? `: “${rest[m + 1].split('\n')[0].slice(0, 72)}”` : ''}`); }
  if (s === 'rm') { P.forEach(x => pathFx(sub, E, 'del', x)); return G('git', 'Stages the deletion for a commit'); }
  if (s === 'mv') { P.forEach(x => pathFx(sub, E, 'write', x)); return; }
  if (s === 'clean') { pathFx(sub, E, 'del', '.'); return G('gitx', 'Deletes every file git does not track'); }
  if (s === 'reset') return f(/^--(hard|merge|keep)$/) ? G('gitx', 'Throws away uncommitted changes (reset --hard)') : G('git', 'Unstages changes or moves the branch back (git reset)');
  if (s === 'restore') return f(/^(-S|--staged)$/) && !f(/^(-W|--worktree)$/) ? G('git', 'Unstages changes') : G('gitx', `Throws away changes to ${P.join(', ') || 'files'}`);
  if (s === 'checkout') return f(/^-b$/) && P.length <= 2 ? G('git', `Makes and switches to the git branch ${P[0]}`) : G('gitx', `Switches branches or throws away changes to files (git checkout ${P.join(' ')})`);
  if (s === 'switch') return f(/^(-C|--force-create|--discard-changes|-f|--force)$/) ? G('gitx', 'Switches branches, throwing away changes') : G('git', `Switches to the git branch ${P[0] ?? ''}`.trim());
  if (s === 'stash') return /^(drop|clear)$/.test(P[0] ?? '') ? G('gitx', 'Deletes saved stashes') : /^(list|show)$/.test(P[0] ?? '') ? void here('read') : G('git', 'Puts changes aside (git stash)');
  if (/^(rebase|filter-branch|filter-repo|update-ref|replace|gc|prune|reflog)$/.test(s)) return G('gitx', `Rewrites git history (git ${s})`);
  if (/^(merge|cherry-pick|revert|am|apply|notes|bisect|mergetool)$/.test(s)) return s === 'mergetool' ? unk('git mergetool runs a program') : G('git', `Changes the branch (git ${s})`);
  if (s === 'worktree') { if (P[0] === 'list') return void here('read'); if (P[0] === 'add') { pathFx(sub, E, 'write', P[1], x => `Makes a git worktree in ${x}`); return; } if (P[0] === 'remove') { pathFx(sub, E, 'del', P[1]); return G('gitx', 'Removes a git worktree'); } return G('gitx', `Changes git worktrees (${P[0] ?? ''})`); }
  if (s === 'archive' || s === 'bundle' || s === 'format-patch') { const o = rest.findIndex(x => x === '-o' || x === '--output'); return void pathFx(sub, E, 'write', o >= 0 ? rest[o + 1] : '.'); }
  return unk(`git ${s}, which may be a shortcut the board does not know`);
}
function browser(a, cx, E, unk, R, Wr, net) {
  if (!a.some(x => /^--headless(=|$)/.test(x ?? ''))) return E.push({ k: 'run', t: 'Opens a browser window', own: false }) && (cx.own = false);
  let shot = null; const ins = [];
  for (const x of a) {
    if (x == null) return unk('a browser setting the board cannot read');
    const m = /^--([a-z0-9-]+)(?:=(.*))?$/s.exec(x);
    if (!m) { ins.push(x); continue; }
    if (m[1] === 'screenshot') shot = { k: 'shot', p: m[2] ?? 'screenshot.png' }; else if (m[1] === 'print-to-pdf') shot = { k: 'pdf', p: m[2] ?? 'output.pdf' }; else if (m[1] === 'user-data-dir') Wr(m[2]);
    else if (!/^(headless|no-sandbox|hide-scrollbars|window-size|virtual-time-budget|disable-gpu|force-device-scale-factor|default-background-color|run-all-compositor-stages-before-draw|disable-dev-shm-usage|no-first-run|dump-dom|timeout|disable-software-rasterizer|no-pdf-header-footer|print-to-pdf-no-header|mute-audio|disable-extensions|incognito|lang|force-color-profile|disable-features|enable-features|font-render-hinting|allow-file-access-from-files|no-default-browser-check|disable-background-networking|disable-sync|log-level|disable-logging)$/.test(m[1])) return unk(`a browser option the board does not know (--${m[1]})`);
  }
  const e0 = E.length, shows = ins.map(x => { if (/^https?:/i.test(x)) { net(x, false, `Opens ${hostOf(x)} in a hidden browser`); return hostOf(x); } const f = pathFx(cx, E, 'read', x); return f?.p ?? x; });
  if (shot) Wr(shot.p, s => `Takes a ${shot.k === 'pdf' ? 'PDF' : 'screenshot'} of ${shows.join(', ') || 'a blank page'} into ${s}`); else if (!a.includes('--dump-dom')) unk('a browser run that does not say what it makes');
  E.slice(e0).forEach(x => { x.sig = 'shot'; });
}
function web(n, a, ar, cx, E, unk, Wr, R, net) {
  const ps = n === 'curl' || n === 'wget', urls = [], vals = ps ? VALS[n] : ''; let push = false, out = n === 'wget' ? 'file' : null;
  for (let k = 0; k < a.length; k++) {
    const x = a[k]; if (x == null) { const u = unq(ar[k].raw); if (/^https?:\/\/[\w.-]+/i.test(u)) { urls.push(u); cx.full = false; continue; } return unk(`${n} with a setting the board cannot read`); } // a URL with a setting in its path: the host is still known
    if (!/^-/.test(x)) { if (/^(https?|ftp):/i.test(x) || /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(x)) urls.push(x); continue; }
    const [f, v0] = x.startsWith('--') ? x.split(/=(.*)/s) : [x], vv = () => v0 ?? a[++k];
    if (n === 'curl' && /^-[a-zA-Z]+$/.test(f) && !f.startsWith('--')) { // -sSLo file: the last letter may take a value
      for (let j = 1; j < f.length; j++) { const c = f[j]; if (!vals.includes(c)) { if (c === 'O') out = 'file'; continue; } const v = j < f.length - 1 ? f.slice(j + 1) : a[++k];
        if (c === 'o') out = v; else if (/[dFT]/.test(c)) push = true; else if (c === 'X' && !/^(GET|HEAD)$/i.test(v ?? '')) push = true; else if (c === 'K') return unk('curl reads its settings from a file'); else if (/[cD]/.test(c)) Wr(v); break; }
      continue; }
    if (/^--(output|out-file|outfile|output-document)$|^-(OutFile|o|O)$/i.test(f)) { const v = vv(); out = v; continue; }
    if (/^--(remote-name|remote-name-all)$/.test(f)) { out = 'file'; continue; }
    if (/^--(data|data-raw|data-binary|data-urlencode|form|upload-file|json|post-data|post-file|body-data|body-file)/.test(f) || /^-(Body|InFile|Form)$/i.test(f)) { push = true; if (!x.includes('=') && !/^-(Body|InFile|Form)$/i.test(f) || /^-/.test(f)) vv(); continue; }
    if (/^(--request|--method|-Method)$/i.test(f)) { if (!/^(GET|HEAD)$/i.test(vv() ?? '')) push = true; continue; }
    if (/^(--config|-K)$/.test(f)) return unk(`${n} reads its settings from a file`);
    if (/^-(Uri)$/i.test(f)) { urls.push(vv()); continue; }
    if (/^--(cookie-jar|dump-header|trace|trace-ascii|output-dir|directory-prefix)$|^-P$/.test(f)) { Wr(vv()); continue; }
    if (/^-(Headers|ContentType|UserAgent|TimeoutSec|Credential|SessionVariable|WebSession|MaximumRedirection)$/i.test(f) || ps && f.length === 2 && vals.includes(f[1]) && !x.includes('=')) vv();
  }
  const hs = [...new Set(urls.map(u => hostOf(/:\/\//.test(u) ? u : 'https://' + u)).filter(Boolean))];
  E.push({ k: push ? 'push' : 'net', h: hs.join(', '), t: `${push ? 'Sends data to' : 'Downloads from'} ${hs.join(', ') || 'the internet'}` });
  if (out === 'file') Wr(urls[0] ? (urls[0].replace(/[?#].*$/, '').replace(/^.*\//, '') || 'index.html') : '.'); else if (out && out !== '-') Wr(out);
}
function pkg(n, a, ar, cx, E, unk, run, net, R, Wr, D, stdin) {
  let k = 0, dir = null; const g = a.some(x => /^(-g|--global|--location=global)$/.test(x ?? ''));
  for (; k < a.length && /^-/.test(a[k] ?? ''); k++) if (/^(--prefix|-C|--cwd|--dir|--workspace|-w|--filter|-F)$/.test(a[k])) { if (/^(--prefix|-C|--cwd|--dir)$/.test(a[k])) dir = a[k + 1]; k++; } else if (/^--prefix=/.test(a[k])) dir = a[k].slice(9);
  let s = a[k] ?? (n === 'yarn' || n === 'bun' ? 'install' : null); const rest = a.slice(k + 1), P = rest.filter(x => x != null && !/^-/.test(x));
  for (let j = 0; j < rest.length; j++) if (/^(--prefix|-C|--cwd|--dir)$/.test(rest[j] ?? '')) dir = rest[j + 1]; else if (/^--prefix=/.test(rest[j] ?? '')) dir = rest[j].slice(9);
  const sub = dir != null ? { ...cx, cwd: cx.cwd == null && !pth(cx.at).isAbsolute(dir) ? null : pth(cx.at).resolve(cx.cwd ?? '', dir) } : cx; if (a.some(x => x == null)) cx.full = false;
  const inDir = !!where('.', sub)?.in, own = t => { if (!inDir) { cx.own = false; E.push({ k: 'run', t: `${t}, in a folder outside the project: ${where('.', sub)?.show}`, own: false }); pathFx(sub, E, 'write', '.'); } else E.push({ k: 'run', t, own: true }); };
  if (s == null) return unk(`${n} with no command`);
  if (/^(test|t|tst|it|cit)$/.test(s) || /^(run|run-script|rum|urn)$/.test(s) && /^test/.test(P[0] ?? '')) return own('Runs the tests');
  if (/^(run|run-script|rum|urn|start|stop|restart)$/.test(s)) return own(s.startsWith('r') && P[0] ? (/^(build|lint|check|typecheck|format|fmt|dev|start|serve|preview)$/.test(P[0]) ? `Runs the project's ${P[0]} script` : `Runs the ${n} script ${P[0]}`) : `Runs the project's ${s} script`);
  if (/^(install|i|in|ins|inst|insta|instal|isnt|isntall|add|ci|clean-install|update|up|upgrade|uninstall|un|unlink|remove|rm|r|dedupe|ddp|prune|rebuild|rb|link|ln|global)$/.test(s)) {
    E.push({ k: 'inst', t: `Installs ${n} packages${P.length && !/^(ci|clean-install|rebuild|rb|prune|dedupe|ddp)$/.test(s) ? ' (' + P.slice(0, 3).join(', ') + ')' : ''}; their install scripts run on this computer` }); net('registry.npmjs.org', false);
    if (g || /^(link|ln)$/.test(s) && !P.length || s === 'global') E.push({ k: 'out', p: `${n}'s global folder`, t: `Writes OUTSIDE the project: ${n}'s global folder` }); else pathFx(sub, E, 'write', 'node_modules');
    return; }
  if (/^(exec|x|dlx|create)$/.test(s)) { net('registry.npmjs.org', false); cx.own = false; return void E.push({ k: 'run', t: `Runs ${P[0] ?? 'a package'} with ${n} ${s}; it may download it first`, own: false }); }
  if (/^(publish|unpublish|deprecate|dist-tag|owner|access|team|token|adduser|login|logout|star|unstar|org|hook|npm-publish)$/.test(s)) return net('registry.npmjs.org', true, `Publishes or changes packages on the npm registry (${n} ${s})`);
  if (/^(config|c|set|get)$/.test(s)) { const op = s === 'set' || s === 'get' ? s : P[0];
    if (/^(get|list|ls)$/.test(op ?? 'list')) return void E.push({ k: 'rout', p: '~/.npmrc', t: `Reads ${n}'s settings (~/.npmrc)` });
    const loc = rest.find(x => /^--location=project$/.test(x ?? '')); return loc ? void pathFx(sub, E, 'write', '.npmrc') : void E.push({ k: 'out', p: '~/.npmrc', t: `Changes ${n}'s settings for every project: ~/.npmrc` }); }
  if (/^(view|info|show|v|search|s|se|find|outdated|ping|doctor|fund|repo|docs|home|bugs|issues|why|explain)$/.test(s) && !/^(why|explain)$/.test(s)) return net('registry.npmjs.org', false, `Looks up packages on the npm registry (${n} ${s})`);
  if (s === 'audit') { if (P[0] === 'fix') { E.push({ k: 'inst', t: `Installs package fixes (${n} audit fix)` }); return net('registry.npmjs.org', false); } return net('registry.npmjs.org', false, 'Checks the packages against the npm registry'); }
  if (/^(ls|list|ll|la|why|explain|root|bin|prefix|help|-v|--version|query|pkg)$/.test(s) || s === 'version' && !P.length) return s === 'pkg' && P[0] === 'set' ? void pathFx(sub, E, 'write', 'package.json') : undefined;
  if (s === 'version') return void pathFx(sub, E, 'git', 'package.json');
  if (s === 'init') { if (P.length) { net('registry.npmjs.org', false); cx.own = false; return void E.push({ k: 'run', t: `Runs ${n} init ${P[0]}; it downloads it first`, own: false }); } return void pathFx(sub, E, 'write', 'package.json'); }
  if (s === 'pack') return void pathFx(sub, E, 'write', '.');
  if (s === 'cache') return void E.push({ k: P[0] === 'ls' || P[0] === 'verify' ? 'rout' : 'out', p: `${n}'s cache`, t: `${P[0] === 'clean' ? 'Clears' : 'Uses'} ${n}'s package cache outside the project` });
  if (n !== 'npm' && /^[a-z][\w:-]*$/.test(s)) return own(`Runs the ${n} script ${s}`); // yarn build: the package.json script
  return unk(`${n} ${s}`);
}
function pip(n, s, a, E, unk, net, R) {
  if (/^(list|show|freeze|check|--version|-V|help|inspect|debug)$/.test(s ?? '')) return;
  if (/^(install|download|wheel|uninstall|add|remove|sync|lock|update|upgrade|create|env)$/.test(s ?? '') || n === 'pipx') { E.push({ k: 'inst', t: `Installs Python packages (${n} ${s ?? ''}${a.filter(x => x && !/^-/.test(x)).slice(1, 4).map(x => ' ' + x).join('')}); their setup code runs on this computer` }); E.push({ k: 'out', p: 'Python\'s packages folder', t: 'Writes OUTSIDE the project: Python\'s packages folder (unless a virtual environment is active)' }); return net('pypi.org', false); }
  if (s === 'config') return void E.push({ k: 'out', p: 'pip\'s settings', t: 'Changes pip\'s settings for every project' });
  if (s === 'run' && n !== 'pip') return E.push({ k: 'run', t: `Runs ${a[1] ?? 'a command'} with ${n}`, own: false });
  return unk(`${n} ${s ?? ''}`.trim());
}
function flutter(n, a, cx, E, unk, run, net, Wr, D) {
  const P = a.filter((x, k) => x != null && !/^-/.test(x) && !/^--?(timeout|name|plain-name|tags|t|exclude-tags|x|concurrency|j|reporter|r|file-reporter|total-shards|shard-index|flavor|target|device-id|d|dart-define|dart-define-from-file|test-randomize-ordering-seed|output|o|coverage-path|base-href|build-name|build-number)$/.test(a[k - 1] ?? '')), s = P[0] ?? (a.some(x => /^--?(version|v|h|help)$/.test(x ?? '')) ? 'version' : null), t = P[1];
  if (s == null) return unk(`${n} with no command`);
  if (s === 'test') return run(P.length > 1 ? `Runs the tests in ${P.slice(1).map(x => where(x, cx)?.show ?? x).join(', ')}` : 'Runs the tests', true);
  if (s === 'analyze') return run('Checks the code', true);
  if (s === 'pub') { const p = t ?? ''; if (/^(deps|outdated)$/.test(p)) return net('pub.dev', false, 'Looks up packages on pub.dev');
    E.push({ k: 'inst', t: `Installs ${n} packages (${n} pub ${p})` }); E.push({ k: 'out', p: 'the pub cache', t: 'Writes OUTSIDE the project: the pub package cache in your home folder' }); return net('pub.dev', false); }
  if (/^(build|assemble|bundle)$/.test(s)) { Wr('build'); return run(`Builds the app (${n} ${s}${t ? ' ' + t : ''})`, true); }
  if (s === 'run' || s === 'drive' || s === 'compile' || s === 'attach') return run(s === 'compile' ? 'Builds the code' : 'Runs the app', true);
  if (s === 'format' || s === 'fix') { (P.length > 1 ? P.slice(1) : ['.']).forEach(x => Wr(x)); return run('Formats or fixes the code', true); }
  if (s === 'clean') return void D('build');
  if (s === 'create') return void Wr(P[1] ?? '.', x => `Makes a new ${n} project in ${x}`);
  if (s === 'gen-l10n' || s === 'doc') { Wr('.'); return run(`Generates files (${n} ${s})`, true); }
  if (/^(doctor|devices|emulators|version|--version|-v|help|channel|config)$/.test(s) && !(s === 'config' && a.some(x => /^--/.test(x ?? '') && !/^--(list|machine)$/.test(x))) && !(s === 'channel' && t)) return;
  if (/^(upgrade|downgrade|precache|channel|config)$/.test(s)) { E.push({ k: 'inst', t: `Changes the ${n} install on this computer (${n} ${s})` }); return net('flutter.dev', false); }
  return unk(`${n} ${s}`);
}
function interp(n, a, cx, E, unk, run, net, R, Wr, stdin) {
  const nm = { node: 'node', nodejs: 'node', python: 'Python', py: 'Python', ruby: 'Ruby', perl: 'Perl', php: 'PHP', lua: 'Lua', rscript: 'R', java: 'Java', bun: 'Bun' }[n], js = /^(node|bun)$/.test(nm.toLowerCase());
  for (let k = 0; k < a.length; k++) {
    const x = a[k]; if (x == null) return unk(`${n} with a setting the board cannot read`);
    if (/^-(v|V|-version|h|-help)$/.test(x)) return;
    if (js && x === '--test') return run('Runs the tests', true);
    if (js ? /^-(e|p|-eval|-print)$/.test(x) : /^-[a-zA-Z]*[ecE]$/.test(x) && nm !== 'Java') return run(`Runs a ${nm === 'node' ? 'JavaScript' : nm} snippet written in the command`, false);
    if (nm === 'Python' && x === '-m') { const m = a[k + 1] ?? '', r = a.slice(k + 2);
      if (/^(pytest|unittest|nose2?|doctest)$/.test(m)) return run('Runs the tests', true);
      if (/^(pip|pipx|uv|poetry)$/.test(m)) return pip(m, r.find(x => x && !/^-/.test(x)), [m, ...r], E, unk, net, R);
      if (m === 'venv' || m === 'virtualenv') return void Wr(r.find(x => x && !/^-/.test(x)), s => `Makes a Python virtual environment in ${s}`);
      if (m === 'http.server') return net(null, true, 'Serves files from this folder on the network');
      if (/^(json\.tool|py_compile|compileall|tabnanny|this)$/.test(m)) return void r.filter(x => x && !/^-/.test(x)).forEach(R);
      if (/^(black|ruff|flake8|mypy|pylint|isort)$/.test(m)) return run('Checks the code', true);
      return run(`Runs the Python module ${m}`, false); }
    if (/^-(r|-require|-import|-loader|-experimental-loader|I|W|X)$/.test(x)) { if (/^-(r|-require|-import|-loader|-experimental-loader)$/.test(x)) { cx.own = false; E.push({ k: 'run', t: `Loads ${a[k + 1]} first`, own: false }); } if (x !== '-I') k++; continue; }
    if (x === '-' || /^-/.test(x)) { if (x === '-') return run(`Runs a ${nm === 'node' ? 'JavaScript' : nm} script written in the command`, false); continue; }
    if (nm === 'Java' && /^-(cp|classpath|jar)$/.test(x)) continue;
    return run(`Runs ${where(x, cx)?.show ?? x} with ${nm}`, true, x);
  }
  return stdin ? run(`Runs a ${nm === 'node' ? 'JavaScript' : nm} script written in the command`, false) : unk(`${n} reading its script from elsewhere`);
}
const listOf = (l, n = 3) => (l = [...new Set(l)], l.length <= n ? l.join(', ') : `${l.slice(0, n).join(', ')} and ${l.length - n} more`);
const base = t => t.replace(/^(\w+)/, v => /ies$/.test(v) ? v.slice(0, -3) + 'y' : /(sh|ch|ss|x)es$/.test(v) ? v.slice(0, -2) : /s$/.test(v) && v !== 'Could' ? v.slice(0, -1) : v).replace(/^\w/, c => c.toLowerCase());
function sumUp(E, cx, tool) {
  const kinds = [...new Set(E.flatMap(e => [e.k, ...(e.out ? ['out'] : [])]))].sort((x, y) => KIND.indexOf(x) - KIND.indexOf(y));
  const lines = [], by = k => E.filter(e => e.k === k && !e.t);
  for (const k of KIND) {
    for (const e of E.filter(e => e.k === k && e.t)) lines.push([k, e.t]);
    const l = by(k), ps = l.map(e => e.p); if (!l.length) continue;
    if (k === 'read') lines.push([k, new Set(ps).size === 1 ? `Reads ${ps[0] === 'the project folder' ? 'in the project folder' : ps[0]}` : `Reads ${new Set(ps).size} files or folders in the project`]);
    else if (k === 'write') lines.push([k, new Set(ps).size === 1 ? `Writes ${ps[0] === 'the project folder' ? 'in the project folder' : ps[0]}` : `Writes ${new Set(ps).size} files in the project: ${listOf(ps)}`]);
    else if (k === 'out') lines.push([k, `Writes OUTSIDE the project: ${listOf(ps)}`]);
    else if (k === 'rout') lines.push([k, `Reads OUTSIDE the project: ${listOf(ps)}`]);
    else if (k === 'del') { const i = l.filter(e => !e.out).map(e => e.p), o = l.filter(e => e.out).map(e => e.p); if (o.length) lines.push(['del', `Deletes OUTSIDE the project: ${listOf(o)}`]); if (i.length) lines.push(['del', `Deletes ${listOf(i)}`]); }
    else if (k === 'net' || k === 'push') { const h = l.map(e => e.h).filter(Boolean); lines.push([k, `${k === 'push' ? 'Sends data to' : 'Downloads from'} ${listOf(h) || 'the internet'}`]); }
  }
  const seen = new Set(), list = lines.filter(([, t]) => !seen.has(t) && seen.add(t)).map(([k, t]) => ({ k, t }));
  if (!list.length) list.push({ k: 'none', t: SHELL.includes(tool) ? 'Only prints text or changes the shell\'s own folder' : `Uses ${tool}` });
  const full = cx.full && !kinds.includes('unk'), runs = E.filter(e => e.k === 'run'), own = runs.every(e => e.own);
  const safe = full && kinds.every(k => ['read', 'write', 'git', 'run'].includes(k)) && own;
  // like: cards with exactly the same effects (paths, hosts, words), read to the end, running only the project's own programs (never code written in the command, which can
  // differ under the same words), group as one: six downloads from one host, three runs of the same check. Marks are in the words, so they match too
  const like = full && own ? `${tool}\n${JSON.stringify(E.map(e => [e.k, e.p ?? null, e.h ?? null, e.t ?? null, !!e.out]))}` : null; // every effect in full, not the words, which shorten long lists
  const hs = [...new Set(E.map(e => e.h).filter(Boolean))], dl = full && kinds.includes('net') && kinds.every(k => ['net', 'write', 'read'].includes(k)) && hs.length === 1 && !E.some(e => e.out); // downloads from one host into the project (live run 4, B4: 14 font cards in one turn)
  const sig = dl ? 'net:' + hs[0] : safe ? [...new Set(E.map(e => e.sig || (e.k === 'run' ? 'run:' + e.t.replace(/ in .*$/, '') : e.k === 'git' && e.t ? 'git:' + e.t.split(' ')[0] : e.k)))].sort().join('+') : null; // the same kind and target: six screenshots, three test runs
  return { sum: list[0].t, list: list.map(x => x.t), a: list[0].k === 'unk' || list[0].k === 'none' ? 'this command' : base(list[0].t), kinds, marks: kinds.filter(k => MARK[k]).map(k => MARK[k]), full, own: runs.length > 0 && own,
    grp: sig && `${tool}:${sig}`, like, gt: sig && (dl ? 'downloads from ' + hs[0] + (kinds.includes('write') ? ' into the project' : '') : sig === 'shot' ? 'screenshots of files in the project' : sig.startsWith('run:') && !sig.includes('+') ? base(runs[0].t) : list.length === 1 ? base(list[0].t) : null),
    out: [...new Set(E.filter(e => e.k === 'out' || e.out).map(e => e.p))], hosts: [...new Set(E.map(e => e.h).filter(Boolean))] };
}
// The working style You set for a project (spec: asked once, changed only by You). all: every call asks; out (the default): calls that only
// read or write inside the project, read to the end, go through; undo: also git changes that stay local and the project's own tests and scripts
const STYLES = ['all', 'out', 'undo'];
const auto = (tc, style) => !!tc && tc.full && (style === 'out' ? tc.kinds.every(k => k === 'read' || k === 'write') : style === 'undo' ? tc.kinds.every(k => ['read', 'write', 'git', 'run'].includes(k)) && (tc.own || !tc.kinds.includes('run')) : false);
// What an Always rule for this call would let through again without asking, that the card must make You choose twice
const NEEDS_SURE = { out: 'writes outside the project', del: 'deletes files', gitx: 'cannot be undone', push: 'sends things out', inst: 'installs software' };
const sureWhy = tc => (tc?.kinds || []).filter(k => NEEDS_SURE[k]).map(k => NEEDS_SURE[k]);

// reply(answer) ends the held call. toBoss(p) runs once a card waited `wait` ms
function makePerms({ now = Date.now, wait = WAIT, toBoss = () => {} } = {}) {
  const P = new Map(); let n = 0;
  const end = (p, answer) => { P.delete(p.pid); clearTimeout(p.timer); p.reply(answer); return p; };
  return {
    // o: { key, card (the session), tool, input, tuid, reply, at? (where the session runs: a cd into it needs no rule), tc? (what it touches) }
    open(o) {
      const p = { ...o, pid: 'q' + (++n).toString(36) + now().toString(36), t: now(), rule: ruleOf(o.tool, o.input, o.at) };
      if (!p.rule) p.exact = ruleOf(o.tool, o.input, o.at, true);
      P.set(p.pid, p);
      p.timer = setTimeout(() => { if (P.has(p.pid)) toBoss(p); }, wait); p.timer.unref?.();
      return p;
    },
    get: pid => P.get(pid),
    allow: (pid, input) => { const p = P.get(pid); return p && end(p, { behavior: 'allow', updatedInput: input || p.input }); },
    deny: (pid, message) => { const p = P.get(pid); return p && end(p, { behavior: 'deny', message }); },
    drop: pid => { const p = P.get(pid); if (p) { P.delete(pid); clearTimeout(p.timer); } }, // the call went away (session stopped)
    list: key => [...P.values()].filter(p => p.key === key),
  };
}
module.exports = { makePerms, ruleOf, allows, broad, real, parse, touch, auto, sureWhy, STYLES, WAIT };
