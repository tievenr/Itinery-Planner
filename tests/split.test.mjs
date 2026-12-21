// Run with: node tests/split.test.mjs
import assert from 'node:assert/strict';
import { allocate, splitEven, computeBill, balances, settle } from '../js/lib/split.js';
import { billSpending, sumBy, amountFor, overPlan, perPerson } from '../js/lib/spend.js';
import { parse, fmt, toInput } from '../js/lib/money.js';
import { parseLocation } from '../js/lib/mapLinks.js';
import { CURRENCIES, guessCurrency } from '../js/lib/currency.js';
import { settleSummary } from '../js/lib/summary.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; }
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('splitEven 100 / 3 sums to 100', () => {
  const s = splitEven(100, 3);
  assert.deepEqual(s, [34, 33, 33]);
  assert.equal(sum(s), 100);
});
test('splitEven 1 / 3', () => assert.deepEqual(splitEven(1, 3), [1, 0, 0]));
test('allocate proportional sums exactly', () => {
  for (let t = 0; t < 500; t++) {
    const total = Math.floor(Math.random() * 100000);
    const w = Array.from({ length: 1 + Math.floor(Math.random() * 6) }, () => Math.floor(Math.random() * 5000));
    const out = allocate(total, w);
    if (sum(w) > 0) assert.equal(sum(out), total);
    else assert.equal(sum(out), 0);
  }
});
test('allocate zero weight gets zero', () => {
  assert.deepEqual(allocate(100, [0, 50, 50]), [0, 50, 50]);
});
test('allocate handles large values (BigInt)', () => {
  const out = allocate(9_000_000_000_000, [1_000_000_000_001, 2_000_000_000_003]);
  assert.equal(sum(out), 9_000_000_000_000);
});

const A = 'a', B = 'b', C = 'c';
const order = [A, B, C];

test('bill: shared item + individual items + proportional tax/tip', () => {
  const items = [
    { price: 3000, shared_by: [A, B, C] },   // shared starter 30.00 -> 10 each
    { price: 2000, shared_by: [A] },         // A's main
    { price: 1000, shared_by: [B] },         // B's main
  ];
  const bill = { tax: 600, tip: 900, fees: 0 };
  const r = computeBill(bill, items, order);
  assert.equal(r.per[A].subtotal, 1000 + 2000);
  assert.equal(r.per[B].subtotal, 1000 + 1000);
  assert.equal(r.per[C].subtotal, 1000);
  // extras 1500 split 3000:2000:1000 -> 750, 500, 250
  assert.equal(r.per[A].extras, 750);
  assert.equal(r.per[B].extras, 500);
  assert.equal(r.per[C].extras, 250);
  assert.equal(r.owedTotal, r.grandTotal);
  assert.equal(r.complete, true);
});

test('bill: owed total always equals grand total when complete', () => {
  for (let t = 0; t < 300; t++) {
    const items = Array.from({ length: 1 + Math.floor(Math.random() * 6) }, () => ({
      price: Math.floor(Math.random() * 5000),
      shared_by: order.filter(() => Math.random() < 0.5).concat(Math.random() < 0.5 ? [A] : []),
    }));
    const bill = { tax: Math.floor(Math.random() * 900), tip: Math.floor(Math.random() * 900), fees: Math.floor(Math.random() * 300) };
    const r = computeBill(bill, items, order);
    if (r.complete) assert.equal(r.owedTotal, r.grandTotal);
    else assert.equal(r.owedTotal, r.assignedTotal + r.extrasAllocated);
  }
});

test('bill: unassigned items are flagged and excluded', () => {
  const r = computeBill({ tax: 0, tip: 0, fees: 0 }, [{ price: 500, shared_by: [] }, { price: 700, shared_by: [A] }], order);
  assert.equal(r.unassigned.length, 1);
  assert.equal(r.owedTotal, 700);
  assert.equal(r.complete, false);
});

test('bill: extras with nothing assigned are not allocated', () => {
  const r = computeBill({ tax: 100, tip: 0, fees: 0 }, [{ price: 500, shared_by: [] }], order);
  assert.equal(r.owedTotal, 0);
  assert.equal(r.complete, false);
});

