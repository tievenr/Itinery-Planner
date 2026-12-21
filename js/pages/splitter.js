// Bills (the bill splitter). Items are assigned to the people who shared them; tax, tip and fees are
// split in proportion to each person's item subtotal. Balances roll up across all bills,
// less any payments already recorded between people.

import { h, icon, iconButton, openForm, toast, confirmDialog } from '../lib/dom.js';
import * as store from '../store.js';
import { fmt, parse as parseMoney, toInput } from '../lib/money.js';
import { fmtDay, todayISO } from '../lib/dates.js';
import { computeBill, balances, settle } from '../lib/split.js';
import { go, tripPath, shareLink } from '../router.js';
import { CATEGORIES, catLabel, safeCat } from '../lib/cats.js';
import { settleSummary } from '../lib/summary.js';
import { shareText, hasShareSheet } from '../share.js';

let editing = null;
let pendingFocus = null;
let assignBy = 'item';  // how the open bill's items are assigned: 'item' | 'person'
let assignWho = null;   // the person being assigned in the 'person' view

export function unmount() {
  assignBy = 'item';
  assignWho = null;
  editing = null;
  pendingFocus = null;
}

export function render(root) {
  if (editing && !store.state.bills.some((b) => b.id === editing)) editing = null;
  root.append(editing ? editorView(editing) : listView());
  focusPending(root);
}

// The standalone bill screen reuses the editor pieces below and drives this state.
export function setAssign(by, who) {
  assignBy = by;
  if (who !== undefined) assignWho = who;
}

// Put the cursor in an item that was just added.
export function focusPending(root) {
  if (pendingFocus) {
    const el = root.querySelector(`[data-item="${pendingFocus}"]`);
    pendingFocus = null;
    if (el) el.focus();
  }
}

const nameOf = (id) => store.traveler(id)?.name || 'Former traveler';
const youTag = (id) => (store.isMe(id) ? h('span', { class: 'you-tag' }, 'you') : null);
const swatchOf = (id) => store.traveler(id)?.color || '#7b8190';
const orderIds = () => store.allTravelers().map((t) => t.id);

// ---------- list ----------

