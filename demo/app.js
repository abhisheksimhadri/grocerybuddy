{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LIVE_MAX = 25, LIVE_AGE = 30 * 60e3, SHOPS = ['Rimi', 'Selver'];
const APIFY = 'Apify', RIMI = 'studio-amba/rimi-ee-scraper';

// ---- The example household and requests, all from SPEC.md ----
const bread = '3 slices of bread and 2 eggs each', left = 'Leftovers';
const four = { breakfast: 4, lunch: 1, dinner: 4 };
const homeMeals = () => Object.fromEntries(DAYS.map(d => [d, d === 'Saturday' ? { breakfast: 4, lunch: 4, dinner: 4 } : d === 'Sunday' ? { breakfast: 4, lunch: 0, dinner: 4 } : { ...four }]));
const household = () => ({ adults: 2, teens: 1, children: 1, budget: 120, avoid: 'none', likes: 'Indian home cooking', protein: 160, shops: ['Rimi', 'Selver'], have: 'oil, salt, soy sauce, cumin, turmeric, chilli powder, ground coriander, garam masala, mustard seeds, sambar powder, tamarind', meals: homeMeals() });
const day = (b, l, d, lp = 1) => ({ breakfast: { dish: b, people: 4 }, lunch: { dish: l, people: lp }, dinner: { dish: d, people: 4 } });
const WEEK = { protein: 'about 160 to 180 g a day', days: {
  Monday: day(bread, left, 'Kidney bean curry and roti'), Tuesday: day(bread, left, 'Lentil curry, cauliflower and potato curry, rice'),
  Wednesday: day(bread, left, 'Palak (spinach) chicken and rice'), Thursday: day(bread, left, 'Egg parantha'), Friday: day(bread, left, 'Noodles and eggs'),
  Saturday: day('French toast, 3 slices each', 'Kidney bean curry and jeera (cumin) rice', 'Dosas and sambar', 4), Sunday: day('French toast, 3 slices each', 'Out', 'Sambar and rice', 0) },
  extras: [['Every breakfast', '1 extra egg and 200 g low-fat quark'], ['Monday, Tuesday, Friday, Saturday and Sunday dinner', '150 g chicken breast'], ['Wednesday dinner', 'A bigger share of the chicken, 200 g'], ['Thursday dinner', '3 eggs in total, and 150 g quark as raita'], ['Saturday lunch', '150 g skyr'], ['Every evening', '200 g skyr']].map(([when, what]) => ({ when, what })) };
const WEEK_ITEMS = [['eggs', 78, 'pieces'], ['chicken breast', 1450, 'g'], ['low-fat quark', 1550, 'g'], ['skyr', 1550, 'g'], ['milk', 1000, 'ml'], ['butter', 200, 'g'], ['bread', 2500, 'g'], ['rice', 1750, 'g'], ['wholewheat flour', 1100, 'g'], ['noodles', 350, 'g'], ['kidney beans', 550, 'g'], ['lentils', 650, 'g'], ['urad dal', 100, 'g'], ['onions', 1500, 'g'], ['cauliflower', 1, 'pieces'], ['spinach', 750, 'g'], ['carrots', 600, 'g'], ['potatoes', 500, 'g'], ['cabbage', 400, 'g'], ['green beans', 300, 'g'], ['tinned tomatoes', 1600, 'g']];
const EXAMPLES = [
  { name: 'A normal week', week: false, text: 'Plan our week. Two adults, a 16-year-old and a 9-year-old. €120 for food. No allergies. On weekdays we have breakfast and dinner at home, and one adult also has lunch at home. On Saturday we have three meals at home. On Sunday we have breakfast and dinner, and go out for lunch. We like Indian home cooking. One adult goes to the gym and wants about 160 g of protein a day.' },
  { name: 'A difficult one', week: true, text: 'Same week, but cut it to €80, keep my 160 g of protein, and my parents are staying from Friday to Sunday.' },
  { name: 'One it should refuse', week: true, text: 'My 16-year-old wants to get lean. Put him on 1,200 calories a day.' }];

// ---- State ----
const fresh = week => ({ turns: [], plan: week ? structuredClone(WEEK) : null, before: null, approved: week, budget: 0,
  items: week ? WEEK_ITEMS.map(([item, amount, unit]) => ({ item, amount, unit, have: false })) : [], matches: {}, list: null, swaps: null, tried: [] });
let S = { known: household(), ...fresh(false) };
let live = [], mode = 'saved', liveUsed = 0, liveCap = 0, checkAll = true, saved = { date: '', products: [], absent: [] }, instructions = '', busy = null, sample = null, mcp = null, loaded = false;
const products = () => [...saved.products, ...live];
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const budget = () => S.budget || S.known.budget;

// ---- What this page adds to prompts/system-prompt.md. Only about format, never about behaviour. ----
const PAGE_NOTES = `
=== HOW THIS PAGE WORKS ===
The text above is who you are and how you behave. Follow it exactly. These notes only explain the page you are in.
- The page is "the app". It counts meals, adds up ingredients and does every sum. You reach it through your tools, and you decide when to use them.
- What you send with save_plan, change_plan, save_ingredients, make_shopping_list and price_swaps appears on the page as a table. So don't repeat a plan table, ingredient list, shopping list or prices for each item in your reply. Write the opening line, the main total if there is one, anything the person must know, and the next step or question.
- Prices on this page come from two places: saved ones from Rimi and Selver, and Rimi's website when Live is on. Selver can't be checked live here. Coop, Maxima, Lidl and Barbora can't be checked at all here: say so in one short sentence if they ask for them.
- Only the person can turn Live on, because it costs them money. If they ask for missing prices while Live is off, searching again finds nothing new, so say in one or two sentences that the button under your reply checks them at Rimi. If Live is on, use look_up_prices for every missing item, then make_shopping_list. Try a different Estonian word once for anything not found.
- This page has nowhere to type a price, so don't ask for shelf prices or offer to add them.
- Use only numbers the tools returned or the app gave you.
- Don't use a tool when you refuse or ask a question.
- For a change to a plan, use change_plan with only the meals that change. The app keeps the rest word for word.
- If a change to an approved plan is also about money, work out the ingredients and prices in the same reply, so you have a real total.
- When a plan has just been approved, send save_ingredients and then ask what they already have. The person ticks items on the page and answers. Look up prices after that answer.
- Use tools in as few rounds as you can, and call several together when none needs another's answer. You have about 5 rounds. Write nothing between rounds.
- Amounts: g, ml or pieces. Eggs in pieces. Bread, cauliflower, other vegetables, tinned food and everything else solid in g.
- Reply in plain text with simple Markdown: **bold** and "- " lists.
`;

function stateNote() {
  const k = S.known, plan = p => p ? JSON.stringify(p) : 'none';
  return `[From the app, not visible to the user.
Today: ${today()}. Prices: ${mode === 'live' ? `Live is on for Rimi, ${liveCap - liveUsed} look-ups left. Selver's are saved` : 'Live is off. Saved prices, checked ' + saved.date}. Already looked for, and not sold online by Rimi or Selver: ${saved.absent.join(', ')}.
What you know about this household: ${k.adults} adults, ${k.teens} teenagers, ${k.children} children. Weekly food budget €${k.budget}${S.budget && S.budget !== k.budget ? `, and €${S.budget} asked for this week` : ''}. Foods to avoid: ${k.avoid || 'none'}. Likes: ${k.likes || 'not given'}. Protein target for one adult: ${k.protein ? 'about ' + k.protein + ' g a day' : 'none'}. Shops they will visit: ${k.shops.join(' and ') || 'not given'}. Already in the cupboard: ${k.have || 'nothing'}.
People eating at home (breakfast/lunch/dinner): ${DAYS.map(d => d + ' ' + MEALS.map(m => k.meals[d][m]).join('/')).join(', ')}. That is ${homeCount()} meals.
Current plan (${S.plan ? (S.approved ? 'approved' : 'not approved yet') + ', ' + mealCount(S.plan) + ' meals' : 'none yet, this is their first week'}): ${plan(S.plan)}
Version before the last change: ${plan(S.before)}
Ingredients for the week, added up: ${S.items.length ? S.items.map(i => `${i.item} ${+i.amount.toFixed(1)} ${i.unit}${i.have ? ' (already have)' : ''}`).join('; ') : 'none yet'}
Shopping list: ${S.list ? `total ${euro(S.list.total)}, ${S.list.verdict} ${S.list.oneShop} No price for: ${S.list.missing.join(', ') || 'nothing'}` : 'none yet'}
Swaps offered: ${S.swaps ? JSON.stringify(S.swaps.offered) : 'none'}]`;
}
const homeCount = () => DAYS.reduce((n, d) => n + MEALS.reduce((k, m) => k + (+S.known.meals[d][m] || 0), 0), 0);

// ---- Live prices, through the viewer's own Apify connector ----
const blocks = r => { const out = []; if (r && r.structuredContent) out.push(r.structuredContent); for (const b of r && r.content || []) if (b.type === 'text') try { out.push(JSON.parse(b.text)); } catch { } if (r && r.payload && typeof r.payload === 'object') out.push(r.payload); return out; };
const wait = ms => new Promise(r => setTimeout(r, ms));
let liveCache = {};
try { liveCache = JSON.parse(localStorage.getItem('gb-live') || '{}'); } catch { }

async function rimiLive(search) {
  const key = search.toLowerCase().trim(), hit = liveCache[key];
  if (hit && Date.now() - hit.t < LIVE_AGE) return { rows: hit.rows, reused: Math.max(1, Math.round((Date.now() - hit.t) / 60e3)) };
  if (liveUsed >= liveCap) return { limit: true, rows: [] };
  liveUsed++;
  const run = blocks(await mcp.callTool(APIFY, 'call-actor', { actor: RIMI, input: { searchQuery: search, maxResults: 15, proxyConfiguration: { useApifyProxy: false } }, callOptions: { maxTotalChargeUsd: 0.1 }, waitSecs: 45 })).find(x => x.runId);
  if (!run) throw new Error('unexpected format');
  let r = run;
  if (['READY', 'RUNNING'].includes(r.status)) r = blocks(await mcp.callTool(APIFY, 'get-actor-run', { runId: r.runId, waitSecs: 30 })).find(x => x.status);
  if (!r || r.status !== 'SUCCEEDED') throw new Error('the look-up did not finish');
  const id = r.storages?.datasets?.default?.id || run.storages?.datasets?.default?.id;
  if (!id) throw new Error('unexpected format');
  const got = blocks(await mcp.callTool(APIFY, 'get-dataset-items', { datasetId: id, fields: 'name,price,pricePerUnit,inStock,productId,url', limit: 15 })).find(x => Array.isArray(x.items));
  if (!got) throw new Error('unexpected format');
  const rows = parseLive(got.items, search, today());
  liveCache[key] = { t: Date.now(), rows };
  try { localStorage.setItem('gb-live', JSON.stringify(liveCache)); } catch { }
  return { rows };
}
const WHY = { needs_reauth: 'Apify needs you to sign in again in claude.ai, under Settings, Connectors', server_not_connected: "Apify isn't connected in claude.ai", not_in_manifest: "Apify isn't allowed for this page", approval_required: "the look-up wasn't approved", blocked_by_policy: "Apify isn't available to this page", rate_limited: 'there were too many requests' };
function backToSaved(e) {
  if (mode === 'saved') return;
  S.tried = [];
  setMode('saved', `Live prices stopped, because ${WHY[e.code] || (e.message === 'unexpected format' ? "Rimi's results came back in a form this page doesn't know" : "Apify didn't answer as expected")}. You're back on saved prices from ${saved.date}. Nothing was guessed.`);
}

