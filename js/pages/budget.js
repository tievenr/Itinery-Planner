// Budget: planned vs spent by category and by day, for the whole group or just you.
//   Planned = budget lines + itinerary activity costs + booking costs
//             (on the "Me" view: that plan divided equally between the travelers)
//   Spent   = the bills in the splitter, counting only amounts assigned to someone
//             (on the "Me" view: your share of each bill)

import { h, icon, openForm } from '../lib/dom.js';
import * as store from '../store.js';
import { fmt } from '../lib/money.js';
import { fmtDay } from '../lib/dates.js';
import { CATEGORIES, catLabel, safeCat, bookingType } from '../lib/cats.js';
import { billSpending, sumBy, perPerson } from '../lib/spend.js';
import { tripPath } from '../router.js';
import { openWho } from '../who.js';

let view = null; // 'me' | 'group'; chosen on first render

export function unmount() {
  view = null;
}

export function render(root) {
  const cur = store.cur();
  const s = store.state;
  const me = store.me();
  if (!view) view = me ? 'me' : 'group';
  if (view === 'me' && !me) view = 'group';
  const mine = view === 'me';
  const who = mine ? me.id : null;
  const people = Math.max(1, store.activeTravelers().length);
  const share = (v) => (mine ? perPerson(v, people) : v);

  // ----- planned, per category -----
  const rows = Object.fromEntries(CATEGORIES.map((c) => [c.value, { lines: 0, itinerary: 0, bookings: 0 }]));
  for (const b of s.budget_items) rows[safeCat(b.category)].lines += b.planned || 0;
  for (const a of s.activities) rows[safeCat(a.category)].itinerary += a.cost || 0;
  for (const b of s.bookings) rows[bookingType(b.type).cat].bookings += b.cost || 0;
  const planned = (r) => share(r.lines + r.itinerary + r.bookings);
  const totalPlanned = Object.values(rows).reduce((t, r) => t + planned(r), 0);

  // ----- spent, from the bills -----
  const entries = billSpending(s.bills, store.itemsByBill(), store.allTravelers().map((t) => t.id));
  const spentCat = sumBy(entries, (e) => safeCat(e.bill.category), who);
  const totalSpent = Object.values(spentCat).reduce((t, v) => t + v, 0);
  const groupSpent = entries.reduce((t, e) => t + e.total, 0);
  const open = entries.filter((e) => e.unassigned > 0);
  const openAmount = open.reduce((t, e) => t + e.unassigned, 0);
  const left = totalPlanned - totalSpent;

  // ----- by day (a bill belongs to the trip day with the same date) -----
  const days = store.sortedDays();
  const dayOfDate = {};
  for (const d of days) if (d.date && !dayOfDate[d.date]) dayOfDate[d.date] = d.id;
  const spentDay = sumBy(entries, (e) => dayOfDate[e.bill.bill_date] || 'none', who);
  const dayRows = days.map((d, i) => {
    const pl = share(s.activities.filter((a) => a.day_id === d.id).reduce((t, a) => t + (a.cost || 0), 0)
      + s.budget_items.filter((b) => b.day_id === d.id).reduce((t, b) => t + (b.planned || 0), 0));
    return { d, i, pl, ac: spentDay[d.id] || 0 };
  }).filter((r) => r.pl || r.ac);

  const tab = (key, label) => h('button', {
    type: 'button', 'aria-pressed': view === key ? 'true' : 'false',
    onClick: () => {
      if (key === 'me' && !me) { openWho(); return; } // need to know who you are first
      view = key;
      store.notify();
    },
  }, label);

  root.append(
    h('div', { class: 'page-head' },
      h('h1', null, 'Budget'),
      h('button', { class: 'btn primary', onClick: () => lineForm() }, icon('plus'), 'Add budget line')),
    h('div', { class: 'stack' },
      h('div', null, h('div', { class: 'seg', role: 'group', 'aria-label': 'Whose spending' }, tab('me', 'Me'), tab('group', 'Group'))),

      h('div', { class: 'stats' },
        stat(mine ? 'Your share of the plan' : 'Planned', fmt(totalPlanned, cur)),
        stat(mine ? 'You spent' : 'Spent', fmt(totalSpent, cur)),
        stat(left >= 0 ? 'Left' : 'Over', fmt(Math.abs(left), cur), left < 0 ? 'neg' : ''),
        mine
          ? stat('Whole group spent', fmt(groupSpent, cur))
          : stat(`Planned per person (${people})`, fmt(perPerson(totalPlanned, people), cur))),
      h('p', { class: 'muted small' }, mine
        ? `The plan is the group’s plan divided equally between ${people} traveler${people === 1 ? '' : 's'}. Spent is your share of each bill in the Splitter.`
        : 'Planned adds up budget lines, itinerary costs and booking costs. Spent comes from the bills in the Splitter.'),
      open.length
        ? h('div', { class: 'banner' },
          `${fmt(openAmount, cur)} on ${open.length} bill${open.length === 1 ? '' : 's'} isn’t assigned to anyone yet, so it isn’t counted as spent. Finish ${open.length === 1 ? 'it' : 'them'} in the `,
          h('a', { href: tripPath(s.tripId, 'splitter') }, 'Splitter'), '.')
        : null,

      h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'By category')),
        h('div', { class: 'table-wrap' }, h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', null, 'Category'), h('th', { class: 'r' }, 'Planned'), h('th', { class: 'r' }, 'Spent'), h('th', { class: 'r' }, 'Left'))),
          h('tbody', null, CATEGORIES.map((c) => {
            const r = rows[c.value];
            const pl = planned(r);
            const ac = spentCat[c.value] || 0;
            if (!pl && !ac) return null;
            const parts = mine ? [] : [r.lines && `lines ${fmt(r.lines, cur)}`, r.itinerary && `itinerary ${fmt(r.itinerary, cur)}`, r.bookings && `bookings ${fmt(r.bookings, cur)}`].filter(Boolean);
            return h('tr', null,
              h('td', null, h('div', null, c.label), parts.length ? h('div', { class: 'muted small' }, parts.join(' · ')) : null),
              h('td', { class: 'r num' }, fmt(pl, cur)),
              h('td', { class: 'r num' }, fmt(ac, cur)),
              h('td', { class: `r num ${pl - ac < 0 ? 'neg' : ''}` }, fmt(pl - ac, cur)));
          })),
          h('tfoot', null, h('tr', null,
            h('td', null, 'Total'),
            h('td', { class: 'r num' }, fmt(totalPlanned, cur)),
            h('td', { class: 'r num' }, fmt(totalSpent, cur)),
            h('td', { class: `r num ${left < 0 ? 'neg' : ''}` }, fmt(left, cur))))))),

      dayRows.length || spentDay.none ? h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'By day')),
        h('div', { class: 'table-wrap' }, h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', null, 'Day'), h('th', { class: 'r' }, 'Planned'), h('th', { class: 'r' }, 'Spent'))),
          h('tbody', null,
            dayRows.map((r) => h('tr', null,
              h('td', null, `Day ${r.i + 1}`, r.d.date ? h('span', { class: 'muted' }, ` · ${fmtDay(r.d.date, { day: 'numeric', month: 'short' })}`) : null),
              h('td', { class: 'r num' }, fmt(r.pl, cur)),
              h('td', { class: 'r num' }, fmt(r.ac, cur)))),
            spentDay.none ? h('tr', null,
              h('td', null, 'Other dates', h('div', { class: 'muted small' }, 'Bills dated outside the trip’s days')),
              h('td', { class: 'r num' }, fmt(0, cur)),
              h('td', { class: 'r num' }, fmt(spentDay.none, cur))) : null)))) : null,

      h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'Budget lines')),
        s.budget_items.length
          ? h('div', { class: 'list' }, [...s.budget_items].sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label)).map((b) => lineRow(b, days, cur)))
          : h('div', { class: 'empty' }, 'No budget lines yet. Add a line for anything you expect to spend that isn’t in the itinerary or bookings, such as food per day.'))));
}

