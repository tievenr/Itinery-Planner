// Split a bill, step by step: who is splitting and who paid, then the items.
// Nothing is created until the items are in; then the link is offered straight away,
// so friends can open it and tap what they had.

import { h, icon, mount } from '../lib/dom.js';
import { api } from '../api.js';
import * as store from '../store.js';
import { go, entryPath, shareLink, BILL } from '../router.js';
import { CURRENCIES, deviceCurrency } from '../lib/currency.js';
import { shareTrip, hasShareSheet } from '../share.js';
import { fmt, parse as parseMoney } from '../lib/money.js';
import { todayISO } from '../lib/dates.js';

const STEPS = ['People', 'Items'];
const OTHER = 'other';
const MAX_ITEMS = 60;

let st = null;   // what has been entered so far; kept while the page is redrawn
let root = null;

function fresh() {
  return {
    step: 0, name: '', currency: deviceCurrency(), code: '',
    me: store.savedName(), others: [], draft: '', payer: '', // payer: '' is me, else one of others
    items: [{ name: '', price: '' }],
    busy: false, error: '', done: false,
  };
}

export function reset() {
  st = null;
  root = null;
}

export function render() {
  if (!st) st = fresh();
  root = h('main', { class: 'home wizard', id: 'page' }); // id: the app won't redraw over typing here
  paint();
  return root;
}

function paint(focus) {
  if (!root) return;
  mount(root, st.done ? doneView() : [progress(), [peopleStep, itemsStep][st.step]()]);
  const el = typeof focus === 'string' ? root.querySelector(focus) : focus ? root.querySelector('input, select') : null;
  if (el && (typeof focus === 'string' || window.matchMedia('(min-width: 700px)').matches)) el.focus();
}

const goStep = (n) => { st.step = n; st.error = ''; paint(true); };
const fail = (msg) => { st.error = msg; paint(); };
const cur = () => (st.currency === OTHER ? st.code.trim() : st.currency).toUpperCase();

function progress() {
  return h('div', { class: 'wizard-head' },
    h('div', { class: 'muted small' }, `Split a bill · Step ${st.step + 1} of ${STEPS.length}`),
    h('ol', { class: 'steps two' }, STEPS.map((s, i) => h('li', {
      class: i < st.step ? 'done' : i === st.step ? 'now' : '', 'aria-current': i === st.step ? 'step' : null,
    }, s))));
}

function bound(obj, key, attrs) {
  const el = h('input', { ...attrs, value: obj[key] });
  el.addEventListener('input', () => { obj[key] = el.value; });
  return el;
}

const errorBox = () => (st.error ? h('div', { class: 'err', role: 'alert' }, st.error) : null);

function stepForm(title, lead, onSubmit, ...children) {
  return h('form', { class: 'form', novalidate: true, onSubmit: (e) => { e.preventDefault(); onSubmit(); } },
    h('h1', null, title),
    lead ? h('p', { class: 'muted' }, lead) : null,
    children,
    errorBox());
}

// ---------- step 1: the bill and the people ----------

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function addOther() {
  const name = st.draft.trim();
  st.draft = '';
  if (name && !same(name, st.me) && !st.others.some((o) => same(o, name)) && st.others.length < 30) st.others.push(name);
}