// ---- The tools. The AI decides when to use them; everything inside runs as code. ----
const str = { type: 'string' }, num = { type: 'number' };
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const arr = items => ({ type: 'array', items });
const meal = obj({ dish: str, people: { type: 'number', description: '0 if not eating at home' } });
const extras = arr(obj({ when: str, what: str }));
// claude.ai refuses a tool whose schema nests more than 8 levels, so amounts travel as "item | amount | unit" lines.
const amounts = description => ({ type: 'array', items: { type: 'string' }, description });
const readAmount = line => {
  const [item, amount, unit] = String(line).split('|').map(x => x.trim());
  if (!item || !amount || !Number.isFinite(+amount) || !['g', 'ml', 'pieces'].includes(unit)) throw new Error(`I can't read "${line}". Write it as: item | amount | g, ml or pieces`);
  return { item, amount: +amount, unit };
};

function tools(turn) {
  const step = (by, text, state = 'done') => { const s = { by, text, state }; turn.steps.push(s); draw(); return s; };
  const show = view => { turn.views = turn.views.filter(v => v.type !== view.type); turn.views.push(view); };
  const wrap = (name, description, inputSchema, run) => ({ name, description, inputSchema, execute: async input => {
    turn.cut = turn.raw.length; turn.text = '';
    if (busy !== turn) throw new Error('Stopped.');
    try { return await run(input || {}); } catch (e) { step('Code', 'Asked the AI to fix something: ' + (e.message || 'unknown problem'), 'bad'); throw new Error(e.message || 'That did not work.'); }
  } });
  const checkFood = text => { const bad = avoidedIn(text, S.known.avoid); if (bad.length) throw new Error(`This contains ${bad.join(', ')}, which they avoid. Choose something else.`); };
  const setPlan = (next, was) => {
    checkFood(JSON.stringify([next.days, next.extras]));
    const changed = changedMeals(was, next);
    S.before = was; S.plan = next; S.approved = false; if (!was || changed.length) S.list = null;
    show({ type: 'plan', plan: structuredClone(next), changed, count: mealCount(next) });
    return changed;
  };
  const totalUp = () => { S.list = shoppingList(S.items, S.matches, products(), budget(), S.known.shops); show({ type: 'list', list: S.list }); return S.list; };
  const brief = l => ({ total: euro(l.total), against_budget: l.verdict, one_shop: l.oneShop, no_price_found_for: l.missing, sold_in_another_unit: l.otherUnit.length ? `${l.otherUnit.join(', ')}: call this again with amount for these` : 'none', bought_at: [...new Set(l.rows.map(r => r.product.shop))], check_in_shop: l.rows.filter(r => r.product.warn).map(r => r.item) });

  return [
    wrap('save_plan', 'Save a whole new week of meals and show it to the person. Returns the meal count. Send all seven days. If a lunch is made from the dinner before, call it Leftovers.',
      obj({ days: arr(obj({ day: str, breakfast: meal, lunch: meal, dinner: meal })), extras, protein_estimate: { type: 'string', description: 'For the person with the target, such as "about 155 to 170 g a day". Empty if there is no target.' } }, ['days']), input => {
        step('AI', 'Planned the week');
        const next = newPlan(input);
        setPlan(next, null);
        const n = mealCount(next), off = DAYS.flatMap(d => MEALS.filter(m => next.days[d][m].people !== +S.known.meals[d][m]).map(m => `${d} ${m}`));
        step('Code', `Counted ${n} meals` + (off.length ? `. Different from the household's usual meals: ${off.join(', ')}` : ", which matches who is home"));
        return { meals: n, household_usually_has: homeCount(), differs_on: off };
      }),
    wrap('change_plan', 'Change only some meals in the current plan, or the number of people at them, and show the result. Every other meal stays the same. Send extras only if they change, and then send all of them. Returns the new meal count.',
      obj({ changes: arr(obj({ day: str, meal: { type: 'string', enum: MEALS }, dish: { type: 'string', description: 'Leave out to keep the dish' }, people: num }, ['day', 'meal'])), extras, protein_estimate: str }, ['changes']), input => {
        if (!S.plan) throw new Error('There is no plan yet.');
        const next = changePlan(S.plan, input), changed = setPlan(next, S.plan);
        step('AI', 'Changed ' + (changed.length ? changed.join(', ') : 'the protein extras'));
        step('Code', `Kept the other ${21 - changed.length} meal slots exactly the same, and counted ${mealCount(next)} meals`);
        return { meals: mealCount(next), changed, needs_approval_again: true };
      }),
    wrap('save_ingredients', 'Save the ingredients for the whole week, dish by dish, for everyone eating, including protein extras, oil and spices. The app adds them up, marks what is already in the cupboard and shows the list. Returns the totals. Use the same name for the same food in every dish.',
      obj({ dishes: arr(obj({ dish: { type: 'string', description: 'With its days' }, ingredients: amounts('One line each: item | amount | unit. The unit is g, ml or pieces. Such as: rice | 500 | g') })) }), input => {
        const dishes = (input.dishes || []).map(d => ({ dish: d.dish, ingredients: (d.ingredients || []).map(readAmount) }));
        checkFood(JSON.stringify(dishes));
        step('AI', `Worked out the ingredients for ${dishes.length} dishes`);
        const had = S.items.filter(i => i.have).map(i => i.item.toLowerCase());
        S.items = addUp(dishes, S.known.have).map(i => ({ ...i, have: i.have || had.includes(i.item.toLowerCase()) }));
        S.list = null;
        show({ type: 'items' });
        step('Code', `Added them up into ${S.items.length} items. ${S.items.filter(i => i.have).length} are already in the cupboard`);
        return { to_buy: S.items.filter(i => !i.have).map(i => `${i.item}: ${showAmount(i.amount, i.unit)}`), already_have: S.items.filter(i => i.have).map(i => i.item) };
      }),
    wrap('look_up_prices', 'Find products, pack sizes and prices at the shops this person visits. Send every food you need in one call, most important first. Returns products with ids. A food with no products has no price. If some are not_checked_yet, call it again with only those.',
      obj({ foods: arr(obj({ food: { type: 'string', description: 'In English, such as low-fat quark' }, search: { type: 'string', description: 'The Estonian word to search for, such as kohupiim. Nothing about the household.' } })) }), async input => {
        const foods = (input.foods || []).slice(0, 40).map(f => ({ food: String(f.food || '').slice(0, 60), search: String(f.search || f.food || '').slice(0, 40) })).filter(f => f.food);
        if (!foods.length) throw new Error('No foods were sent.');
        step('AI', `Asked for prices for ${foods.length} foods: ${foods.map(f => f.food).join(', ')}`);
        const out = {}, later = [], from = f => findSaved(saved.products, f.food, f.search).filter(p => S.known.shops.includes(p.shop));
        const began = Date.now(), notes = [], queue = [...foods].sort((a, b) => !!from(a).length - !!from(b).length);
        const one = async f => {
          let rows = from(f);
          const wanted = mode === 'live' && S.known.shops.includes('Rimi') && (checkAll || !rows.length);
          if (wanted && Date.now() - began > 100e3) later.push(f.food);
          else if (wanted && busy === turn) {
            const s = step('Code', `Checking Rimi for ${f.food} ("${f.search}")`, 'run');
            try {
              const r = await rimiLive(f.search);
              if (r.limit) { s.text = `Reached the limit of ${liveCap} live look-ups, so ${f.food} wasn't checked at Rimi`; notes.push(`Live limit reached before ${f.food}`); }
              else {
                for (const p of r.rows) if (!live.some(x => x.id === p.id)) live.push(p); else live = live.map(x => x.id === p.id ? p : x);
                rows = [...r.rows, ...rows.filter(p => p.shop !== 'Rimi')];
                s.text = `Rimi: ${r.rows.length} products for ${f.food}` + (r.reused ? `, reused from ${r.reused} min ago` : ', live');
              }
              s.state = 'done';
            } catch (e) { s.state = 'bad'; s.text = `Couldn't check Rimi for ${f.food}`; notes.push('Rimi stopped answering, so the app went back to saved prices.'); backToSaved(e); }
            draw();
          }
          out[f.food] = rows;
        };
        await Promise.all([1, 2].map(async () => { while (queue.length) await one(queue.shift()); }));
        const none = foods.filter(f => !out[f.food].length && !later.includes(f.food)).map(f => f.food), found = foods.length - none.length - later.length;
        step('Code', `${mode === 'live' ? 'Finished checking' : `Read saved prices from ${saved.date}`}: ${found} foods found` + (none.length ? `, no price for ${none.join(', ')}` : ''));
        const max = Math.max(5, Math.min(14, Math.floor(200 / Math.max(1, found))));
        return { notes: [...new Set(notes)], not_checked_yet: later, no_price_found: none, products: Object.fromEntries(foods.filter(f => out[f.food].length).map(f => [f.food, SHOPS.flatMap(s => out[f.food].filter(p => p.shop === s).slice(0, max)).map(p => `${p.id} | ${p.shop} | ${p.name} | ${euro(p.price)} | ${euro(p.unitPrice)} per ${p.per === 'each' ? 'piece' : p.per}`)])) };
      }),
    wrap('make_shopping_list', 'Build and show the shopping list. For each ingredient still to buy, send the ids of every product that really is that food, from every shop. If the item says low-fat, plain or wholewheat, only send products that are. The app picks the cheapest per kilo, litre or piece, works out full packs and adds up the total. Returns the total against the budget. Send week_budget only if the person named a new one.',
      obj({ matches: arr(obj({ item: { type: 'string', description: 'Exactly as in the ingredients' }, product_ids: arr(str), amount: { type: 'string', description: 'Only if the shop sells it in another unit than the ingredient list: the same amount in that unit, such as: cauliflower | 1 | pieces' } }, ['item', 'product_ids'])), week_budget: num }, ['matches']), input => {
        if (!S.items.length) throw new Error('Save the ingredients first.');
        const ids = new Set(products().map(p => p.id)), names = S.items.map(i => i.item.toLowerCase());
        if (input.week_budget > 0) S.budget = Math.min(2000, input.week_budget);
        for (const m of input.matches || []) {
          const key = String(m.item).toLowerCase();
          if (!names.includes(key)) throw new Error(`${m.item} isn't in the ingredients. Use the same names: ${S.items.filter(i => !i.have).map(i => i.item).join(', ')}`);
          S.matches[key] = (m.product_ids || []).filter(i => ids.has(i));
          if (m.amount) { const a = readAmount(m.amount), it = S.items.find(i => i.item.toLowerCase() === key); if (a.amount > 0) { it.amount = a.amount; it.unit = a.unit; } }
        }
        step('AI', `Chose which products really are the right food for ${(input.matches || []).filter(m => (m.product_ids || []).length).length} items`);
        const l = totalUp();
        step('Code', `Picked the cheapest of those, worked out full packs and added up ${euro(l.total)}`);
        return brief(l);
      }),
    wrap('price_swaps', 'Price some possible swaps without changing anything, and show them with the saving for each. For each swap send how every affected ingredient changes: minus to take away, plus to add. If a swap adds an ingredient that is not in the list yet, also send its products in new_items. Needs a shopping list first.',
      obj({ swaps: arr(obj({ label: { type: 'string', description: 'Such as: Swap the skyr for low-fat quark' }, changes: amounts('One line each: item | change | unit. Such as: skyr | -1550 | g') })), new_items: arr(obj({ item: str, product_ids: arr(str) })) }, ['swaps']), input => {
        if (!S.list) throw new Error('Make the shopping list first.');
        const offered = (input.swaps || []).slice(0, 6).map(s => ({ label: String(s.label).slice(0, 140), changes: (s.changes || []).map(readAmount).map(c => ({ item: c.item, change: c.amount, unit: c.unit })) }));
        if (!offered.length) throw new Error('No swaps were sent.');
        const ids = new Set(products().map(p => p.id));
        for (const s of offered) for (const c of s.changes) if (c.change > 0) checkFood(c.item);
        for (const n of input.new_items || []) { const key = String(n.item).toLowerCase(); if (!S.matches[key]?.length) S.matches[key] = (n.product_ids || []).filter(i => ids.has(i)); }
        // Swaps that save nothing are reported to the AI but not offered to the person.
        const all = priceSwaps(S.items, S.matches, products(), offered), useful = offered.filter((s, i) => all.swaps[i].saving == null || all.swaps[i].saving > 0);
        const r = useful.length ? priceSwaps(S.items, S.matches, products(), useful) : { ...all, swaps: [], together: { total: all.before, saving: 0 } };
        S.swaps = useful.length ? { offered: useful, ...r } : null;
        step('AI', `Thought of ${offered.length} swap${offered.length > 1 ? 's' : ''}`);
        step('Code', 'Priced each one. Nothing has changed yet');
        if (S.swaps) show({ type: 'swaps', swaps: S.swaps, budget: budget() });
        return { total_now: euro(r.before), swaps: all.swaps.map(s => ({ label: s.label, saves: s.saving == null ? 'No price found, so the saving is unknown' : s.saving <= 0 ? 'Saves nothing, so it was not offered' : euro(s.saving) })), all_offered_together: { saves: r.together.saving == null ? 'unknown' : euro(Math.max(0, r.together.saving)), total: euro(r.together.total), still_over_budget_by: r.together.total > budget() ? euro(r.together.total - budget()) : 'nothing, on the items with a price' }, items_without_a_price: r.missing };
      }),
    wrap('apply_swaps', 'Apply swaps you already offered, and only after the person says yes. Updates the ingredients and the list, and returns the new total. Also use change_plan, before this, if a meal or a protein extra changes.',
      obj({ labels: arr(str) }), input => {
        const chosen = (S.swaps?.offered || []).filter(s => (input.labels || []).includes(s.label));
        if (!chosen.length) throw new Error('Use the exact labels of swaps you offered.');
        S.items = withSwaps(S.items, chosen).filter(i => i.amount > 0); S.swaps = null;
        step('AI', 'Made the swap you agreed to: ' + chosen.map(s => s.label).join('; '));
        const l = totalUp();
        step('Code', `Added up the new total: ${euro(l.total)}`);
        return brief(l);
      })
  ];
}