function listView() {
  const cur = store.cur();
  // personal expenses live on the Finances page; this list and the balances are for shared bills
  // newest first; bills without a date go last
  const bills = store.state.bills.filter((b) => !b.personal).sort((a, b) => String(b.bill_date || '').localeCompare(String(a.bill_date || '')) || a.title.localeCompare(b.title));
  const itemsMap = store.itemsByBill();
  const order = orderIds();
  const payments = [...store.state.payments].sort((a, b) => String(b.paid_date || '').localeCompare(String(a.paid_date || '')));
  const { net, owed, paid, noPayer } = balances(bills, itemsMap, order, payments);
  const transfers = settle(net);
  const people = store.allTravelers().filter((t) => !t.archived || owed[t.id] || paid[t.id] || net[t.id]);

  return h('div', null,
    h('div', { class: 'page-head' },
      h('h1', null, 'Bills'),
      h('button', { class: 'btn primary', onClick: quickSplit }, icon('plus'), 'Quick split'),
      h('button', { class: 'btn', onClick: newBill }, 'Itemised bill')),
    h('div', { class: 'stack' },
      store.activeTravelers().length < 2
        ? h('div', { class: 'banner' }, 'Add at least two travelers in ', h('a', { href: tripPath(store.state.tripId, 'setup') }, 'Settings'), ' to split bills.')
        : null,
      bills.length ? youCard(net, transfers, cur) : null,
      noPayer.length ? h('div', { class: 'banner' }, `${noPayer.length} bill${noPayer.length > 1 ? 's have' : ' has'} no payer and ${noPayer.length > 1 ? 'are' : 'is'} left out of the balances: ${noPayer.map((b) => b.title).join(', ')}.`) : null,

      h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'Balances')),
        people.length && bills.length
          ? h('div', { class: 'table-wrap' }, h('table', { class: 't' },
            h('thead', null, h('tr', null, h('th', null, 'Person'), h('th', { class: 'r' }, 'Their share'), h('th', { class: 'r' }, 'Paid'), h('th', { class: 'r' }, 'Balance'))),
            h('tbody', null, people.map((t) => h('tr', null,
              h('td', null, h('span', { class: 'dot-sw', style: { '--swatch': t.color || '#7b8190' } }), t.name, youTag(t.id)),
              h('td', { class: 'r num' }, fmt(owed[t.id], cur)),
              h('td', { class: 'r num' }, fmt(paid[t.id], cur)),
              h('td', { class: `r num ${net[t.id] > 0 ? 'pos' : net[t.id] < 0 ? 'neg' : ''}` }, (net[t.id] > 0 ? '+' : '') + fmt(net[t.id], cur)))))))
          : h('div', { class: 'empty' }, 'Balances appear once you add a bill.')),

      bills.length ? h('div', null,
        h('div', { class: 'section-head' },
          h('h2', null, 'Settle up'),
          h('button', {
            type: 'button', class: 'btn sm', title: 'Who pays whom, as text for the group chat',
            onClick: () => shareText(settleSummary({
              tripName: store.state.trip?.name,
              transfers: transfers.map((t) => ({ from: nameOf(t.from), to: nameOf(t.to), amount: fmt(t.amount, cur) })),
              shares: people.filter((t) => owed[t.id] > 0).map((t) => ({ name: t.name, amount: fmt(owed[t.id], cur) })),
              link: shareLink(store.state.tripId, store.state.code, store.state.kind),
            }), 'Summary copied. Paste it into the group chat.'),
          }, icon(hasShareSheet() ? 'link' : 'copy'), hasShareSheet() ? 'Share summary' : 'Copy summary')),
        transfers.length
          ? h('div', { class: 'list' }, transfers.map((t) => h('div', { class: 'transfer' },
            h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(t.from) } }), h('strong', null, nameOf(t.from))),
            h('span', { class: 'muted' }, 'pays'),
            h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(t.to) } }), h('strong', null, nameOf(t.to))),
            h('span', { class: 'amt num' }, fmt(t.amount, cur)),
            markPaidButton(t))))
          : h('div', { class: 'empty' }, 'Everyone is settled up.')) : null,

      h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'All bills')),
        bills.length
          ? h('div', { class: 'list' }, bills.map((b) => billRow(b, itemsMap[b.id] || [], order, cur)))
          : h('div', { class: 'empty' }, 'No bills yet. Use Quick split for one amount shared equally, or Itemised bill when people had different things.')),

      payments.length ? h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'Payments')),
        h('div', { class: 'list' }, payments.map((p) => paymentRow(p, cur)))) : null));
}

// ---------- settling up ----------

export function markPaidButton(t) {
  return h('button', { type: 'button', class: 'btn sm', onClick: () => markPaid(t) }, icon('check'), 'Mark paid');
}

// Record that money changed hands. The amount can be lowered for a part payment.
function markPaid(t) {
  const cur = store.cur();
  openForm({
    title: `${nameOf(t.from)} paid ${nameOf(t.to)}`,
    submitLabel: 'Record payment',
    fields: [
      { name: 'amount', label: `Amount (${cur})`, type: 'money', value: t.amount, currency: cur, half: true },
      { name: 'paid_date', label: 'Date', type: 'date', value: todayISO(), half: true },
    ],
    onSubmit: (v) => {
      if (!(v.amount > 0)) throw new Error('Enter the amount that was paid.');
      store.upsert('payments', { from_id: t.from, to_id: t.to, amount: v.amount, paid_date: v.paid_date });
      toast('Payment recorded');
    },
  });
}

