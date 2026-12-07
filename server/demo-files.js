// What the demo's simulated agents write into the folder their session works in (server/demo.js): a research note, a brand brief, one
// stylesheet the landing pages share, the kiwi mark (a first try the lead sends back, then the fixed one), three landing page alternatives,
// a basket script, and a round 2 of the two strongest pages. Plain strings, so the demo needs no files of its own on disk.
const research = `# Kiwi shop: what three fruit-box shops do

Looked at three online fruit shops that sell boxes and subscriptions (names left out: this is a demo).

## What works

- **The price is on the first screen.** Two of three show "from €x a kilo" next to the main button. The one that hides it asks for an email first.
- **One clear button.** "Shop the harvest" or "Build a box". Shops with three equal buttons on the first screen make you think.
- **Delivery promise in numbers.** "Picked Monday, at your door Wednesday" beats "fresh and fast".

## What to avoid

- Stock photos of fruit bowls: all three use them, so they all look alike.
- A basket that only shows after a click: people want to see that it counts.

## For the Kiwi shop

1. Price and delivery promise above the fold.
2. A drawn kiwi as the mark: nobody else has one, and it works at icon size.
3. Subscription as the second step, not the first.
`;
const brief = `# Kiwi shop: brand brief

Direction: **fresh and playful**, as You chose.

## Palette

| Name  | Hex     | Use                                  |
|-------|---------|--------------------------------------|
| Leaf  | #3f7d3a | buttons, links, the basket count     |
| Lime  | #c9e26b | highlights, the circle behind the mark |
| Cream | #fbf7ee | page background                      |
| Sand  | #f1e9d8 | cards on cream, image wells          |
| Ink   | #1d2a1f | text                                 |

## Type

System sans for everything; headlines tight (-0.025em), body 16 px at 1.55.

## Voice

Short, warm, concrete. Numbers over adjectives: "at your door in 48 hours", not "super fast".

## Pages

- **A, Hero**: one promise, the price, one button, then this week's harvest.
- **B, Catalog first**: the products straight away, filters, a basket that counts.
- **C, Story**: the orchard first, then the subscription box.
`;
const css = `/* Kiwi shop: shared by every landing page mockup (A, B, C and round 2) */
:root{--ink:#1d2a1f;--ink-2:#4a5a4c;--leaf:#3f7d3a;--leaf-2:#2f6a2b;--lime:#c9e26b;--cream:#fbf7ee;--sand:#f1e9d8;--brown:#7a5232;--line:rgba(29,42,31,.12);--r:16px}
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--cream)}
a{color:inherit}
.nav{display:flex;align-items:center;gap:24px;padding:18px 40px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;letter-spacing:-.01em;text-decoration:none}
.brand img{width:36px;height:36px}
.links{display:flex;gap:22px;margin-left:auto;font-size:15px;color:var(--ink-2)}.links a{text-decoration:none}.links a:hover{color:var(--ink)}
.basket{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:14px}
.basket b{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:var(--leaf);color:#fff;font-size:12px}
.btn{display:inline-block;padding:13px 22px;border-radius:999px;background:var(--leaf);color:#fff;font:inherit;font-weight:600;text-decoration:none;border:0;cursor:pointer}
.btn:hover{background:var(--leaf-2)}
.btn.ghost{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink)}
.eyebrow{text-transform:uppercase;letter-spacing:.12em;font-size:12px;font-weight:700;color:var(--leaf)}
h1{font-size:clamp(36px,5vw,62px);line-height:1.03;letter-spacing:-.03em;margin:12px 0 18px}
h2{font-size:30px;line-height:1.15;letter-spacing:-.02em;margin:0 0 8px}
.lead{font-size:19px;color:var(--ink-2);max-width:34em}
.wrap{max-width:1120px;margin:0 auto;padding:0 40px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:18px}
.card{background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:16px;display:flex;flex-direction:column;gap:4px}
.ph{height:130px;border-radius:12px;margin-bottom:8px;background:radial-gradient(circle at 50% 52%,#f4f1c9 0 9%,#9fcf5c 10% 38%,#6f4c2c 39% 43%,var(--sand) 44%)}
.ph.gold{background:radial-gradient(circle at 50% 52%,#fbf3c4 0 9%,#f2c94c 10% 38%,#7a5232 39% 43%,var(--sand) 44%)}
.ph.box{background:linear-gradient(135deg,#e9dcc0 0 50%,#dccba7 50%);position:relative}
.ph.jar{background:radial-gradient(ellipse 22% 34% at 50% 56%,#7db343 0 96%,transparent 100%),radial-gradient(ellipse 24% 8% at 50% 24%,#7a5232 0 96%,transparent 100%),var(--sand)}
.card small{color:var(--ink-2)}
.price{font-weight:700;font-size:18px}
.card .btn{padding:9px 16px;font-size:14px;align-self:flex-start;margin-top:8px}
.stars{color:#c58b12;letter-spacing:2px}
footer{margin-top:72px;padding:28px 40px;border-top:1px solid var(--line);color:var(--ink-2);font-size:14px;display:flex;gap:24px;flex-wrap:wrap}
@media (max-width:720px){.nav{padding:14px 20px;gap:12px}.links{display:none}.basket{margin-left:auto}.wrap{padding:0 20px}footer{padding:24px 20px}}
`;
// The kiwi mark: a slice with its fuzzy skin, the seed ring and the pale core. first: the try the lead sends back (it reads as a lime)
function mark(first) {
  if (first) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="Kiwi shop"><circle cx="60" cy="60" r="54" fill="#5a8f2e"/><circle cx="60" cy="60" r="46" fill="#a6d45a"/><circle cx="60" cy="60" r="12" fill="#e9f3c4"/></svg>\n`;
  const seeds = Array.from({ length: 18 }, (_, i) => { const a = i * 20, r = i % 2 ? 23 : 27; return `<ellipse cx="60" cy="${60 - r}" rx="2.2" ry="4.2" fill="#2b2118" transform="rotate(${a} 60 60)"/>`; }).join('');
  const rays = Array.from({ length: 36 }, (_, i) => `<line x1="60" y1="24" x2="60" y2="16" stroke="#e2f0b8" stroke-width="1.2" stroke-linecap="round" opacity=".7" transform="rotate(${i * 10 + 5} 60 60)"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="Kiwi shop"><defs><radialGradient id="f" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#d9ef93"/><stop offset=".55" stop-color="#9fcf5c"/><stop offset="1" stop-color="#7db343"/></radialGradient></defs>`
    + `<circle cx="60" cy="60" r="56" fill="#7a5232"/><circle cx="60" cy="60" r="56" fill="none" stroke="#9b6c43" stroke-width="3" stroke-dasharray="1.5 3"/><circle cx="60" cy="60" r="49" fill="url(#f)"/>${rays}`
    + `<ellipse cx="60" cy="60" rx="13" ry="15" fill="#f4f1c9"/>${seeds}<path d="M38 30c6-5 14-8 22-8" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".45"/></svg>\n`;
}
const cart = `// Kiwi shop: the basket on the mockups. Each "Add" button puts one item in it; the header shows how many and the total.
const PRICES = { green: 4.9, gold: 6.5, box: 24, jam: 7.2, dried: 5.5, gift: 39 };
let count = 0, total = 0;

function add(id) {
  count += 1;
  total += PRICES[id] || 0;
  for (const b of document.querySelectorAll('[data-basket]')) b.textContent = String(count);
  for (const t of document.querySelectorAll('[data-total]')) t.textContent = '€' + total.toFixed(2);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-add]');
  if (b) { e.preventDefault(); add(b.dataset.add); }
});
`;
const head = (title, extra = '', up = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="${up}kiwi.css">${extra ? `<style>${extra}</style>` : ''}<script src="${up}cart.js" defer></script></head><body>`;
const nav = (up = '', links = ['Shop', 'Boxes', 'Our orchard']) => `<header class="nav"><a class="brand" href="#"><img src="${up}kiwi-mark.svg" alt="">Kiwi shop</a><nav class="links">${links.map(l => `<a href="#">${l}</a>`).join('')}</nav><span class="basket">Basket <b data-basket>0</b></span></header>`;
const card = (ph, name, note, price, id) => `<div class="card"><div class="ph ${ph}"></div><b>${name}</b><small>${note}</small><span class="price">${price}</span><a class="btn" href="#" data-add="${id}">Add</a></div>`;
const harvest = [card('', 'Green kiwis', '1 kg, about 10 fruits', '€4.90', 'green'), card('gold', 'Gold kiwis', '1 kg, sweeter, less tart', '€6.50', 'gold'), card('box', 'Harvest box', '3 kg mixed, every week', '€24', 'box')];
const foot = '<footer><span>Kiwi shop</span><span>Picked Monday, at your door Wednesday</span><span>Free delivery over €30</span><span>Mockup: links do nothing</span></footer></body></html>\n';
// A: one promise, the price, one button. B: the products first. C: the orchard's story, then the box
const pageA = head('Kiwi shop, A: hero', '.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:48px 0 64px}.art{aspect-ratio:1;border-radius:50%;background:var(--lime);display:grid;place-items:center;max-width:420px;justify-self:center;width:100%}.art img{width:72%}.row{display:flex;gap:12px;flex-wrap:wrap;margin:24px 0}.trust{font-size:14px;color:var(--ink-2)}@media (max-width:720px){.hero{grid-template-columns:1fr;padding:24px 0}.art{max-width:240px;grid-row:1}}')
  + nav() + `<main class="wrap"><section class="hero"><div><span class="eyebrow">Orchard to door in 48 hours</span><h1>Kiwis that taste like summer.</h1><p class="lead">Picked ripe on Monday, at your door on Wednesday. Green, gold, or a mixed box every week.</p><div class="row"><a class="btn" href="#">Shop the harvest</a><a class="btn ghost" href="#">How it works</a></div><p class="trust"><span class="stars">★★★★★</span> 4.9 from 2,300 orders · Free delivery over €30</p></div><div class="art"><img src="kiwi-mark.svg" alt="A kiwi slice"></div></section>`
  + `<section><h2>This week's harvest</h2><p class="lead" style="font-size:16px;margin:0 0 18px">Three ways in. Change or skip a week whenever you like.</p><div class="cards">${harvest.join('')}</div></section></main>` + foot;
const pageB = head('Kiwi shop, B: catalog first', '.bar{display:flex;align-items:center;gap:16px;padding:8px 0 20px;flex-wrap:wrap}.search{flex:1;min-width:200px;padding:12px 16px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--ink-2)}.chip{padding:8px 14px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:14px}.chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}.grid{display:grid;grid-template-columns:1fr 280px;gap:24px}.side{background:var(--leaf);color:#fff;border-radius:var(--r);padding:24px;align-self:start}.side h2{font-size:24px}.side .btn{background:#fff;color:var(--leaf);margin-top:12px}.sum{display:flex;justify-content:space-between;margin-top:16px;padding-top:12px;border-top:1px solid rgba(255,255,255,.3);font-size:14px}h1{font-size:40px;margin:24px 0 8px}@media (max-width:860px){.grid{grid-template-columns:1fr}}')
  + nav('', ['Fruit', 'Boxes', 'Pantry', 'Gifts']) + `<main class="wrap"><h1>Shop the harvest</h1><div class="bar"><span class="search">Search kiwis, boxes, jam…</span><span class="chip on">All</span><span class="chip">Fresh</span><span class="chip">Boxes</span><span class="chip">Pantry</span></div>`
  + `<div class="grid"><div class="cards">${[...harvest, card('jar', 'Kiwi jam', '250 g, made with gold kiwis', '€7.20', 'jam'), card('gold', 'Dried kiwi', '150 g, no added sugar', '€5.50', 'dried'), card('box', 'Gift crate', '2 kg with a card', '€39', 'gift')].join('')}</div>`
  + `<aside class="side"><span class="eyebrow" style="color:var(--lime)">Every week</span><h2>The harvest box</h2><p>3 kg of whatever is best this week. Skip or stop any time.</p><a class="btn" href="#" data-add="box">Start a box</a><div class="sum"><span>In your basket</span><b data-total>€0.00</b></div></aside></div></main>` + foot;
const pageC = head('Kiwi shop, C: story', '.band{background:var(--leaf);color:#fff;padding:72px 0 80px}.band h1{max-width:13em;font-family:Georgia,"Iowan Old Style",serif;font-weight:400;letter-spacing:-.02em}.band .lead{color:rgba(255,255,255,.85)}.band .btn{background:var(--lime);color:var(--ink)}.two{display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:center;padding:64px 0 0}.well{aspect-ratio:4/3;border-radius:var(--r);background:var(--sand);display:grid;place-items:center}.well img{width:46%}blockquote{margin:64px auto 0;max-width:680px;text-align:center;font:400 26px/1.35 Georgia,serif}blockquote small{display:block;margin-top:12px;font:14px system-ui;color:var(--ink-2)}.nav{position:absolute;inset:0 0 auto;color:#fff}.nav .links{color:rgba(255,255,255,.8)}.nav .basket{color:var(--ink)}.band .wrap{padding-top:56px}@media (max-width:720px){.two{grid-template-columns:1fr;gap:24px}}')
  + nav('', ['Our orchard', 'The box', 'Shop']) + `<section class="band"><div class="wrap"><span class="eyebrow" style="color:var(--lime)">Since 1998, one hill, 400 vines</span><h1>Grown slowly. Picked ripe. At your door in two days.</h1><p class="lead">We pick on Monday morning and pack the same afternoon, so the kiwis you get were on the vine three days ago.</p><a class="btn" href="#">Meet the orchard</a></div></section>`
  + `<main class="wrap"><section class="two"><div class="well"><img src="kiwi-mark.svg" alt="A kiwi slice"></div><div><span class="eyebrow">The harvest box</span><h2>3 kg of the best this week.</h2><p class="lead" style="font-size:17px">Green and gold, plus whatever the orchard has: jam in winter, dried slices in spring. Skip or stop any time.</p><p><span class="price">€24</span> <small>a week, delivery included</small></p><a class="btn" href="#" data-add="box">Start a box</a></div></section>`
  + `<blockquote>"The only fruit my kids ask for by name."<small>Marta, subscriber since 2024</small></blockquote></main>` + foot;
// Round 2, after You's feedback: the price and the free delivery line up front, a calmer green, and the basket button in the story's first screen
const R2 = ':root{--leaf:#4a7c45;--leaf-2:#3b6a37}.promo{background:var(--ink);color:#fff;text-align:center;font-size:14px;padding:8px}';
const pageA2 = head('Kiwi shop, A (round 2)', R2 + '.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:40px 0 56px}.art{aspect-ratio:1;border-radius:50%;background:var(--lime);display:grid;place-items:center;max-width:400px;justify-self:center;width:100%}.art img{width:72%}.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:24px 0}.from{font-size:15px;color:var(--ink-2)}.from b{font-size:24px;color:var(--ink)}@media (max-width:720px){.hero{grid-template-columns:1fr;padding:20px 0}.art{max-width:220px;grid-row:1}}', '../')
  + '<div class="promo">Free delivery over €30 · Picked Monday, at your door Wednesday</div>' + nav('../') + `<main class="wrap"><section class="hero"><div><span class="eyebrow">Orchard to door in 48 hours</span><h1>Kiwis that taste like summer.</h1><p class="lead">Green, gold, or a mixed box every week. Skip or stop any time.</p><div class="row"><a class="btn" href="#" data-add="green">Add green kiwis</a><span class="from">from <b>€4.90</b> a kilo</span></div><p class="from"><span class="stars">★★★★★</span> 4.9 from 2,300 orders</p></div><div class="art"><img src="../kiwi-mark.svg" alt="A kiwi slice"></div></section>`
  + `<section><h2>This week's harvest</h2><div class="cards" style="margin-top:16px">${harvest.join('')}</div></section></main>` + foot;
const pageC2 = head('Kiwi shop, C (round 2)', R2 + '.band{background:var(--leaf);color:#fff;padding:56px 0 64px}.band h1{max-width:13em;font-family:Georgia,"Iowan Old Style",serif;font-weight:400;letter-spacing:-.02em}.band .lead{color:rgba(255,255,255,.88)}.band .btn{background:var(--lime);color:var(--ink)}.row{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.row span{color:rgba(255,255,255,.88)}.two{display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:center;padding:56px 0 0}.well{aspect-ratio:4/3;border-radius:var(--r);background:var(--sand);display:grid;place-items:center}.well img{width:46%}@media (max-width:720px){.two{grid-template-columns:1fr;gap:24px}}', '../')
  + '<div class="promo">Free delivery over €30 · Picked Monday, at your door Wednesday</div>' + nav('../', ['Our orchard', 'The box', 'Shop']) + `<section class="band"><div class="wrap"><span class="eyebrow" style="color:var(--lime)">One hill, 400 vines</span><h1>Grown slowly. Picked ripe. At your door in two days.</h1><div class="row"><a class="btn" href="#" data-add="box">Start a box, €24 a week</a><span>Skip or stop any time</span></div></div></section>`
  + `<main class="wrap"><section class="two"><div class="well"><img src="../kiwi-mark.svg" alt="A kiwi slice"></div><div><span class="eyebrow">Picked on Monday</span><h2>Packed the same afternoon.</h2><p class="lead" style="font-size:17px">The kiwis you get were on the vine three days ago. Green and gold, plus jam in winter and dried slices in spring.</p></div></section><section style="margin-top:48px"><h2>Or pick your own</h2><div class="cards" style="margin-top:16px">${harvest.slice(0, 2).join('')}</div></section></main>` + foot;
// rel path -> text, by step
module.exports = {
  research: { 'docs/research.md': research },
  brand: { 'landing/brief.md': brief, 'landing/kiwi.css': css },
  markFirst: { 'landing/kiwi-mark.svg': mark(true) }, mark: { 'landing/kiwi-mark.svg': mark(false) },
  layout: { 'landing/a-hero.html': pageA, 'landing/b-catalog.html': pageB, 'landing/c-story.html': pageC, 'landing/cart.js': cart },
  round2: { 'landing/r2/a-hero.html': pageA2, 'landing/r2/c-story.html': pageC2 },
};
