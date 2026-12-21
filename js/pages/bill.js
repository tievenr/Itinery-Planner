// A standalone bill: one itemised bill and the people splitting it, with no trip around it.
// It is stored like a trip that holds a single bill, so the item editor, the maths and
// the payments are the same ones the Bills page of a trip uses.

import { h, icon, iconButton, openForm, toast, confirmDialog } from '../lib/dom.js';
import * as store from '../store.js';
import { fmt } from '../lib/money.js';
import { fmtDay, todayISO } from '../lib/dates.js';
import { computeBill, balances, settle } from '../lib/split.js';
import { shareLink } from '../router.js';
import { settleSummary } from '../lib/summary.js';
import { shareText, hasShareSheet } from '../share.js';
import {
  setAssign, focusPending, itemsSection, extrasCard, resultCard, youCard, markPaidButton, paymentRow,
} from './splitter.js';

let shownFor = null; // the bill this screen was last set up for
let lastMe = null;   // so picking yourself moves the "By person" view to you

export function unmount() {
  shownFor = null;
  lastMe = null;
  setAssign('item', null);
}

const nameOf = (id) => store.traveler(id)?.name || 'Someone removed';
const swatchOf = (id) => store.traveler(id)?.color || '#7b8190';

export function render(root) {
  const s = store.state;
  const bill = s.bills[0];
  if (!bill) {
    root.append(noBill());
    return;
  }

  // People open this to tap what they had, so it starts on By person, on themselves.
  const me = store.me();
  if (shownFor !== bill.id) {
    shownFor = bill.id;
    lastMe = me?.id || null;
    setAssign('person', me?.id || null);
  } else if ((me?.id || null) !== lastMe) {
    lastMe = me?.id || null;
    if (me) setAssign('person', me.id);
  }

  const cur = store.cur();
  const items = s.bill_items.filter((i) => i.bill_id === bill.id);
  const people = store.activeTravelers();
  const order = store.allTravelers().map((t) => t.id);
  const c = computeBill(bill, items, order);
  const payments = [...s.payments].sort((a, b) => String(b.paid_date || '').localeCompare(String(a.paid_date || '')));
  const { net, owed } = balances([bill], { [bill.id]: items }, order, payments);
  const transfers = settle(net);

  root.append(h('div', null,
    h('div', { class: 'page-head' }, h('h1', null, bill.title || s.trip?.name || 'Bill')),
    h('div', { class: 'stack' },
      h('p', { class: 'muted bill-sub' }, [
        bill.paid_by ? `Paid by ${store.isMe(bill.paid_by) ? 'you' : nameOf(bill.paid_by)}` : 'No payer chosen',
        bill.bill_date ? fmtDay(bill.bill_date, { day: 'numeric', month: 'short' }) : null,
        `Total ${fmt(c.grandTotal, cur)}`,
      ].filter(Boolean).join(' · ')),
      people.length < 2
        ? h('div', { class: 'banner' }, 'Only one person so far. Add the others below, or send them the link so they add themselves.')
        : null,
      items.length ? youCard(net, transfers, cur) : null,
      itemsSection(bill, items, people, c, cur),
      extrasCard(bill, cur),
      resultCard(bill, c, cur),
      items.length ? settleSection(bill, transfers, owed, cur) : null,
      payments.length ? h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'Payments')),
        h('div', { class: 'list' }, payments.map((p) => paymentRow(p, cur)))) : null,
      peopleSection(bill, people),
      detailsCard(bill))));
  focusPending(root);
}

// A bill link whose bill was deleted elsewhere (or a trip link opened as a bill).
function noBill() {
  return h('div', { class: 'stack' },
    h('div', { class: 'page-head' }, h('h1', null, store.state.trip?.name || 'Bill')),
    h('div', { class: 'empty' }, 'There is no bill here yet.'),
    h('div', { class: 'form-actions' },
      h('button', {
        class: 'btn primary',
        onClick: () => {
          const payer = store.me() || store.activeTravelers()[0];
          store.upsert('bills', { title: store.state.trip?.name || 'Bill', bill_date: todayISO(), paid_by: payer?.id || null, category: 'other', tax: 0, tip: 0, fees: 0 });
        },
      }, icon('plus'), 'Start the bill')));
}

// ---------- settle up ----------