export function paymentRow(p, cur) {
  return h('div', { class: 'transfer payment' },
    h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(p.from_id) } }), h('strong', null, nameOf(p.from_id))),
    h('span', { class: 'muted' }, 'paid'),
    h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(p.to_id) } }), h('strong', null, nameOf(p.to_id))),
    p.paid_date ? h('span', { class: 'muted small' }, fmtDay(p.paid_date, { day: 'numeric', month: 'short' })) : null,
    h('span', { class: 'amt num' }, fmt(p.amount, p.currency || cur)),
    iconButton('trash', 'Remove payment', async () => {
      if (await confirmDialog('Remove this payment? The amount will show as owed again.', { okLabel: 'Remove', title: 'Remove payment?' })) {
        store.remove('payments', p.id);
      }
    }));
}

// Your own position, shown first when this device has picked a traveler.
export function youCard(net, transfers, cur) {
  const m = store.me();
  if (!m) return null;
  const v = net[m.id] || 0;
  const mine = transfers.filter((t) => t.from === m.id || t.to === m.id);
  return h('section', { class: 'card you-card' },
    h('div', { class: `you-amt ${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}` },
      v > 0 ? `You’re owed ${fmt(v, cur)}` : v < 0 ? `You owe ${fmt(-v, cur)}` : 'You’re settled up'),
    mine.map((t) => h('div', { class: 'you-line' },
      h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(t.from === m.id ? t.to : t.from) } }),
      t.from === m.id ? `Pay ${nameOf(t.to)}` : `${nameOf(t.from)} pays you`,
      h('span', { class: 'amt num' }, fmt(t.amount, cur)),
      markPaidButton(t))));
}