test('bill: ids not in traveler order are ignored', () => {
  const r = computeBill({}, [{ price: 900, shared_by: ['ghost', A] }], order);
  assert.equal(r.per[A].total, 900);
});

test('balances + settle: nets to zero, transfers <= n-1', () => {
  const bills = [
    { id: 'b1', paid_by: A, tax: 0, tip: 0, fees: 0 },
    { id: 'b2', paid_by: B, tax: 200, tip: 300, fees: 0 },
  ];
  const itemsByBill = {
    b1: [{ price: 6000, shared_by: [A, B, C] }],
    b2: [{ price: 1000, shared_by: [A] }, { price: 3000, shared_by: [B, C] }],
  };
  const r = balances(bills, itemsByBill, order);
  assert.equal(sum(Object.values(r.net)), 0);
  const tx = settle(r.net);
  assert.ok(tx.length <= order.length - 1);
  // applying transfers zeroes everyone
  const left = { ...r.net };
  for (const t of tx) { left[t.from] += t.amount; left[t.to] -= t.amount; }
  assert.deepEqual(Object.values(left).map((v) => v === 0), [true, true, true]);
});

test('balances: bill without payer is reported and skipped', () => {
  const r = balances([{ id: 'x', paid_by: null }], { x: [{ price: 100, shared_by: [A] }] }, order);
  assert.equal(r.noPayer.length, 1);
  assert.equal(sum(Object.values(r.net)), 0);
});

test('payments: paying the suggested transfers settles everyone', () => {
  const bills = [{ id: 'b1', paid_by: A, tax: 0, tip: 0, fees: 0 }, { id: 'b2', paid_by: B, tax: 100, tip: 0, fees: 0 }];
  const itemsByBill = { b1: [{ price: 6100, shared_by: [A, B, C] }], b2: [{ price: 2500, shared_by: [A, C] }] };
  const before = balances(bills, itemsByBill, order);
  const payments = settle(before.net).map((t) => ({ from_id: t.from, to_id: t.to, amount: t.amount }));
  const after = balances(bills, itemsByBill, order, payments);
  assert.deepEqual(Object.values(after.net), [0, 0, 0]);
  assert.deepEqual(settle(after.net), []);
  for (const id of order) assert.equal(after.net[id], after.paid[id] - after.owed[id]);
  assert.deepEqual(after.owed, before.owed); // payments never change anyone's share
});

test('payments: a partial payment leaves the rest owed', () => {
  const bills = [{ id: 'b1', paid_by: A }];
  const itemsByBill = { b1: [{ price: 3000, shared_by: [A, B, C] }] };
  const r = balances(bills, itemsByBill, order, [{ from_id: B, to_id: A, amount: 400 }]);
  assert.deepEqual(r.net, { a: 1600, b: -600, c: -1000 });
  assert.deepEqual(settle(r.net), [{ from: C, to: A, amount: 1000 }, { from: B, to: A, amount: 600 }]);
});

test('payments: overpaying flips who owes whom', () => {
  const r = balances([{ id: 'b1', paid_by: A }], { b1: [{ price: 2000, shared_by: [A, B] }] }, order, [{ from_id: B, to_id: A, amount: 1500 }]);
  assert.deepEqual(settle(r.net), [{ from: A, to: B, amount: 500 }]);
});

test('payments: unknown people, self-payments and non-positive amounts are ignored', () => {
  const r = balances([], {}, order, [
    { from_id: 'ghost', to_id: A, amount: 500 }, { from_id: A, to_id: A, amount: 500 },
    { from_id: A, to_id: B, amount: 0 }, { from_id: A, to_id: B, amount: -5 }, { from_id: A, to_id: B },
  ]);
  assert.deepEqual(Object.values(r.net), [0, 0, 0]);
});