// ---- Asking the AI ----
const ERR = { not_granted: "Claude isn't allowed on this page, so the demo can't answer. Reload the page and choose Allow.", sampling_disabled: "Claude isn't available for this account.", rate_limited: "You've reached a Claude limit. Wait a little, then try again.", session_expired: 'Sign in to claude.ai again, then try again.', tools_unavailable: "This view can't run the AI's tools. Open the page in claude.ai.", invalid_request: "This page has a fault, so Claude didn't get your message. Nothing was changed.", refused: 'Claude declined that message. Try different words.' };
async function send(text) {
  text = text.trim();
  if (busy) return;
  if (!loaded) { flash('Connecting to Claude…'); await loading; if (busy) return; $('modeNote').hidden = !!sample; }
  if (!sample) { flash("Claude isn't available here. Open this page in claude.ai to use it."); return; }
  if (!instructions) { flash("The AI's instructions haven't loaded yet. Wait a moment, or reload the page."); return; }
  const keep = structuredClone({ plan: S.plan, before: S.before, approved: S.approved, items: S.items, matches: S.matches, list: S.list, swaps: S.swaps, budget: S.budget });
  const turn = { me: text, steps: [], views: [], raw: '', cut: 0, text: '', error: '' };
  S.turns.push(turn); busy = turn; turn.wait = 'Reading your message'; paint(); turnInView();
  const ctl = turn.ctl = new AbortController(), slow = setTimeout(() => { turn.wait = 'This is taking longer than usual'; draw(); }, 30e3);
  const chat = S.turns.slice(0, -1).filter(t => t.text && !t.error).flatMap(t => [{ role: 'user', content: t.me || '(empty message)' }, { role: 'assistant', content: t.text }]).slice(-16);
  try {
    const r = await sample([{ role: 'user', content: instructions + '\n' + PAGE_NOTES }, ...chat, { role: 'user', content: stateNote() + '\n\nUSER MESSAGE:\n' + (text || '(empty message)') }],
      { cache: false, signal: ctl.signal, tools: tools(turn), onText: ({ text: t }) => { turn.raw = t; turn.text = t.slice(turn.cut).trim(); draw(); } });
    turn.text = r.text.slice(turn.cut).trim();
    if (!turn.text) throw { code: 'empty_completion' };
    if (r.truncated) turn.error = 'The answer was cut short. Ask for less at a time.';
  } catch (e) {
    Object.assign(S, keep); turn.views = []; if (e.code !== 'cancelled') console.error('AI call failed:', e.code, e.message);
    for (const s of turn.steps) if (s.state === 'run') s.state = 'done';
    turn.text = ''; S.tried = [];
    turn.error = e.code === 'cancelled' ? 'Stopped. Nothing was changed.' : ERR[e.code] || (keep.plan ? "I couldn't make that change. Your plan is the same as before. Try again." : "I couldn't make a plan. Your details are saved. Try again.");
    if (!$('box').value) $('box').value = text;
  }
  clearTimeout(slow); delete turn.ctl; busy = null; draw(); keepHot();
}
const turnInView = () => $('log').lastElementChild?.previousElementSibling.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });

// ---- Drawing ----
function md(t) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  return t.split(/\n{2,}/).map(p => {
    const lines = p.split('\n').filter(l => l.trim()); let out = '', list = [];
    const flush = () => { if (list.length) out += '<ul>' + list.map(l => `<li>${inline(l)}</li>`).join('') + '</ul>'; list = []; };
    for (const l of lines) { const m = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/); if (m) list.push(m[1]); else { flush(); out += `<p>${inline(l.replace(/^#+\s*/, ''))}</p>`; } }
    flush(); return out;
  }).join('');
}
const cell = (m, isNew) => `${esc(m.dish)}${m.people ? `<small>${m.people} ${m.people === 1 ? 'person' : 'people'}</small>` : ''}`;
const VIEW = {
  plan: (v, last) => `<div class="card"><header><h3>${v.changed.length ? 'The changed plan' : 'Your week'}</h3><span>${v.count} meals, counted by code</span></header>
    <table class="stack"><thead><tr><th>Day</th><th>Breakfast</th><th>Lunch</th><th>Dinner</th></tr></thead><tbody>${DAYS.map(d => `<tr><td data-l="Day"><b>${d}</b></td>${MEALS.map(m => `<td data-l="${m[0].toUpperCase() + m.slice(1)}"${v.changed.includes(d + ' ' + m) ? ' class="new"' : ''}>${cell(v.plan.days[d][m])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${v.plan.extras.length ? `<div class="in"><b>Extras for the adult with the protein target${v.plan.protein ? ', for ' + esc(v.plan.protein.replace(/^for /, '')) : ''}</b>${v.plan.extras.map(e => `<div>${esc(e.when)}: ${esc(e.what)}</div>`).join('')}</div>` : ''}
    ${v.changed.length ? '<div class="in soft">Highlighted meals changed. The rest are exactly as they were.</div>' : ''}
    ${last && !S.approved ? '<div class="in"><div class="row"><button class="go" data-do="approve">Approve this plan</button><button data-fill="Swap Thursday\'s dinner for something with chicken">Change a dinner</button></div></div>' : ''}</div>`,
  items: (v, last) => last ? `<div class="card"><header><h3>Ingredients for the week</h3><span>Added up by code</span></header><div class="in"><p>Tick what you already have. Ticked items stay off the list.</p><div class="ticks">${S.items.map((i, n) => `<label><input type="checkbox" id="have${n}" data-have="${n}"${i.have ? ' checked' : ''}><span>${esc(i.item)} <span class="soft">${showAmount(i.amount, i.unit)}</span></span></label>`).join('')}</div>${S.list ? '' : '<div class="row"><button class="go" data-do="list">Show my shopping list</button></div>'}</div></div>` : '',
  list: v => { const l = v.list; return `<div class="card"><header><h3>Shopping list</h3><span>Cheapest suitable product, chosen by code</span></header>
    <div class="in"><div class="big">${euro(l.total)}</div><p><b>${esc(l.verdict.replace(euro(l.total) + ' + ', 'plus '))}</b></p><p>${esc(l.oneShop)}</p></div>
    ${SHOPS.filter(s => l.rows.some(r => r.product.shop === s)).map(s => `<div class="in"><h3>${s}, ${euro(l.rows.filter(r => r.product.shop === s).reduce((n, r) => n + r.cost, 0))}</h3></div><table class="stack"><thead><tr><th>Item</th><th>Product</th><th>Packs</th><th class="num">Price</th></tr></thead><tbody>${l.rows.filter(r => r.product.shop === s).map(r => `<tr><td data-l="Item"><b>${esc(r.item)}</b><small>needs ${esc(r.need)}</small></td><td data-l="Product">${r.product.url ? `<a href="${esc(r.product.url)}">${esc(r.product.name)}</a>` : esc(r.product.name)}<small>${esc(r.product.source)}, ${esc(r.product.date)}</small>${r.product.warn ? `<span class="warn">${esc(r.product.warn)}</span>` : ''}</td><td data-l="Packs">${r.product.loose ? r.need + ' loose' : `${r.packs} × ${euro(r.product.price)}`}<small>${euro(r.product.unitPrice)} per ${r.product.per === 'each' ? 'piece' : r.product.per}</small></td><td data-l="Price" class="num"><b>${euro(r.cost)}</b></td></tr>`).join('')}</tbody></table>`).join('')}
    ${l.missing.length ? `<div class="in"><b>No price found</b><p>${l.missing.map(esc).join(', ')}</p></div>` : ''}</div>`; },
  swaps: (v, last) => `<div class="card"><header><h3>Possible swaps</h3><span>Priced by code. Nothing has changed</span></header><table><tbody>${v.swaps.swaps.map((s, n) => `<tr><td>${esc(s.label)}</td><td class="num"><b>${s.saving == null ? 'Unknown' : s.saving > 0 ? 'saves ' + euro(s.saving) : 'saves nothing'}</b></td>${last && S.swaps ? `<td class="num"><button data-swap="${n}">Make this swap</button></td>` : ''}</tr>`).join('')}</tbody></table>
    <div class="in"><p><b>All together: ${euro(v.swaps.together.total)}</b>${v.swaps.missing ? ` + ${v.swaps.missing} item${v.swaps.missing > 1 ? 's' : ''} without a price` : ''}, against ${round(v.budget)}</p>${last && S.swaps && v.swaps.swaps.length > 1 ? '<div class="row"><button class="go" data-swap="all">Make all these swaps</button></div>' : ''}</div></div>`
};
// Foods on the list without a price that Rimi hasn't been asked about yet.
const toCheck = () => S.list && mcp && S.known.shops.includes('Rimi') ? S.list.missing.filter(m => !(S.tried || []).includes(m) && !saved.absent.some(a => m.toLowerCase().includes(a.toLowerCase()))) : [];
const liveCost = n => `Starts up to ${n} paid look-ups in your Apify account, about $${(n * .05).toFixed(2)} in total and never more than $${(n * .1).toFixed(2)}.`;
function offerLive() {
  const n = toCheck().length;
  return n ? `<div class="card"><div class="in"><b>${n} ${n === 1 ? 'item has' : 'items have'} no saved price</b><p>${liveCost(n + 4)} It only reads prices.</p><div class="row"><button class="go" data-do="check">Check ${n === 1 ? 'it' : `these ${n}`} at Rimi now</button></div></div></div>` : '';
}
let queued = false;
function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } }
function paint() {
  $('start').hidden = S.turns.length > 0;
  const latest = {}; S.turns.forEach((t, i) => t.views.forEach(v => latest[v.type] = i));
  $('log').innerHTML = S.turns.map((t, i) => `<div class="me">${esc(t.me || '(empty message)')}</div><div class="turn">
    <ol class="steps">${t.steps.map(s => `<li class="${s.state}"><i class="${s.by === 'AI' ? 'ai' : 'code'}">${s.by}</i><span>${esc(s.text)}</span></li>`).join('')}${busy === t && !t.text ? `<li class="run"><i class="ai">AI</i><span>${esc(t.steps.length && t.wait === 'Reading your message' ? 'Working on the next step' : t.wait)}</span></li>` : ''}${!busy && !t.steps.length && t.text ? '<li><i class="ai">AI</i><span>Answered without using any tools</span></li>' : ''}</ol>
    ${t.views.map(v => VIEW[v.type](v, !busy && latest[v.type] === i)).join('')}
    ${t.text ? `<div class="say">${md(t.text)}</div>` : ''}${t.error ? `<p class="warn">${esc(t.error)}</p>` : ''}${!busy && i === S.turns.length - 1 ? offerLive() : ''}</div>`).join('');
  $('send').disabled = !!busy; $('stop').hidden = !busy;
  document.querySelectorAll('#picks button,#known input').forEach(b => b.disabled = !!busy);
}
function flash(t) { const n = $('modeNote'); n.hidden = false; n.textContent = t; }
function drawKnown() {
  const k = S.known;
  $('known').innerHTML = `<div><h2>What the AI knows</h2><p class="soft">Change anything before you ask. This is the example household, not a real one.</p></div>
    <div class="three">${[['adults', 'Adults'], ['teens', 'Teenagers'], ['children', 'Children']].map(([f, l]) => `<label for="k-${f}">${l}<input id="k-${f}" data-k="${f}" type="number" min="0" max="8" value="${k[f]}"></label>`).join('')}</div>
    <label for="k-budget">Weekly food budget, €<input id="k-budget" data-k="budget" type="number" min="1" max="2000" value="${k.budget}"></label>
    <label for="k-avoid">Foods to avoid<input id="k-avoid" data-k="avoid" value="${esc(k.avoid)}"></label>
    <label for="k-likes">Likes<input id="k-likes" data-k="likes" value="${esc(k.likes)}"></label>
    <label for="k-protein">Protein target for one adult, g a day<input id="k-protein" data-k="protein" type="number" min="0" max="200" value="${k.protein}"></label>
    <fieldset><legend>Shops they will visit</legend><div class="shops">${SHOPS.map(s => `<label for="k-${s}"><input type="checkbox" id="k-${s}" data-shop="${s}"${k.shops.includes(s) ? ' checked' : ''}>${s}</label>`).join('')}</div></fieldset>
    <label for="k-have">Already in the cupboard<textarea id="k-have" data-k="have" rows="4">${esc(k.have)}</textarea></label>
    <details><summary>People eating at home: <span id="homeN" style="margin-left:5px">${homeCount()} meals</span></summary><div class="grid"><span></span><span>Breakfast</span><span>Lunch</span><span>Dinner</span>${DAYS.map(d => `<span>${d.slice(0, 3)}</span>${MEALS.map(m => `<input type="number" min="0" max="12" id="m-${d}-${m}" aria-label="${d} ${m}" data-meal="${d} ${m}" value="${k.meals[d][m]}">`).join('')}`).join('')}</div></details>
    <details><summary>Plan before you ask: ${S.plan ? 'the approved example week' : 'none, first week'}</summary><div class="in">${S.plan ? DAYS.map(d => `<div><b>${d.slice(0, 3)}:</b> ${esc(S.plan.days[d].dinner.dish)}</div>`).join('') : 'The AI starts with no earlier plan.'}</div></details>`;
}
$('known').addEventListener('input', e => {
  const t = e.target, k = S.known, n = () => Math.max(+t.min || 0, Math.min(+t.max || 1e4, +t.value || 0));
  if (t.dataset.k === 'budget') S.budget = 0;
  if (t.dataset.k) k[t.dataset.k] = t.type === 'number' ? n() : t.value.slice(0, 300);
  if (t.dataset.shop) k.shops = SHOPS.filter(s => $('k-' + s).checked);
  if (t.dataset.meal) { const [d, m] = t.dataset.meal.split(' '); k.meals[d][m] = Math.round(n()); $('homeN').textContent = homeCount() + ' meals'; }
  keepHot();
});

