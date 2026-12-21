// Finances (the budget page): planned vs spent by category and by day, for the whole group or just you.
//   Planned = budget lines + itinerary activity costs + booking costs
//             (on the "Me" view: that plan divided equally between the travelers)
//   Spent   = the bills in the splitter, counting only amounts assigned to someone, plus
//             personal expenses (on the "Me" view: your share of each bill plus your own
//             personal expenses; other people's individual personal expenses are never listed)

import { h, icon, iconButton, openForm } from '../lib/dom.js';
import * as store from '../store.js';
import { fmt } from '../lib/money.js';
import { fmtDay, todayISO } from '../lib/dates.js';
import { CATEGORIES, catLabel, safeCat, bookingType } from '../lib/cats.js';
import { billSpending, sumBy, amountFor, overPlan, perPerson } from '../lib/spend.js';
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
      h('h1', null, 'Finances'),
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
        ? `The plan is the group’s plan divided equally between ${people} traveler${people === 1 ? '' : 's'}. Spent is your share of each bill on the Bills page, plus your personal expenses.`
        : 'Planned adds up budget lines, itinerary costs and reservation costs. Spent comes from the bills on the Bills page, plus everyone’s personal expenses.'),
      open.length
        ? h('div', { class: 'banner' },
          `${fmt(openAmount, cur)} on ${open.length} bill${open.length === 1 ? '' : 's'} isn’t assigned to anyone yet, so it isn’t counted as spent. Finish ${open.length === 1 ? 'it' : 'them'} on the `,
          h('a', { href: tripPath(s.tripId, 'splitter') }, 'Bills page'), '.')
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

      mine ? personalSection(entries.filter((e) => e.bill.personal && e.bill.paid_by === me.id), cur) : null,

      h('div', null,
        h('div', { class: 'section-head' }, h('h2', null, 'Budget lines')),
        s.budget_items.length
          ? h('div', { class: 'list' }, [...s.budget_items].sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label)).map((b) => lineRow(b, days, cur)))
          : h('div', { class: 'empty' }, 'No budget lines yet. Add a line for anything you expect to spend that isn’t in the itinerary or reservations, such as food per day.')),

      totalSpent ? recapSection({ entries, who, mine, cur, days, dayOfDate, spentCat, totalSpent,
        plannedCat: Object.fromEntries(CATEGORIES.map((c) => [c.value, planned(rows[c.value])])) }) : null));
}

// ---------- recap: where the money went ----------