function peopleStep() {
  const draft = bound(st, 'draft', { type: 'text', id: 'ns-other', maxlength: 40, placeholder: 'Name', autocomplete: 'off' });
  const add = () => { addOther(); st.error = ''; paint('#ns-other'); };
  draft.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  if (st.payer && !st.others.includes(st.payer)) st.payer = '';
  const payer = h('select', { id: 'ns-payer', value: st.payer },
    h('option', { value: '' }, 'Me'),
    st.others.map((o) => h('option', { value: o }, o)));
  payer.addEventListener('change', () => { st.payer = payer.value; });

  const curSel = h('select', { id: 'ns-cur', value: CURRENCIES.some((c) => c.value === st.currency) || st.currency === OTHER ? st.currency : OTHER },
    CURRENCIES.map((c) => h('option', { value: c.value }, c.label)),
    h('option', { value: OTHER }, 'Other…'));
  curSel.addEventListener('change', () => { st.currency = curSel.value; paint(); });

  return stepForm('Split a bill', 'For one bill where people had different things. Friends can add themselves from the link.', () => {
    st.name = st.name.trim();
    st.me = st.me.trim();
    if (!st.name) return fail('Give the bill a name.');
    if (!st.me) return fail('Add your name.');
    if (st.currency === OTHER && !/^[A-Za-z]{3}$/.test(st.code.trim())) return fail('Use a 3-letter currency code such as USD, EUR or JPY.');
    addOther(); // a name typed but not yet added still counts
    st.others = st.others.filter((o) => !same(o, st.me));
    goStep(1);
  },
  h('div', { class: 'field' }, h('label', { for: 'ns-name' }, 'What is the bill for? *'),
    bound(st, 'name', { type: 'text', id: 'ns-name', maxlength: 120, placeholder: 'e.g. Dinner at Taberna', autocomplete: 'off' })),
  h('div', { class: 'field' }, h('label', { for: 'ns-me' }, 'Your name *'),
    bound(st, 'me', { type: 'text', id: 'ns-me', maxlength: 40, autocomplete: 'off' })),
  h('div', { class: 'field' }, h('label', { for: 'ns-other' }, 'Who else is splitting it?'),
    h('div', { class: 'add-person' }, draft, h('button', { type: 'button', class: 'btn', onClick: add }, icon('plus'), 'Add'))),
  st.others.length
    ? h('div', { class: 'person-chips', role: 'list', 'aria-label': 'Also splitting' }, st.others.map((name, i) => h('button', {
      type: 'button', class: 'pchip', role: 'listitem', 'aria-pressed': 'true', title: `Remove ${name}`, 'aria-label': `Remove ${name}`,
      style: { '--swatch': store.PALETTE[(i + 1) % store.PALETTE.length] },
      onClick: () => { st.others.splice(i, 1); paint(); },
    }, h('span', { class: 'sw' }), name, icon('close', 14))))
    : null,
  h('div', { class: 'row' },
    h('div', { class: 'field' }, h('label', { for: 'ns-payer' }, 'Who paid?'), payer),
    h('div', { class: 'field' }, h('label', { for: 'ns-cur' }, 'Currency'), curSel)),
  st.currency === OTHER
    ? h('div', { class: 'field' }, h('label', { for: 'ns-code' }, '3-letter currency code'),
      bound(st, 'code', { type: 'text', id: 'ns-code', maxlength: 3, placeholder: 'e.g. PHP', autocomplete: 'off' }))
    : null,
  h('div', { class: 'form-actions' },
    h('button', { type: 'submit', class: 'btn primary' }, 'Next'),
    h('a', { class: 'btn', href: '#/' }, 'Cancel')));
}

// ---------- step 2: the items ----------

const priceOf = (it) => Math.max(0, parseMoney(it.price, cur()) || 0);
const totalText = () => `Total ${fmt(st.items.reduce((s, it) => s + priceOf(it), 0), cur())}`;