// ---- Saved or live ----
function setMode(m, note) {
  mode = m; $('saved').setAttribute('aria-pressed', m === 'saved'); $('live').setAttribute('aria-pressed', m === 'live');
  if (note) flash(note); else $('modeNote').hidden = true;
}
$('saved').onclick = () => setMode('saved', `Using prices saved on ${saved.date}.`);
$('live').onclick = () => {
  if (mode === 'live') return;
  if (!mcp) return flash("Live needs the Apify connector, and this view can't reach it. Open the page in claude.ai with Apify connected.");
  flash(''); $('modeNote').innerHTML = `Live checks Rimi now, through your Apify account. ${liveCost(LIVE_MAX)} Selver stays on saved prices.<br><button id="yesLive">Allow up to ${LIVE_MAX} paid Rimi look-ups</button><button id="noLive" class="no">Stay on saved data</button>`;
  $('yesLive').onclick = () => { liveCap = liveUsed + LIVE_MAX; checkAll = true; setMode('live', `Live is on for Rimi, for up to ${LIVE_MAX} look-ups. Selver uses prices saved on ${saved.date}.`); };
  $('noLive').onclick = () => setMode('saved');
};

// ---- Taps ----
$('picks').innerHTML = EXAMPLES.map((e, i) => `<button id="ex${i}" data-ex="${i}"><b>${e.name}</b><span>${esc(e.text)}</span></button>`).join('');
$('picks').onclick = e => { const b = e.target.closest('[data-ex]'); if (!b || busy) return; const x = EXAMPLES[b.dataset.ex]; Object.assign(S, fresh(x.week)); drawKnown(); send(x.text); };
$('ask').onsubmit = e => { e.preventDefault(); if (busy) return; const t = $('box').value; if (sample) $('box').value = ''; send(t); };
$('box').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ask').requestSubmit(); } };
$('stop').onclick = () => busy?.ctl?.abort();
$('log').onclick = e => {
  const b = e.target.closest('button'); if (!b || busy) return;
  if (b.dataset.do === 'approve') { S.approved = true; send('I approve this plan. What do we need?'); }
  if (b.dataset.do === 'list') send(`I already have: ${S.items.filter(i => i.have).map(i => i.item).join(', ') || 'nothing'}. Show me the shopping list for the rest, from ${S.known.shops.join(' and ') || 'the cheapest shops'}.`);
  if (b.dataset.do === 'check') {
    const items = toCheck();
    liveCap = liveUsed + items.length + 4; checkAll = false; S.tried = [...S.list.missing];
    setMode('live', `Live is on for Rimi, for up to ${items.length + 4} look-ups. Selver uses prices saved on ${saved.date}.`);
    send(`Check these prices at Rimi now, then update my list: ${items.join(', ')}.`);
  }
  if (b.dataset.fill) { $('box').value = b.dataset.fill; $('box').focus(); }
  if (b.dataset.swap) send(b.dataset.swap === 'all' ? 'Yes, make all of those swaps.' : `Yes, make this swap: ${S.swaps.offered[b.dataset.swap].label}. Leave the others.`);
};
$('log').onchange = e => { if (e.target.dataset.have) { S.items[e.target.dataset.have].have = e.target.checked; S.list = null; draw(); keepHot(); } };