function stat(k, v, cls = '') {
  return h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: `v num ${cls}` }, v));
}

function lineRow(b, days, cur) {
  const di = b.day_id ? days.findIndex((d) => d.id === b.day_id) : -1;
  return h('div', { class: `transfer cat-${safeCat(b.category)}` },
    h('span', { class: 'chip' }, h('span', { class: 'dot' }), catLabel(b.category)),
    h('span', null, b.label || '(no label)'),
    di >= 0 ? h('span', { class: 'muted small' }, `Day ${di + 1}`) : null,
    h('span', { class: 'spacer' }),
    h('span', { class: 'num', style: { fontWeight: 600 } }, fmt(b.planned || 0, cur)),
    h('button', { class: 'btn ghost sm icon-only', title: 'Edit', 'aria-label': `Edit ${b.label}`, onClick: () => lineForm(b) }, icon('edit')));
}

function lineForm(b) {
  const cur = store.cur();
  const days = store.sortedDays();
  openForm({
    title: b ? 'Edit budget line' : 'Add budget line',
    fields: [
      { name: 'label', label: 'What', type: 'text', value: b?.label || '', required: true, maxlength: 200 },
      { name: 'category', label: 'Category', type: 'select', value: b?.category || 'other', options: CATEGORIES, half: true },
      { name: 'planned', label: `Planned (${cur})`, type: 'money', value: b?.planned || 0, currency: cur, half: true },
      { name: 'day_id', label: 'Day (optional)', type: 'select', value: b?.day_id || '',
        options: [{ value: '', label: 'Not tied to a day' }, ...days.map((d, i) => ({ value: d.id, label: `Day ${i + 1}${d.date ? ' · ' + fmtDay(d.date, { day: 'numeric', month: 'short' }) : ''}` }))] },
    ],
    onSubmit: (v) => {
      const row = { label: v.label, category: v.category, planned: v.planned || 0, day_id: v.day_id };
      store.upsert('budget_items', b ? { id: b.id, ...row } : row);
    },
    onDelete: b ? () => store.remove('budget_items', b.id) : null,
  });
}
