// New trip, step by step: the trip, the dates, who's coming, then a share screen.
// Nothing is created until the last step is submitted, so cancelling leaves nothing behind.

import { h, icon, mount } from '../lib/dom.js';
import { api } from '../api.js';
import * as store from '../store.js';
import { go, tripPath, shareLink } from '../router.js';
import { CURRENCIES, deviceCurrency } from '../lib/currency.js';
import { shareTrip, hasShareSheet } from '../share.js';

const STEPS = ['Trip', 'Dates', 'People'];
const OTHER = 'other';

let st = null;   // what has been entered so far; kept while the page is redrawn
let root = null;

function fresh() {
  return {
    step: 0, name: '', destination: '', currency: deviceCurrency(), code: '',
    start: '', end: '', me: store.savedName(), others: [], draft: '',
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

function paint(focus = false) {
  if (!root) return;
  mount(root, st.done ? doneView() : [progress(), [tripStep, datesStep, peopleStep][st.step]()]);
  if (focus) {
    const first = root.querySelector('input, select');
    if (first && window.matchMedia('(min-width: 700px)').matches) first.focus();
  }
}

const goStep = (n) => { st.step = n; st.error = ''; paint(true); };
const fail = (msg) => { st.error = msg; paint(); };

function progress() {
  return h('div', { class: 'wizard-head' },
    h('div', { class: 'muted small' }, `New trip · Step ${st.step + 1} of ${STEPS.length}`),
    h('ol', { class: 'steps' }, STEPS.map((s, i) => h('li', {
      class: i < st.step ? 'done' : i === st.step ? 'now' : '', 'aria-current': i === st.step ? 'step' : null,
    }, s))));
}

// A text-like input bound to one key of the wizard state.
function bound(key, attrs) {
  const el = h('input', { ...attrs, value: st[key] });
  el.addEventListener('input', () => { st[key] = el.value; });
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

// ---------- step 1: the trip ----------

function tripStep() {
  const cur = h('select', { id: 'nt-cur', value: CURRENCIES.some((c) => c.value === st.currency) || st.currency === OTHER ? st.currency : OTHER },
    CURRENCIES.map((c) => h('option', { value: c.value }, c.label)),
    h('option', { value: OTHER }, 'Other…'));
  cur.addEventListener('change', () => { st.currency = cur.value; paint(); });

  return stepForm('Name your trip', null, () => {
    st.name = st.name.trim();
    st.destination = st.destination.trim();
    if (!st.name) return fail('Give the trip a name.');
    if (st.currency === OTHER && !/^[A-Za-z]{3}$/.test(st.code.trim())) return fail('Use a 3-letter currency code such as USD, EUR or JPY.');
    goStep(1);
  },
  h('div', { class: 'field' }, h('label', { for: 'nt-name' }, 'Trip name *'),
    bound('name', { type: 'text', id: 'nt-name', maxlength: 120, placeholder: 'e.g. Lisbon long weekend', autocomplete: 'off' })),
  h('div', { class: 'field' }, h('label', { for: 'nt-dest' }, 'Destination (optional)'),
    bound('destination', { type: 'text', id: 'nt-dest', maxlength: 120, autocomplete: 'off' })),
  h('div', { class: 'field' }, h('label', { for: 'nt-cur' }, 'Currency'), cur,
    h('div', { class: 'muted small' }, 'Guessed from where you are. One currency applies to the whole trip.')),
  st.currency === OTHER
    ? h('div', { class: 'field' }, h('label', { for: 'nt-code' }, '3-letter currency code'),
      bound('code', { type: 'text', id: 'nt-code', maxlength: 3, placeholder: 'e.g. PHP', autocomplete: 'off' }))
    : null,
  h('div', { class: 'form-actions' },
    h('button', { type: 'submit', class: 'btn primary' }, 'Next'),
    h('a', { class: 'btn', href: '#/' }, 'Cancel')));
}

// ---------- step 2: dates ----------

function datesStep() {
  return stepForm('When is it?', 'Each date gets its own day in the itinerary. You can change this later in Settings.', () => {
    if (!st.start && !st.end) return fail('Pick the dates, or choose “Not sure yet”.');
    if (!st.start || !st.end) return fail('Pick both a start and an end date, or choose “Not sure yet”.');
    if (st.end < st.start) return fail('The end date is before the start date.');
    if ((new Date(st.end) - new Date(st.start)) / 864e5 > 60) return fail('That’s longer than 61 days. Choose “Not sure yet” and add days by hand.');
    goStep(2);
  },
  h('div', { class: 'row' },
    h('div', { class: 'field' }, h('label', { for: 'nt-start' }, 'Start date'), bound('start', { type: 'date', id: 'nt-start' })),
    h('div', { class: 'field' }, h('label', { for: 'nt-end' }, 'End date'), bound('end', { type: 'date', id: 'nt-end' }))),
  h('div', { class: 'form-actions' },
    h('button', { type: 'submit', class: 'btn primary' }, 'Next'),
    h('button', { type: 'button', class: 'btn', onClick: () => { st.start = ''; st.end = ''; goStep(2); } }, 'Not sure yet'),
    h('span', { class: 'spacer' }),
    h('button', { type: 'button', class: 'btn ghost', onClick: () => goStep(0) }, icon('back'), 'Back')));
}

// ---------- step 3: people ----------

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function addOther() {
  const name = st.draft.trim();
  st.draft = '';
  if (name && !same(name, st.me) && !st.others.some((o) => same(o, name)) && st.others.length < 30) st.others.push(name);
}

function peopleStep() {
  const draft = bound('draft', { type: 'text', id: 'nt-other', maxlength: 40, placeholder: 'Name', autocomplete: 'off' });
  const add = () => { addOther(); st.error = ''; paint(); root.querySelector('#nt-other')?.focus(); };
  draft.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  return stepForm('Who’s coming?', 'Add anyone you already know is coming. Others can add themselves when they open the link.', create,
    h('div', { class: 'field' }, h('label', { for: 'nt-me' }, 'Your name *'),
      bound('me', { type: 'text', id: 'nt-me', maxlength: 40, autocomplete: 'off' })),
    h('div', { class: 'field' }, h('label', { for: 'nt-other' }, 'Who else? (optional)'),
      h('div', { class: 'add-person' }, draft, h('button', { type: 'button', class: 'btn', onClick: add }, icon('plus'), 'Add'))),
    st.others.length
      ? h('div', { class: 'person-chips', role: 'list', 'aria-label': 'Also coming' }, st.others.map((name, i) => h('button', {
        type: 'button', class: 'pchip', role: 'listitem', 'aria-pressed': 'true', title: `Remove ${name}`, 'aria-label': `Remove ${name}`,
        style: { '--swatch': store.PALETTE[(i + 1) % store.PALETTE.length] },
        onClick: () => { st.others.splice(i, 1); paint(); },
      }, h('span', { class: 'sw' }), name, icon('close', 14))))
      : null,
    h('div', { class: 'form-actions' },
      h('button', { type: 'submit', class: 'btn primary', disabled: st.busy }, st.busy ? 'Creating…' : 'Create trip'),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn ghost', disabled: st.busy, onClick: () => goStep(1) }, icon('back'), 'Back')));
}

async function create() {
  if (st.busy) return;
  st.me = st.me.trim();
  if (!st.me) return fail('Add your name.');
  addOther(); // a name typed but not yet added still counts
  st.others = st.others.filter((o) => !same(o, st.me));
  st.busy = true;
  st.error = '';
  paint();
  try {
    const currency = (st.currency === OTHER ? st.code.trim() : st.currency).toUpperCase();
    const res = await api.createTrip({ name: st.name, destination: st.destination, start: st.start, end: st.end, currency });
    store.rememberTrip({ id: res.trip_id, code: res.code, name: st.name, destination: st.destination });
    await store.open(res.trip_id, res.code); // also keeps the new code in memory if browser storage is blocked
    if (store.state.status !== 'ready' || store.state.tripId !== res.trip_id) throw new Error(store.state.error?.message || 'The trip was created but could not be opened. Find it on the home screen.');
    // the creator is the first traveler, and this device is them
    [st.me, ...st.others].forEach((name, i) => {
      const t = store.upsert('travelers', { name, color: store.PALETTE[i % store.PALETTE.length], sort_order: i, archived: false });
      if (i === 0) store.setMe(t.id);
    });
    store.setName(st.me);
    st.done = true;
  } catch (e) {
    st.error = e.message || 'Could not create the trip.';
  }
  st.busy = false;
  paint();
}

// ---------- done: share ----------

function doneView() {
  const { tripId, code } = store.state;
  const link = shareLink(tripId, code, 'trip');
  const n = st.others.length;
  return h('div', { class: 'stack' },
    h('h1', null, 'Your trip is ready'),
    h('p', { class: 'muted' }, n
      ? `${st.name} is set up with you and ${n} other${n === 1 ? '' : 's'}. Send them the link so they can open it and pick their name.`
      : `${st.name} is set up. Send the link to everyone who’s coming; they add themselves when they open it.`),
    h('div', { class: 'field' },
      h('label', { for: 'nt-link' }, 'Trip link'),
      // one action: the share sheet on a phone, copy on a computer
      h('div', { class: 'add-person' },
        h('input', { id: 'nt-link', type: 'text', value: link, readonly: true, onFocus: (e) => e.target.select() }),
        hasShareSheet()
          ? h('button', { type: 'button', class: 'btn primary', onClick: shareTrip }, icon('link'), 'Share')
          : h('button', { type: 'button', class: 'btn primary', onClick: shareTrip }, icon('copy'), 'Copy link')),
      h('div', { class: 'muted small' }, 'Anyone with this link can view and edit the trip. You can find it again with Share in the top bar.')),
    h('div', { class: 'form-actions' },
      h('button', { type: 'button', class: 'btn', onClick: () => go(tripPath(tripId, 'itinerary')) }, 'Go to the itinerary')));
}