test('spend: group total and each share come from assigned amounts only', () => {
  const bills = [
    { id: 'b1', category: 'food', bill_date: '2026-05-01', tax: 300, tip: 0, fees: 0 },
    { id: 'b2', category: 'transport', bill_date: '2026-05-02' },
    { id: 'b3', category: 'food', bill_date: '2026-05-02' },
  ];
  const itemsByBill = {
    b1: [{ price: 2000, shared_by: [A, B] }, { price: 1000, shared_by: [C] }, { price: 500, shared_by: [] }],
    b2: [{ price: 900, shared_by: [A, B, C] }],
    b3: [{ price: 700, shared_by: [] }],
  };
  const e = billSpending(bills, itemsByBill, order);
  // b1: 3000 assigned + 300 tax; the unassigned 500 is left out
  assert.equal(e[0].total, 3300);
  assert.equal(e[0].unassigned, 500);
  assert.deepEqual(e[0].share, { a: 1100, b: 1100, c: 1100 });
  assert.equal(e[2].total, 0);
  assert.equal(e[2].unassigned, 700);
  assert.deepEqual(e[2].share, {});
  // every bill: the shares add up to its total
  for (const x of e) assert.equal(sum(Object.values(x.share)), x.total);

  assert.deepEqual(sumBy(e, (x) => x.bill.category), { food: 3300, transport: 900 });
  assert.deepEqual(sumBy(e, (x) => x.bill.category, A), { food: 1100, transport: 300 });
  assert.deepEqual(sumBy(e, (x) => x.bill.bill_date, C), { '2026-05-01': 1100, '2026-05-02': 300 });
  // everyone's personal totals add up to the group total
  const group = sum(e.map((x) => amountFor(x)));
  assert.equal(sum(order.map((id) => sum(e.map((x) => amountFor(x, id))))), group);
});

test('spend: someone with no share on a bill gets nothing from it', () => {
  const e = billSpending([{ id: 'b1' }], { b1: [{ price: 1000, shared_by: [A] }] }, order);
  assert.equal(amountFor(e[0], B), 0);
  assert.deepEqual(sumBy(e, () => 'all', B), {});
});

test('spend: overPlan lists overspent categories, biggest overshoot first', () => {
  const r = overPlan({ food: 3000, transport: 1000, stay: 5000 }, { food: 4500, transport: 900, shopping: 2500, stay: 5000 });
  assert.deepEqual(r, [
    { cat: 'shopping', planned: 0, spent: 2500, over: 2500 },
    { cat: 'food', planned: 3000, spent: 4500, over: 1500 },
  ]);
  assert.deepEqual(overPlan({ food: 100 }, {}), []);
});

test('spend: perPerson', () => {
  assert.equal(perPerson(1000, 4), 250);
  assert.equal(perPerson(1000, 3), 333);
  assert.equal(perPerson(500, 0), 500);
});

test('money.parse', () => {
  assert.equal(parse('12.5', 'USD'), 1250);
  assert.equal(parse('1,234.50', 'USD'), 123450);
  assert.equal(parse('12,50', 'EUR'), 1250);
  assert.equal(parse('1.234,50', 'EUR'), 123450);
  assert.equal(parse('1,234', 'USD'), 123400);
  assert.equal(parse('1.005', 'USD'), 100500); // 3 digits after a single separator = thousands
  assert.equal(parse('1.0049', 'USD'), 100);   // extra decimals are rounded
  assert.equal(parse('1.0050', 'USD'), 101);
  assert.equal(parse('0.125', 'USD'), 13);     // leading zero: a decimal, not thousands
  assert.equal(parse('.5', 'USD'), 50);
  assert.equal(parse('abc', 'USD'), 0);
  assert.equal(parse('', 'USD'), 0);
  assert.equal(parse('1500', 'JPY'), 1500);
  assert.equal(parse('$ 7', 'USD'), 700);
  assert.equal(toInput(1250, 'USD'), '12.50');
  assert.equal(toInput(0, 'USD'), '');
});

test('money.fmt', () => {
  assert.match(fmt(1250, 'USD'), /12\.50/);
  assert.match(fmt(1500, 'JPY'), /1,?500/);
});