function itemsStep() {
  const total = h('strong', { class: 'num', id: 'ns-total' }, totalText());
  const addRow = () => {
    if (st.items.length >= MAX_ITEMS) return;
    st.items.push({ name: '', price: '' });
    st.error = '';
    paint(`.ns-item:last-child input`);
  };

  const rows = st.items.map((it, i) => {
    const name = bound(it, 'name', { type: 'text', maxlength: 200, placeholder: 'Item', 'aria-label': `Item ${i + 1} name`, autocomplete: 'off' });
    const price = bound(it, 'price', { type: 'text', inputmode: 'decimal', placeholder: '0.00', 'aria-label': `Item ${i + 1} price`, autocomplete: 'off' });
    price.addEventListener('input', () => { total.textContent = totalText(); });
    // Enter moves on like a till: name -> price -> a new row
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); price.focus(); } });
    price.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } });
    return h('div', { class: 'ns-item' }, name, price,
      h('button', {
        type: 'button', class: 'btn ghost icon-only sm', title: 'Remove item', 'aria-label': `Remove item ${i + 1}`,
        disabled: st.items.length === 1,
        onClick: () => { st.items.splice(i, 1); paint(); },
      }, icon('trash')));
  });

  return stepForm('What’s on the bill?', `Type each item and its price in ${cur()}. Tax and tip come after.`, create,
    h('div', { class: 'stack-sm' }, rows),
    h('div', { class: 'form-actions' },
      h('button', { type: 'button', class: 'btn', disabled: st.items.length >= MAX_ITEMS, onClick: addRow }, icon('plus'), 'Add item'),
      h('span', { class: 'spacer' }),
      total),
    h('div', { class: 'form-actions' },
      h('button', { type: 'submit', class: 'btn primary', disabled: st.busy }, st.busy ? 'Creating…' : 'Create and get the link'),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn ghost', disabled: st.busy, onClick: () => goStep(0) }, icon('back'), 'Back')));
}

async function create() {
  if (st.busy) return;
  const items = st.items
    .map((it) => ({ name: it.name.trim(), price: priceOf(it) }))
    .filter((it) => it.name || it.price > 0);
  if (!items.length) return fail('Add at least one item with a price.');
  const blank = items.find((it) => !(it.price > 0));
  if (blank) return fail(`Add a price for “${blank.name}”, or remove it.`);

  st.busy = true;
  st.error = '';
  paint();
  try {
    const res = await api.createTrip({ name: st.name, currency: cur() });
    store.rememberTrip({ id: res.trip_id, code: res.code, kind: BILL, name: st.name });
    await store.open(res.trip_id, res.code, BILL);
    if (store.state.status !== 'ready' || store.state.tripId !== res.trip_id) throw new Error(store.state.error?.message || 'The bill was created but could not be opened. Find it on the home screen.');
    // the creator is the first person, and this device is them
    const ids = {};
    [st.me, ...st.others].forEach((name, i) => {
      const t = store.upsert('travelers', { name, color: store.PALETTE[i % store.PALETTE.length], sort_order: i, archived: false });
      ids[i === 0 ? '' : name] = t.id;
      if (i === 0) store.setMe(t.id);
    });
    store.setName(st.me);
    const bill = store.upsert('bills', { title: st.name, bill_date: todayISO(), paid_by: ids[st.payer] || ids[''], category: 'other', tax: 0, tip: 0, fees: 0 });
    items.forEach((it, i) => store.upsert('bill_items', { bill_id: bill.id, name: it.name || `Item ${i + 1}`, price: it.price, shared_by: [] }));
    st.count = items.length;
    st.done = true;
  } catch (e) {
    st.error = e.message || 'Could not create the bill.';
  }
  st.busy = false;
  paint();
}

// ---------- done: share, then say who had what ----------

function doneView() {
  const { tripId, code } = store.state;
  const link = shareLink(tripId, code, BILL);
  return h('div', { class: 'stack' },
    h('h1', null, 'Your bill is ready to split'),
    h('p', { class: 'muted' }, `${st.name} has ${st.count} item${st.count === 1 ? '' : 's'}. Send the link so everyone can tap what they had, or do it for them yourself.`),
    h('div', { class: 'field' },
      h('label', { for: 'ns-link' }, 'Bill link'),
      h('div', { class: 'add-person' },
        h('input', { id: 'ns-link', type: 'text', value: link, readonly: true, onFocus: (e) => e.target.select() }),
        hasShareSheet()
          ? h('button', { type: 'button', class: 'btn', onClick: shareTrip }, icon('link'), 'Share')
          : h('button', { type: 'button', class: 'btn', onClick: shareTrip }, icon('copy'), 'Copy link')),
      h('div', { class: 'muted small' }, 'Anyone with this link can view and edit the bill. You can find it again with Share in the top bar.')),
    h('div', { class: 'form-actions' },
      h('button', { type: 'button', class: 'btn primary', onClick: () => go(entryPath(tripId, BILL)) }, 'Say who had what')));
}