function recapSection({ entries, who, mine, cur, days, dayOfDate, spentCat, plannedCat, totalSpent }) {
  // average per day: over the trip's days, or over the dates that have spending if the trip has no days
  const byDate = sumBy(entries, (e) => e.bill.bill_date || '', who);
  delete byDate[''];
  const dates = Object.keys(byDate);
  const dayCount = days.length || dates.length || 1;
  const topDate = dates.sort((a, b) => byDate[b] - byDate[a] || a.localeCompare(b))[0];
  const dayIndex = topDate ? days.findIndex((d) => d.id === dayOfDate[topDate]) : -1;
  const over = overPlan(plannedCat, spentCat);

  // biggest single expenses: shared bills, plus your own personal ones on the Me view
  const biggest = entries
    .filter((e) => amountFor(e, who) > 0 && (!e.bill.personal || (mine && e.bill.paid_by === who)))
    .sort((a, b) => amountFor(b, who) - amountFor(a, who) || a.bill.title.localeCompare(b.bill.title))
    .slice(0, 3);

  const ranked = CATEGORIES.map((c) => ({ c, v: spentCat[c.value] || 0 })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  const max = ranked[0].v;

  return h('div', null,
    h('div', { class: 'section-head' }, h('h2', null, 'Recap')),
    h('div', { class: 'stack' },
      h('div', { class: 'stats' },
        stat(`Average per day (${dayCount} day${dayCount === 1 ? '' : 's'})`, fmt(Math.round(totalSpent / dayCount), cur)),
        topDate ? stat(
          `Most expensive day: ${dayIndex >= 0 ? `Day ${dayIndex + 1}, ` : ''}${fmtDay(topDate, { day: 'numeric', month: 'short' })}`,
          fmt(byDate[topDate], cur)) : null),

      h('section', { class: 'card stack-sm' },
        h('h3', null, mine ? 'Where you went over' : 'Where the group went over'),
        over.length
          ? h('ul', { class: 'over-list' }, over.map((r) => h('li', null,
            h('strong', null, catLabel(r.cat)), ': ',
            r.planned
              ? `${fmt(r.over, cur)} over (spent ${fmt(r.spent, cur)} of ${fmt(r.planned, cur)} planned)`
              : `${fmt(r.spent, cur)} spent, none planned`)))
          : h('p', { class: 'muted' }, 'Nothing is over plan so far.')),

      h('section', { class: 'card stack-sm' },
        h('h3', null, mine ? 'Where your money went' : 'Where the money went'),
        h('div', { class: 'bars', role: 'list' }, ranked.map((r) => {
          const pct = Math.round((r.v / totalSpent) * 100);
          const label = `${r.c.label}: ${fmt(r.v, cur)}, ${pct}% of spending`;
          return h('div', { class: 'bar-row', role: 'listitem', 'aria-label': label, title: label },
            h('span', { class: 'bar-name' }, r.c.label),
            h('span', { class: 'bar-track' },
              h('span', { class: 'bar', style: { width: `${Math.max(1, (r.v / max) * 72)}%` } }),
              h('span', { class: 'bar-val num' }, fmt(r.v, cur))));
        }))),

      biggest.length ? h('section', { class: 'card stack-sm' },
        h('h3', null, mine ? 'Your biggest expenses' : 'Biggest shared bills'),
        h('div', { class: 'list' }, biggest.map((e) => h('div', { class: `transfer cat-${safeCat(e.bill.category)}` },
          h('span', { class: 'chip' }, h('span', { class: 'dot' }), catLabel(e.bill.category)),
          h('span', null, e.bill.title),
          e.bill.bill_date ? h('span', { class: 'muted small' }, fmtDay(e.bill.bill_date, { day: 'numeric', month: 'short' })) : null,
          h('span', { class: 'spacer' }),
          mine && !e.bill.personal ? h('span', { class: 'muted small' }, 'your share') : null,
          h('span', { class: 'num', style: { fontWeight: 600 } }, fmt(amountFor(e, who), cur)))))) : null));
}

// ---------- personal expenses (your own only) ----------

function personalSection(mineOnly, cur) {
  const list = [...mineOnly].sort((a, b) => String(b.bill.bill_date || '').localeCompare(String(a.bill.bill_date || '')) || a.bill.title.localeCompare(b.bill.title));
  return h('div', null,
    h('div', { class: 'section-head' }, h('h2', null, 'Your personal expenses')),
    list.length
      ? h('div', { class: 'list' }, list.map((e) => h('div', { class: `transfer personal-row cat-${safeCat(e.bill.category)}` },
        h('span', { class: 'chip' }, h('span', { class: 'dot' }), catLabel(e.bill.category)),
        h('span', null, e.bill.title),
        e.bill.bill_date ? h('span', { class: 'muted small' }, fmtDay(e.bill.bill_date, { day: 'numeric', month: 'short' })) : null,
        h('span', { class: 'spacer' }),
        h('span', { class: 'num', style: { fontWeight: 600 } }, fmt(e.total, cur)),
        iconButton('edit', `Edit ${e.bill.title}`, () => personalForm(e)))))
      : h('div', { class: 'empty' }, 'Bought something just for yourself? Add it on the Bills page with Quick split, then “Just me”. Only you see the item; the amount counts in the group total.'));
}

function personalForm(entry) {
  const cur = store.cur();
  const { bill } = entry;
  openForm({
    title: 'Edit personal expense',
    fields: [
      { name: 'title', label: 'What was it?', type: 'text', value: bill.title, required: true, maxlength: 200 },
      { name: 'amount', label: `Amount (${cur})`, type: 'money', value: entry.total, currency: cur, half: true },
      { name: 'category', label: 'Category', type: 'select', value: safeCat(bill.category), options: CATEGORIES, half: true },
      { name: 'bill_date', label: 'Date', type: 'date', value: bill.bill_date || todayISO() },
    ],
    onSubmit: (v) => {
      if (!(v.amount > 0)) throw new Error('Enter the amount.');
      store.upsert('bills', { id: bill.id, title: v.title, category: v.category || 'other', bill_date: v.bill_date });
      // a personal expense is one bill with one item, all of it the payer's
      const item = store.state.bill_items.find((i) => i.bill_id === bill.id);
      if (item) store.upsert('bill_items', { id: item.id, name: v.title, price: v.amount, shared_by: [bill.paid_by] });
      else store.upsert('bill_items', { bill_id: bill.id, name: v.title, price: v.amount, shared_by: [bill.paid_by] });
    },
    onDelete: () => store.remove('bills', bill.id),
  });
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
