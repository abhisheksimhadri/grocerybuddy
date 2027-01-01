// The sums and checks. No AI and no page code in here.
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MEALS = ['breakfast', 'lunch', 'dinner'];
const euro = n => '€' + n.toFixed(2);
const round = n => Number.isInteger(n) ? '€' + n : euro(n);
const cents = n => Math.round(n * 100) / 100;

// Pack size in grams, millilitres or pieces, checked against the shop's own unit price.
function packSize(name, price, unitPrice, per) {
  const big = per === 'each' ? 1 : 1000;
  const units = { each: ['tk'], kg: ['kg', 'g'], l: ['l', 'ml'] }[per];
  const found = [];
  for (const m of name.matchAll(/(\d+)\s*x\s*(\d+)\s*(g|ml)\b/gi)) if (units.includes(m[3].toLowerCase())) found.push(m[1] * m[2]);
  for (const m of name.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|tk)\b/gi)) {
    const u = m[2].toLowerCase();
    if (units.includes(u)) found.push(parseFloat(m[1].replace(',', '.')) * (u === 'kg' || u === 'l' ? 1000 : 1));
  }
  const fits = found.find(p => Math.abs(price / p * big - unitPrice) <= Math.max(0.011, unitPrice * 0.04));
  return fits || Math.round(price / unitPrice * big);
}