function settleSection(bill, transfers, owed, cur) {
  const s = store.state;
  const summary = () => settleSummary({
    tripName: bill.title || s.trip?.name,
    transfers: transfers.map((t) => ({ from: nameOf(t.from), to: nameOf(t.to), amount: fmt(t.amount, cur) })),
    shares: store.allTravelers().filter((t) => owed[t.id] > 0).map((t) => ({ name: t.name, amount: fmt(owed[t.id], cur) })),
    link: shareLink(s.tripId, s.code, s.kind),
    what: 'bill',
  });
  return h('div', null,
    h('div', { class: 'section-head' },
      h('h2', null, 'Settle up'),
      h('button', {
        type: 'button', class: 'btn sm', title: 'Who pays whom, as text for the group chat',
        onClick: () => shareText(summary(), 'Summary copied. Paste it into the group chat.'),
      }, icon(hasShareSheet() ? 'link' : 'copy'), hasShareSheet() ? 'Share summary' : 'Copy summary')),
    transfers.length
      ? h('div', { class: 'list' }, transfers.map((t) => h('div', { class: 'transfer' },
        h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(t.from) } }), h('strong', null, nameOf(t.from))),
        h('span', { class: 'muted' }, 'pays'),
        h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': swatchOf(t.to) } }), h('strong', null, nameOf(t.to))),
        h('span', { class: 'amt num' }, fmt(t.amount, cur)),
        markPaidButton(t))))
      : h('div', { class: 'empty' }, bill.paid_by ? 'Nothing to pay yet. Amounts appear as items are assigned.' : 'Choose who paid to see who pays whom.'));
}

// ---------- people ----------

function peopleSection(bill, people) {
  return h('div', null,
    h('div', { class: 'section-head' },
      h('h2', null, 'People'),
      h('button', { class: 'btn sm', onClick: addPerson }, icon('plus'), 'Add person')),
    h('div', { class: 'list' }, people.map((t) => h('div', { class: 'transfer person-row' },
      h('span', null, h('span', { class: 'dot-sw', style: { '--swatch': t.color || '#7b8190' } }), t.name,
        store.isMe(t.id) ? h('span', { class: 'you-tag' }, 'you') : null),
      t.id === bill.paid_by ? h('span', { class: 'muted small' }, 'paid the bill') : null,
      h('span', { class: 'spacer' }),
      iconButton('close', `Remove ${t.name}`, () => removePerson(t, bill))))));
}

function addPerson() {
  openForm({
    title: 'Add a person',
    submitLabel: 'Add',
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true, maxlength: 40 }],
    onSubmit: ({ name }) => {
      const n = name.trim();
      if (!n) throw new Error('Type a name.');
      const existing = store.state.travelers.find((t) => t.name.trim().toLowerCase() === n.toLowerCase());
      if (existing && !existing.archived) throw new Error(`${existing.name} is already here.`);
      if (existing) { store.upsert('travelers', { id: existing.id, archived: false }); return; }
      const used = new Set(store.state.travelers.map((t) => t.color));
      store.upsert('travelers', { name: n, color: store.PALETTE.find((x) => !used.has(x)) || store.PALETTE[0], sort_order: store.state.travelers.length, archived: false });
    },
  });
}

async function removePerson(t, bill) {
  if (t.id === bill.paid_by) {
    toast(`${t.name} paid the bill. Choose someone else as the payer first.`, 'error');
    return;
  }
  const s = store.state;
  const mine = s.bill_items.filter((i) => (i.shared_by || []).includes(t.id));
  const paid = s.payments.some((p) => p.from_id === t.id || p.to_id === t.id);
  if (paid) {
    toast(`${t.name} has a payment recorded. Remove the payment first.`, 'error');
    return;
  }
  const msg = mine.length
    ? `Remove ${t.name}? They are taken off the ${mine.length} item${mine.length === 1 ? '' : 's'} they were on.`
    : `Remove ${t.name} from this bill?`;
  if (!(await confirmDialog(msg, { okLabel: 'Remove', title: 'Remove person?' }))) return;
  for (const it of mine) store.upsert('bill_items', { id: it.id, shared_by: it.shared_by.filter((id) => id !== t.id) });
  store.remove('travelers', t.id);
}

// ---------- details ----------

function detailsCard(bill) {
  const save = (patch) => store.upsert('bills', { id: bill.id, ...patch });
  const title = h('input', { type: 'text', id: 'bd-title', value: bill.title, maxlength: 120 });
  title.addEventListener('change', () => {
    const v = title.value.trim();
    if (!v) { title.value = bill.title; return; }
    save({ title: v });
    store.updateTrip({ name: v }); // the name on the home screen and in the top bar
  });
  const date = h('input', { type: 'date', id: 'bd-date', value: bill.bill_date || '' });
  date.addEventListener('change', () => save({ bill_date: date.value || null }));
  const payer = h('select', { id: 'bd-payer', value: bill.paid_by || '' },
    bill.paid_by ? null : h('option', { value: '' }, 'Choose who paid'),
    store.allTravelers().filter((t) => !t.archived || t.id === bill.paid_by).map((t) => h('option', { value: t.id }, t.name)));
  payer.addEventListener('change', () => { if (payer.value) save({ paid_by: payer.value }); });

  return h('section', { class: 'card stack' },
    h('h2', null, 'Bill details'),
    h('div', { class: 'field' }, h('label', { for: 'bd-title' }, 'Name'), title),
    h('div', { class: 'row' },
      h('div', { class: 'field' }, h('label', { for: 'bd-date' }, 'Date'), date),
      h('div', { class: 'field' }, h('label', { for: 'bd-payer' }, 'Paid by'), payer)));
}