test('mapLinks.parseLocation', () => {
  assert.deepEqual(parseLocation('38.7139, -9.1394'), { lat: 38.7139, lng: -9.1394 });
  assert.deepEqual(parseLocation('https://www.google.com/maps/place/Belem/@38.6916,-9.2160,17z/data=!3m1'), { lat: 38.6916, lng: -9.216 });
  assert.deepEqual(parseLocation('https://www.google.com/maps/place/X/@38.0,-9.0,17z/data=!3d38.6979!4d-9.2062'), { lat: 38.6979, lng: -9.2062 });
  assert.deepEqual(parseLocation('https://maps.google.com/?q=48.8584,2.2945'), { lat: 48.8584, lng: 2.2945 });
  assert.deepEqual(parseLocation('https://maps.apple.com/?ll=35.6586,139.7454&q=Tokyo'), { lat: 35.6586, lng: 139.7454 });
  assert.deepEqual(parseLocation('https://www.openstreetmap.org/?mlat=51.5007&mlon=-0.1246#map=17/51.5007/-0.1246'), { lat: 51.5007, lng: -0.1246 });
  assert.deepEqual(parseLocation('https://www.openstreetmap.org/#map=15/40.7484/-73.9857'), { lat: 40.7484, lng: -73.9857 });
  assert.equal(parseLocation('Eiffel Tower'), null);
  assert.equal(parseLocation('999, 999'), null);
  assert.equal(parseLocation(''), null);
});

test('summary: transfers, each share, then the link', () => {
  const text = settleSummary({
    tripName: 'Goa',
    transfers: [{ from: 'Jack', to: 'Vineet', amount: '₹1,700.00' }, { from: 'Sam', to: 'Vineet', amount: '₹300.00' }],
    shares: [{ name: 'Vineet', amount: '₹1,200.00' }, { name: 'Jack', amount: '₹1,700.00' }],
    link: 'https://example.test/#/t/abc/itinerary?k=1',
  });
  assert.equal(text, [
    'Goa: who pays whom',
    'Jack pays Vineet ₹1,700.00',
    'Sam pays Vineet ₹300.00',
    '',
    'Each person’s share of the bills',
    'Vineet: ₹1,200.00',
    'Jack: ₹1,700.00',
    '',
    'Open the trip: https://example.test/#/t/abc/itinerary?k=1',
  ].join('\n'));
});

test('summary: settled, and optional parts left out', () => {
  assert.equal(settleSummary({ tripName: '', transfers: [], shares: [], link: '' }), 'Trip: who pays whom\nEveryone is settled up.');
  const t = settleSummary({ tripName: 'X', transfers: [], shares: [{ name: 'A', amount: '$1.00' }] });
  assert.equal(t, 'X: who pays whom\nEveryone is settled up.\n\nEach person’s share of the bills\nA: $1.00');
});

test('currency: guess from the time zone first, then the locale, else USD', () => {
  assert.equal(guessCurrency('Asia/Kolkata', 'en-US'), 'INR'); // an en-US browser in India
  assert.equal(guessCurrency('Asia/Calcutta', 'en-GB'), 'INR');
  assert.equal(guessCurrency('Australia/Sydney', 'en-US'), 'AUD');
  assert.equal(guessCurrency('Europe/Berlin', 'en-US'), 'EUR');
  assert.equal(guessCurrency('America/New_York', 'en-US'), 'USD');
  assert.equal(guessCurrency('Etc/Unknown', 'de-DE'), 'EUR');
  assert.equal(guessCurrency(undefined, 'ja-JP'), 'JPY');
  assert.equal(guessCurrency(undefined, 'en-GB'), 'GBP');
  assert.equal(guessCurrency(undefined, undefined), 'USD');
  assert.equal(guessCurrency('Etc/Unknown', 'not a locale'), 'USD');
});

test('currency: every guess is one of the choices offered', () => {
  const offered = new Set(CURRENCIES.map((c) => c.value));
  for (const [zone, locale] of [['Asia/Kolkata'], ['Europe/Zurich'], ['Asia/Seoul'], [null, 'pt-BR'], [null, 'sv-SE'], [null, 'fr-FR'], [null, 'xx']]) {
    assert.ok(offered.has(guessCurrency(zone, locale)), `${zone} ${locale}`);
  }
  assert.equal(new Set(CURRENCIES.map((c) => c.value)).size, CURRENCIES.length);
});

console.log(`\n${passed} passed`);