// Reads saved-results.md as it is, so that file stays the one source.
function parseSaved(md) {
  const date = (md.match(/collected live on \*\*(.+?)\*\*/) || [])[1] || 'unknown date';
  const products = [];
  let shop = '', food = '', search = '', per = 'kg', checked = date;
  for (const line of md.split('\n')) {
    let m;
    if ((m = line.match(/^# (Rimi|Selver)\s*$/))) shop = m[1];
    else if (/^# /.test(line)) shop = '';
    else if ((m = line.match(/^## (.+?) \(search: "(.+?)"\)/))) { [, food, search] = m; checked = date; }
    else if ((m = line.match(/^Checked (.+)\.$/))) checked = m[1];
    else if (/^\|.*\| Per /.test(line)) per = /Per (egg|unit)/.test(line) ? 'each' : /Per litre/.test(line) ? 'l' : 'kg';
    else if (/^\*\*Check before trusting/.test(line)) {
      for (const p of products) if (p.shop === shop && p.food === food && /see note/.test(p.name)) p.warn = 'This price may be a short promotion or a mistake. Check it in the shop.';
    } else if (shop && (m = line.match(/^\| (.+?) \| €([\d.]+)(?: \(€[\d.]+\))? \| €([\d.]+)/))) {
      const name = m[1], price = +m[2], unitPrice = +m[3], p = /price per kg/.test(name) ? 'kg' : per;
      products.push({ id: shop[0].toLowerCase() + (products.length + 1), shop, food, search, name, price, unitPrice, per: p, pack: packSize(name, price, unitPrice, p), source: 'saved from ' + shop + "'s website", date: checked, loose: /loose, price per kg/.test(name) });
    }
  }
  return { date: [...new Set([date, ...products.map(p => p.date)])].join(' and '), products, absent: [...md.matchAll(/^\| \*\*(.+?)\*\* \| Not found at Rimi or Selver/gm)].map(m => m[1]) };
}

// Rows from the Rimi look-up tool. Anything that isn't in the known format is refused, not guessed.
function parseLive(items, search, date) {
  if (!Array.isArray(items)) throw new Error('unexpected format');
  const out = [];
  if (items.length && !items.some(i => i && typeof i.name === 'string' && typeof i.price === 'number')) throw new Error('unexpected format');
  for (const i of items) {
    const m = String(i && i.pricePerUnit || '').match(/^([\d.]+) EUR\/(kg|l|tk)$/);
    if (!i || typeof i.name !== 'string' || typeof i.price !== 'number' || i.inStock === false || !m) continue;
    const per = m[2] === 'tk' ? 'each' : m[2], unitPrice = +m[1];
    if (!(i.price > 0 && unitPrice > 0)) continue;
    out.push({ id: 'live' + String(i.productId).replace(/\W/g, ''), shop: 'Rimi', food: search, search, name: i.name.slice(0, 120), price: i.price, unitPrice, per, pack: packSize(i.name, i.price, unitPrice, per), source: "Rimi's website, live", date, loose: per === 'kg' && i.price === unitPrice && /\bkg\b/.test(i.name) && !/\d\s*(kg|g)\b/i.test(i.name), url: /^https:\/\/www\.rimi\.ee\//.test(i.url || '') ? i.url : '' });
  }
  return out;
}

const words = s => String(s).toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length > 2 && !['for', 'dry', 'the', 'low', 'fat'].includes(w));
const near = (a, b) => a === b || ((a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2);
function findSaved(products, food, search) {
  const q = [...words(food), ...words(search)];
  const score = p => [...words(p.food), ...words(p.search)].filter(w => q.some(x => near(w, x))).length;
  return products.map(p => [score(p), p]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

const mealCount = plan => DAYS.reduce((n, d) => n + MEALS.reduce((k, m) => k + (plan.days[d][m].people || 0), 0), 0);

function cleanMeal(m) {
  const people = Math.max(0, Math.min(12, Math.round(Number(m && m.people) || 0)));
  return { dish: String(m && m.dish || (people ? '' : 'Out')).slice(0, 160), people };
}
const cleanExtras = x => (Array.isArray(x) ? x : []).slice(0, 14).map(e => ({ when: String(e.when || '').slice(0, 90), what: String(e.what || '').slice(0, 160) }));

function newPlan(input) {
  const days = {};
  for (const d of DAYS) {
    const row = (input.days || []).find(x => String(x.day).toLowerCase() === d.toLowerCase());
    if (!row) throw new Error(d + ' is missing. Send all seven days.');
    days[d] = Object.fromEntries(MEALS.map(m => [m, cleanMeal(row[m])]));
    for (const m of MEALS) if (days[d][m].people && !days[d][m].dish) throw new Error(`${d} ${m} has no dish.`);
  }
  return { days, extras: cleanExtras(input.extras), protein: String(input.protein_estimate || '').slice(0, 80) };
}
// Only the named meals change. Everything else is copied across untouched.
function changePlan(plan, input) {
  const next = structuredClone(plan);
  for (const c of input.changes || []) {
    const d = DAYS.find(x => x.toLowerCase() === String(c.day).toLowerCase()), m = String(c.meal).toLowerCase();
    if (!d || !MEALS.includes(m)) throw new Error('Unknown day or meal: ' + c.day + ' ' + c.meal);
    const old = next.days[d][m];
    next.days[d][m] = cleanMeal({ dish: c.dish || old.dish, people: c.people ?? old.people });
  }
  if (Array.isArray(input.extras)) next.extras = cleanExtras(input.extras);
  if (input.protein_estimate) next.protein = String(input.protein_estimate).slice(0, 80);
  return next;
}
const changedMeals = (a, b) => !a ? [] : DAYS.flatMap(d => MEALS.filter(m => a.days[d][m].dish !== b.days[d][m].dish || a.days[d][m].people !== b.days[d][m].people).map(m => d + ' ' + m));

const avoidList = s => String(s || '').toLowerCase().split(/[,;]| and /).map(x => x.trim().replace(/s$/, '')).filter(x => x && x !== 'none');
// A second check on the AI, by exact words only. It can't spot hidden sources, so the label warning still matters.
const NUTS = 'nut|peanut|walnut|hazelnut|almond|cashew|pistachio|pecan';
function avoidedIn(text, avoid) {
  const t = String(text).toLowerCase();
  return avoidList(avoid).filter(a => new RegExp('(^|[^\\p{L}])(' + (a === 'nut' ? NUTS : a.replace(/[^\p{L}\p{N} ]/gu, '.')) + ')(s|es)?(?![\\p{L}])', 'u').test(t));
}

const UNITS = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], piece: ['pieces', 1], pieces: ['pieces', 1] };
function toBase(amount, unit) {
  const u = UNITS[String(unit).toLowerCase()], n = Number(amount);
  if (!u) throw new Error('Unit must be g, ml or pieces, not ' + unit);
  if (!Number.isFinite(n)) throw new Error('Amount is not a number');
  return [n * u[1], u[0]];
}
const showAmount = (n, u) => u === 'pieces' ? Math.round(n) + (Math.round(n) === 1 ? ' piece' : ' pieces') : n >= 1000 ? +(n / 1000).toFixed(2) + (u === 'g' ? ' kg' : ' litres') : Math.round(n) + ' ' + u;
const hasIt = (item, have) => String(have || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean).some(h => (' ' + item.toLowerCase() + ' ').includes(' ' + h + ' ') || h === item.toLowerCase());

// Adds up each ingredient across every dish.
function addUp(dishes, have) {
  const all = new Map();
  for (const d of dishes || []) for (const i of d.ingredients || []) {
    const name = String(i.item || '').trim().slice(0, 60);
    if (!name) continue;
    const [n, u] = toBase(i.amount, i.unit), key = name.toLowerCase(), old = all.get(key);
    if (old && old.unit !== u) throw new Error(`Use one unit for ${name} in every dish.`);
    if (old) old.amount += n; else all.set(key, { item: name, amount: n, unit: u, have: hasIt(name, have) });
  }
  if (!all.size) throw new Error('No ingredients were sent.');
  return [...all.values()];
}

const FITS = { g: 'kg', ml: 'l', pieces: 'each' };
// The AI says which products suit. This picks the cheapest one per kilo, litre or piece, and works out full packs.
function priceItems(items, matches, products, onlyShop) {
  const rows = [], missing = [], otherUnit = [];
  for (const i of items) {
    if (i.have || i.amount <= 0) continue;
    const m = matches[i.item.toLowerCase()] || [];
    const options = products.filter(p => m.includes(p.id) && p.per === FITS[i.unit] && (!onlyShop || p.shop === onlyShop)).sort((a, b) => a.unitPrice - b.unitPrice || a.price - b.price);
    if (!options.length) { missing.push(i.item); if (products.some(p => m.includes(p.id) && p.per !== FITS[i.unit])) otherUnit.push(i.item); continue; }
    const p = options[0], packs = Math.ceil(i.amount / p.pack - 1e-6);
    rows.push({ item: i.item, need: showAmount(i.amount, i.unit), product: p, packs, cost: cents(p.loose ? i.amount / 1000 * p.price : packs * p.price) });
  }
  return { rows, missing, otherUnit, total: cents(rows.reduce((s, r) => s + r.cost, 0)) };
}
function shoppingList(items, matches, products, budget, shops) {
  const r = priceItems(items, matches, products);
  const single = r.missing.length ? [] : shops.map(s => ({ shop: s, ...priceItems(items, matches, products, s) })).filter(x => !x.missing.length).sort((a, b) => a.total - b.total);
  const over = cents(r.total - budget), n = r.missing.length;
  r.budget = budget;
  r.verdict = over > 0 ? `${euro(over)} over your ${round(budget)} budget` + (n ? `, before ${n} item${n > 1 ? 's' : ''} without a price` : '')
    : n ? `${euro(r.total)} + ${n} item${n > 1 ? 's' : ''} without a price. I can't confirm this is within ${round(budget)}.`
      : `${euro(-over)} under your ${round(budget)} budget`;
  const more = single.length ? cents(single[0].total - r.total) : 0;
  r.oneShop = single.length ? `Buying everything at ${single[0].shop} would cost ${more ? euro(Math.abs(more)) + (more > 0 ? ' more' : ' less') : 'the same'}.` : 'No single shop has a price for everything.';
  return r;
}

function withSwaps(items, swaps) {
  const out = structuredClone(items);
  for (const s of swaps) for (const c of s.changes) {
    const [n, u] = toBase(c.change, c.unit), row = out.find(i => i.item.toLowerCase() === String(c.item).toLowerCase());
    if (row && row.unit !== u) throw new Error(`${c.item} is measured in ${row.unit}.`);
    if (row) row.amount = Math.max(0, row.amount + n); else if (n > 0) out.push({ item: String(c.item).slice(0, 60), amount: n, unit: u, have: false });
    else throw new Error(`${c.item} isn't in the ingredients.`);
  }
  return out;
}
function priceSwaps(items, matches, products, swaps) {
  const base = priceItems(items, matches, products);
  const run = list => {
    const next = withSwaps(items, list), r = priceItems(next, matches, products);
    const touched = list.flatMap(s => s.changes.map(c => String(c.item).toLowerCase()));
    // An item with no price can't show a saving, whether it is taken out or put in.
    const unknown = [...base.missing, ...r.missing].some(x => touched.includes(x.toLowerCase()));
    return { total: r.total, saving: unknown ? null : cents(base.total - r.total) };
  };
  return { before: base.total, missing: base.missing.length, swaps: swaps.map(s => ({ label: s.label, ...run([s]) })), together: run(swaps) };
}

if (typeof module !== 'undefined') module.exports = { round, DAYS, MEALS, euro, parseSaved, parseLive, findSaved, packSize, mealCount, newPlan, changePlan, changedMeals, avoidedIn, addUp, priceItems, shoppingList, priceSwaps, withSwaps, showAmount, hasIt };