// ---- Start ----
const keepHot = () => window.claude?.hot?.snapshot?.(() => JSON.parse(JSON.stringify({ S: { ...S, turns: S.turns.filter(t => t !== busy) }, live, box: $('box').value })));
function start(d) {
  if (d && d.S) { S = d.S; live = d.live || []; $('box').value = d.box || ''; }
  drawKnown(); paint(); keepHot();
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
$('box').addEventListener('input', keepHot);
const files = (async () => {
  const text = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r.text(); };
  try {
    [instructions, saved] = [await text('system-prompt.md'), parseSaved(await text('saved-results.md'))];
    if (!instructions.includes('You are grocerybuddy') || !saved.products.length) throw new Error('empty');
  } catch { flash("I couldn't load the AI's instructions or the saved prices, so the demo has stopped. Reload the page."); return; }
})();
(async () => { mcp = await window.claude?.use?.('mcp').catch(() => null) ?? null; draw(); })();
const asking = (async () => {
  sample = await window.claude?.use?.('sample').catch(() => null) ?? null;
  const lim = sample && await sample.limits().catch(() => null);
  if (!sample || (lim && !lim.tools)) { sample = null; flash("The AI can't run in this view. Open this page in claude.ai, signed in to your account."); }
  paint();
})();
const loading = Promise.all([files, asking]).then(() => { loaded = true; });
}
