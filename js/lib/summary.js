// The settle-up summary as plain text, for pasting into a group chat. Pure: the caller
// passes names and amounts already formatted.
//
// transfers: [{from, to, amount}]   who pays whom
// shares:    [{name, amount}]       each person's share of the shared bills
// link:      the trip link, or empty to leave it out
// what:      what the link opens: 'trip' or 'bill'
export function settleSummary({ tripName, transfers = [], shares = [], link = '', what = 'trip' }) {
  const lines = [`${tripName || 'Trip'}: who pays whom`];
  if (transfers.length) for (const t of transfers) lines.push(`${t.from} pays ${t.to} ${t.amount}`);
  else lines.push('Everyone is settled up.');
  if (shares.length) {
    lines.push('', what === 'bill' ? 'Each person’s share' : 'Each person’s share of the bills');
    for (const s of shares) lines.push(`${s.name}: ${s.amount}`);
  }
  if (link) lines.push('', `Open the ${what === 'bill' ? 'bill' : 'trip'}: ${link}`);
  return lines.join('\n');
}
