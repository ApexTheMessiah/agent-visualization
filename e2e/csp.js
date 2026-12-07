// Does 'self' match a sandboxed (opaque-origin) document's relative assets? Run: node csp.js
const http = require('http'), { chromium } = require('playwright');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const pol = self => `sandbox allow-scripts; default-src 'none'; script-src ${self} 'unsafe-inline'; style-src ${self} 'unsafe-inline'; img-src ${self} data: blob:; font-src ${self} data:; media-src ${self}; connect-src 'none'; form-action 'none'; base-uri 'none'`;
let mode = "'self'";
const page = `<!doctype html><link rel=stylesheet href=s.css><script src=a.js></script><img id=i src=p.png onload="document.title+=' img'" onerror="document.title+=' imgERR'">
<script>document.title+=' inline'; fetch('https://example.com/x').then(()=>document.title+=' FETCHED', ()=>document.title+=' fetchBlocked'); setTimeout(()=>{ document.title += getComputedStyle(document.body).color === 'rgb(255, 0, 0)' ? ' css' : ' cssERR'; document.title += ' DONE'; }, 800);</script>`;
const srv = http.createServer((q, r) => {
  const h = { 'content-security-policy': pol(mode === 'origin' ? `http://${q.headers.host}` : mode) };
  const u = q.url.split('?')[0];
  if (u === '/m/index.html') { r.writeHead(200, { ...h, 'content-type': 'text/html' }); return r.end(page); }
  if (u === '/m/s.css') { r.writeHead(200, { ...h, 'content-type': 'text/css' }); return r.end('body{color:red}'); }
  if (u === '/m/a.js') { r.writeHead(200, { ...h, 'content-type': 'text/javascript' }); return r.end("document.title+=' js'"); }
  if (u === '/m/p.png') { r.writeHead(200, { ...h, 'content-type': 'image/png' }); return r.end(PNG); }
  if (u === '/top') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<iframe id=f src="/m/index.html"></iframe>'); }
  r.writeHead(404); r.end();
});
srv.listen(0, '127.0.0.1', async () => {
  const port = srv.address().port, b = await chromium.launch();
  for (mode of ["'self'", 'origin']) for (const how of ['direct', 'iframe']) {
    const p = await b.newPage(), msgs = []; p.on('console', m => msgs.push(m.text()));
    if (how === 'direct') { await p.goto(`http://127.0.0.1:${port}/m/index.html`); await p.waitForFunction(() => document.title.includes('DONE'), null, { timeout: 5000 }).catch(() => {}); console.log(mode, how, '=>', await p.title()); }
    else { await p.goto(`http://127.0.0.1:${port}/top`); const f = p.frames()[1]; await f.waitForFunction(() => document.title.includes('DONE'), null, { timeout: 5000 }).catch(() => {}); console.log(mode, how, '=>', await f.title()); }
    console.log('  console:', msgs.filter(m => /Content Security|Refused/.test(m)).map(m => m.slice(0, 140)).join(' | '));
    await p.close();
  }
  await b.close(); srv.close();
});
