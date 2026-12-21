// Spending derived from bills. Pure functions, integer minor units only.
//
// Only amounts assigned to someone count. An item nobody is assigned to is not anyone's
// spending yet, which keeps these totals in step with the splitter's balances.

import { computeBill } from './split.js';

// bills: [{id, tax, tip, fees, ...}]; itemsByBill: {billId: [items]}; order: traveler ids
// Returns one entry per bill: { bill, total, share: {travelerId: amount}, unassigned }
//   total      what has been assigned to people on this bill (items + their tax, tip and fees)
//   share      each person's part of that total (people with nothing are left out)
//   unassigned the rest of the bill, not counted until its items are assigned
export function billSpending(bills, itemsByBill, order) {
  return bills.map((bill) => {
    const c = computeBill(bill, itemsByBill[bill.id] || [], order);
    const share = {};
    for (const id of order) if (c.per[id].total) share[id] = c.per[id].total;
    return { bill, total: c.owedTotal, share, unassigned: c.grandTotal - c.owedTotal };
  });
}

// What an entry counts for: everything assigned on it, or one person's share of it.
export const amountFor = (entry, personId = null) => (personId ? entry.share[personId] || 0 : entry.total);

// Add entries up into buckets: keyOf(entry) names the bucket. Zero amounts are skipped,
// so a bucket only exists when something was spent in it.
export function sumBy(entries, keyOf, personId = null) {
  const out = {};
  for (const e of entries) {
    const v = amountFor(e, personId);
    if (!v) continue;
    const k = keyOf(e);
    out[k] = (out[k] || 0) + v;
  }
  return out;
}

// One person's equal share of a group amount, to the nearest minor unit.
export const perPerson = (amount, people) => Math.round(amount / Math.max(1, people));