function billRow(b, items, order, cur) {
  const c = computeBill(b, items, order);
  return h('button', {
    class: 'trip-link', style: { width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit' },
    onClick: () => { editing = b.id; assignBy = 'item'; store.notify(); },
  },
  h('div', { class: 'meta' },
    h('div', null, b.title),
    h('div', { class: 'muted small' }, [safeCat(b.category) !== 'other' ? catLabel(b.category) : null, b.bill_date ? fmtDay(b.bill_date, { day: 'numeric', month: 'short' }) : null, b.paid_by ? `paid by ${nameOf(b.paid_by)}` : 'no payer', `${items.length} item${items.length === 1 ? '' : 's'}`].filter(Boolean).join(' · '))),
  c.complete ? null : h('span', { class: 'chip warn' }, 'Incomplete'),
  h('strong', { class: 'num' }, fmt(c.grandTotal, cur)));
}

function newBill() {
  const people = store.activeTravelers();
  if (!people.length) {
    toast('Add travelers first.', 'error');
    go(tripPath(store.state.tripId, 'setup'));
    return;
  }
  openForm({
    title: 'New bill',
    submitLabel: 'Create and add items',
    fields: [
      { name: 'title', label: 'What was it?', type: 'text', required: true, placeholder: 'e.g. Dinner at Taberna', maxlength: 200 },
      { name: 'bill_date', label: 'Date', type: 'date', value: todayISO(), half: true },
      { name: 'paid_by', label: 'Paid by', type: 'select', value: (store.me() || people[0]).id, half: true, options: people.map((t) => ({ value: t.id, label: t.name })) },
      { name: 'category', label: 'Category', type: 'select', value: 'other', options: CATEGORIES },
    ],
    onSubmit: (v) => {
      const row = store.upsert('bills', { title: v.title, bill_date: v.bill_date, paid_by: v.paid_by, category: v.category || 'other', tax: 0, tip: 0, fees: 0 });
      editing = row.id;
      assignBy = 'item';
    },
  });
}

// One amount shared equally. Saved as an ordinary bill with a single item, so it can be
// opened later and turned into an itemised bill.
// When the payer is the only person it is for, it is a personal expense: it counts in the
// Finances page (theirs, and the group total) but stays out of the shared bill list and the balances.
function quickSplit() {
  const people = store.activeTravelers();
  if (people.length < 2) {
    toast('Add at least two travelers first.', 'error');
    go(tripPath(store.state.tripId, 'setup'));
    return;
  }
  const cur = store.cur();
  const me = store.me();
  const sel = new Set(people.map((t) => t.id));

  const payer = h('select', { 'aria-label': 'Paid by', value: (me || people[0]).id },
    people.map((t) => h('option', { value: t.id }, t.name)));
  const hint = h('div', { class: 'muted small', role: 'status' });
  const chipEls = new Map();
  const isPersonal = () => sel.size === 1 && sel.has(payer.value);
  const sync = () => {
    for (const [id, el] of chipEls) el.setAttribute('aria-pressed', sel.has(id) ? 'true' : 'false');
    hint.textContent = isPersonal()
      ? 'Personal expense: it counts in Finances only, not in the group’s bills or balances.'
      : sel.size === 0 ? 'Pick at least one person.' : sel.size === people.length ? 'Split equally between everyone.' : `Split equally between ${sel.size} ${sel.size === 1 ? 'person' : 'people'}.`;
  };
  payer.addEventListener('change', sync);

  const chips = h('div', { class: 'person-chips', role: 'group', 'aria-label': 'Split equally between' },
    people.map((t) => {
      const chip = h('button', {
        type: 'button', class: 'pchip', 'aria-pressed': 'true', style: { '--swatch': t.color || '#7b8190' },
        onClick: () => { if (sel.has(t.id)) sel.delete(t.id); else sel.add(t.id); sync(); },
      }, h('span', { class: 'sw' }), t.name, youTag(t.id));
      chipEls.set(t.id, chip);
      return chip;
    }),
    h('button', {
      type: 'button', class: 'btn ghost sm',
      onClick: () => { sel.clear(); people.forEach((t) => sel.add(t.id)); sync(); },
    }, 'Everyone'),
    me ? h('button', {
      type: 'button', class: 'btn ghost sm',
      onClick: () => { sel.clear(); sel.add(me.id); payer.value = me.id; sync(); },
    }, 'Just me') : null);
  sync();

  openForm({
    title: 'Quick split',
    submitLabel: 'Save',
    fields: [
      { name: 'title', label: 'What was it?', type: 'text', required: true, placeholder: 'e.g. Taxi to the airport', maxlength: 200 },
      { name: 'amount', label: `Amount (${cur})`, type: 'money', currency: cur, half: true },
      { name: 'category', label: 'Category', type: 'select', value: 'other', options: CATEGORIES, half: true },
      { name: 'paid_by', label: 'Paid by', type: 'custom', node: payer, get: () => payer.value, half: true },
      { name: 'bill_date', label: 'Date', type: 'date', value: todayISO(), half: true },
      { name: 'who', label: 'Who was it for?', type: 'custom', node: h('div', { class: 'stack-sm' }, chips, hint), get: () => people.filter((t) => sel.has(t.id)).map((t) => t.id) },
    ],
    onSubmit: (v) => {
      if (!(v.amount > 0)) throw new Error('Enter the amount.');
      if (!v.who.length) throw new Error('Pick at least one person it was for.');
      const personal = v.who.length === 1 && v.who[0] === v.paid_by;
      const bill = store.upsert('bills', { title: v.title, bill_date: v.bill_date, paid_by: v.paid_by, category: v.category || 'other', personal, tax: 0, tip: 0, fees: 0 });
      store.upsert('bill_items', { bill_id: bill.id, name: v.title, price: v.amount, shared_by: v.who });
      toast(personal
        ? 'Personal expense saved. It’s on the Finances page.'
        : `${fmt(v.amount, cur)} split between ${v.who.length === people.length ? 'everyone' : v.who.length === 1 ? '1 person' : `${v.who.length} people`}`);
    },
  });
}

// ---------- editor ----------

function moneyInput(minor, cur, label, onCommit, extra = {}) {
  const input = h('input', {
    type: 'text', inputmode: 'decimal', value: toInput(minor || 0, cur), placeholder: '0.00', 'aria-label': label, ...extra,
  });
  input.addEventListener('change', () => onCommit(Math.max(0, parseMoney(input.value, cur))));
  return input;
}

function editorView(billId) {
  const cur = store.cur();
  const bill = store.state.bills.find((b) => b.id === billId);
  const items = store.state.bill_items.filter((i) => i.bill_id === billId);
  const people = store.activeTravelers();
  const order = orderIds();
  const c = computeBill(bill, items, order);
  const save =(patch) => store.upsert('bills', { id: bill.id, ...patch });

  const titleInput = h('input', { type: 'text', value: bill.title, 'aria-label': 'Bill title', maxlength: 200 });
  titleInput.addEventListener('change', () => { if (titleInput.value.trim()) save({ title: titleInput.value.trim() }); });
  const dateInput = h('input', { type: 'date', value: bill.bill_date || '', 'aria-label': 'Date' });
  dateInput.addEventListener('change', () => save({ bill_date: dateInput.value || null }));
  const payerOptions = store.allTravelers().filter((t) => !t.archived || t.id === bill.paid_by);
  // A bill always has a payer. The blank choice only shows on an old bill that has none, so it can be fixed.
  const payer = h('select', { 'aria-label': 'Paid by', value: bill.paid_by || '' },
    bill.paid_by ? null : h('option', { value: '' }, 'Choose who paid'),
    payerOptions.map((t) => h('option', { value: t.id }, t.name)));
  payer.addEventListener('change', () => { if (payer.value) save({ paid_by: payer.value }); });
  const category = h('select', { 'aria-label': 'Category', value: safeCat(bill.category) },
    CATEGORIES.map((c) => h('option', { value: c.value }, c.label)));
  category.addEventListener('change', () => save({ category: category.value }));

  return h('div', null,
    h('div', { class: 'page-head' },
      h('button', { class: 'btn ghost', onClick: () => { editing = null; store.notify(); } }, icon('back'), 'Bills'),
      h('span', { class: 'spacer' }),
      h('button', {
        class: 'btn danger',
        onClick: async () => {
          if (await confirmDialog(`Delete “${bill.title}” and its items?`)) { editing = null; store.remove('bills', bill.id); }
        },
      }, icon('trash'), 'Delete bill')),
    h('div', { class: 'stack' },
      h('section', { class: 'card stack' },
        h('div', { class: 'field' }, h('label', null, 'Bill'), titleInput),
        h('div', { class: 'row' },
          h('div', { class: 'field' }, h('label', null, 'Date'), dateInput),
          h('div', { class: 'field' }, h('label', null, 'Paid by'), payer),
          h('div', { class: 'field' }, h('label', null, 'Category'), category))),

      itemsSection(bill, items, people, c, cur),
      extrasCard(bill, cur),
      resultCard(bill, c, cur)));
}

// The items, with the By item / By person switch.
export function itemsSection(bill, items, people, c, cur) {
  return h('div', null,
    h('div', { class: 'section-head' },
      h('h2', null, 'Items'),
      h('button', { class: 'btn sm', onClick: () => { assignBy = 'item'; addItem(bill, items); } }, icon('plus'), 'Add item')),
    items.length
      ? h('div', { class: 'stack-sm' },
        h('div', null, h('div', { class: 'seg', role: 'group', 'aria-label': 'Assign items' },
          h('button', { type: 'button', 'aria-pressed': assignBy === 'item' ? 'true' : 'false', onClick: () => { assignBy = 'item'; store.notify(); } }, 'By item'),
          h('button', { type: 'button', 'aria-pressed': assignBy === 'person' ? 'true' : 'false', onClick: () => { assignBy = 'person'; store.notify(); } }, 'By person'))),
        assignBy === 'person'
          ? byPersonView(items, people, c, cur)
          : h('div', { class: 'list' }, items.map((it) => itemRow(it, people, cur))))
      : h('div', { class: 'empty' }, 'Add each item and tap who shared it. Tap “Everyone” for things split by all.'));
}

export function extrasCard(bill, cur) {
  const save = (patch) => store.upsert('bills', { id: bill.id, ...patch });
  // read the items at click time: a price typed a moment ago may not have been redrawn yet
  const tipPct = (pct) => h('button', {
    type: 'button', class: 'btn sm',
    onClick: () => {
      const total = store.state.bill_items.filter((i) => i.bill_id === bill.id).reduce((s, i) => s + (i.price || 0), 0);
      save({ tip: Math.round((total * pct) / 100) });
    },
  }, `${pct}%`);
  return h('section', { class: 'card stack' },
    h('h2', null, 'Tax, tip and fees'),
    h('p', { class: 'muted small' }, 'Split in proportion to each person’s items.'),
    h('div', { class: 'row' },
      h('div', { class: 'field' }, h('label', null, 'Tax'), moneyInput(bill.tax, cur, 'Tax', (v) => save({ tax: v }))),
      h('div', { class: 'field' }, h('label', null, 'Tip'), moneyInput(bill.tip, cur, 'Tip', (v) => save({ tip: v }))),
      h('div', { class: 'field' }, h('label', null, 'Fees / service'), moneyInput(bill.fees, cur, 'Fees', (v) => save({ fees: v })))),
    h('div', { class: 'form-actions' }, h('span', { class: 'muted small' }, 'Tip from items:'), tipPct(10), tipPct(15), tipPct(20)));
}

function itemRow(it, people, cur) {
  const sel = new Set(it.shared_by || []);
  const nameInput = h('input', { type: 'text', value: it.name || '', placeholder: 'Item', 'aria-label': 'Item name', 'data-item': it.id, maxlength: 200 });
  nameInput.addEventListener('change', () => store.upsert('bill_items', { id: it.id, name: nameInput.value.trim() }));
  const unassigned = !people.some((p) => sel.has(p.id)) && !(it.shared_by || []).some((id) => store.traveler(id));
  const toggle = (id) => {
    const next = sel.has(id) ? [...sel].filter((x) => x !== id) : [...sel, id];
    store.upsert('bill_items', { id: it.id, shared_by: next });
  };
  const everyone = () => {
    const all = people.every((p) => sel.has(p.id));
    const keep = [...sel].filter((id) => !people.some((p) => p.id === id)); // former travelers stay as-is
    store.upsert('bill_items', { id: it.id, shared_by: all ? keep : [...keep, ...people.map((p) => p.id)] });
  };
  return h('div', { class: `bill-item ${unassigned && it.price ? 'unassigned' : ''}` },
    h('div', { class: 'top' },
      nameInput,
      moneyInput(it.price, cur, 'Price', (v) => store.upsert('bill_items', { id: it.id, price: v })),
      iconButton('trash', 'Remove item', () => store.remove('bill_items', it.id))),
    h('div', { class: 'person-chips', role: 'group', 'aria-label': 'Shared by' },
      people.map((t) => h('button', {
        type: 'button', class: 'pchip', 'aria-pressed': sel.has(t.id) ? 'true' : 'false', style: { '--swatch': t.color || '#7b8190' },
        onClick: () => toggle(t.id),
      }, h('span', { class: 'sw' }), t.name, youTag(t.id))),
      h('button', { type: 'button', class: 'btn ghost sm', onClick: everyone }, people.every((p) => sel.has(p.id)) ? 'Clear' : 'Everyone')),
    unassigned && it.price ? h('div', { class: 'muted small' }, 'Nobody is assigned yet, so this item is left out of the split.') : null);
}

// Assign by person: pick someone, then tap everything they had.
function byPersonView(items, people, c, cur) {
  if (!people.length) return h('div', { class: 'empty' }, 'Add people first.');
  if (!people.some((t) => t.id === assignWho)) assignWho = (store.me() || people[0]).id;
  const who = people.find((t) => t.id === assignWho);

  return h('div', { class: 'stack-sm' },
    h('div', { class: 'person-chips', role: 'group', 'aria-label': 'Who to assign' },
      people.map((t) => h('button', {
        type: 'button', class: 'pchip', 'aria-pressed': t.id === assignWho ? 'true' : 'false', style: { '--swatch': t.color || '#7b8190' },
        onClick: () => { assignWho = t.id; store.notify(); },
      }, h('span', { class: 'sw' }), t.name, youTag(t.id), h('span', { class: 'num muted small' }, fmt(c.per[t.id]?.subtotal || 0, cur))))),
    h('p', { class: 'muted small' }, `Tap what ${store.isMe(who.id) ? 'you' : who.name} had. Tap again to take it off. An item several people tap is split equally between them.`),
    h('div', { class: 'list' }, items.map((it) => {
      const sharers = (it.shared_by || []).map((id) => store.traveler(id)).filter(Boolean);
      const on = sharers.some((t) => t.id === who.id);
      return h('button', {
        type: 'button', class: 'assign-row', 'aria-pressed': on ? 'true' : 'false',
        'aria-label': `${it.name || 'Unnamed item'}, ${fmt(it.price || 0, cur)}${on ? `, assigned to ${who.name}` : ''}`,
        onClick: () => {
          const ids = it.shared_by || [];
          store.upsert('bill_items', { id: it.id, shared_by: on ? ids.filter((id) => id !== who.id) : [...ids, who.id] });
        },
      },
      h('span', { class: 'tick' }, on ? icon('check', 18) : null),
      h('span', { class: 'what' },
        h('span', { class: 'name' }, it.name || 'Unnamed item'),
        h('span', { class: 'muted small' }, sharers.length
          ? [sharers.map((t) => h('span', { class: 'dot-sw', title: t.name, style: { '--swatch': t.color || '#7b8190' } })),
            sharers.length === 1 ? sharers[0].name : `split ${sharers.length} ways`]
          : 'Nobody yet')),
      h('span', { class: 'num price' }, fmt(it.price || 0, cur)));
    })));
}

function addItem(bill, items) {
  const row = store.upsert('bill_items', { bill_id: bill.id, name: '', price: 0, shared_by: [] });
  pendingFocus = row.id;
}

export function resultCard(bill, c, cur) {
  const rows = store.allTravelers().filter((t) => !t.archived || c.per[t.id].total > 0);
  const unassignedTotal = c.unassigned.reduce((s, i) => s + (i.price || 0), 0);
  return h('section', { class: 'stack' },
    h('div', { class: 'section-head', style: { marginBottom: 0 } }, h('h2', null, 'Who owes what')),
    h('div', { class: 'table-wrap' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', null, 'Person'), h('th', { class: 'r' }, 'Items'), h('th', { class: 'r' }, 'Tax, tip, fees'), h('th', { class: 'r' }, 'Total'))),
      h('tbody', null, rows.map((t) => h('tr', null,
        h('td', null, h('span', { class: 'dot-sw', style: { '--swatch': t.color || '#7b8190' } }), t.name, youTag(t.id)),
        h('td', { class: 'r num' }, fmt(c.per[t.id].subtotal, cur)),
        h('td', { class: 'r num' }, fmt(c.per[t.id].extras, cur)),
        h('td', { class: 'r num', style: { fontWeight: 600 } }, fmt(c.per[t.id].total, cur))))),
      h('tfoot', null, h('tr', null,
        h('td', null, 'Split total'),
        h('td', { class: 'r num' }, fmt(c.assignedTotal, cur)),
        h('td', { class: 'r num' }, fmt(c.extrasAllocated, cur)),
        h('td', { class: 'r num' }, fmt(c.owedTotal, cur)))))),
    c.unassigned.length
      ? h('div', { class: 'banner' }, `${c.unassigned.length} item${c.unassigned.length > 1 ? 's' : ''} (${fmt(unassignedTotal, cur)}) not assigned to anyone yet. Bill total ${fmt(c.grandTotal, cur)}; split so far ${fmt(c.owedTotal, cur)}.`)
      : null,
    !c.unassigned.length && c.extras > 0 && c.extrasAllocated === 0
      ? h('div', { class: 'banner' }, 'Tax, tip and fees can’t be split until at least one item is assigned.')
      : null,
    !bill.paid_by ? h('div', { class: 'banner' }, 'Choose who paid so this bill counts toward the balances.') : null);
}
