// Currency choices for a new trip, and a guess at the person's home currency.

export const CURRENCIES = [
  ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['INR', 'Indian rupee'],
  ['JPY', 'Japanese yen'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar'],
  ['SGD', 'Singapore dollar'], ['AED', 'UAE dirham'], ['CHF', 'Swiss franc'], ['CNY', 'Chinese yuan'],
  ['THB', 'Thai baht'], ['IDR', 'Indonesian rupiah'], ['MYR', 'Malaysian ringgit'], ['VND', 'Vietnamese dong'],
  ['LKR', 'Sri Lankan rupee'], ['NPR', 'Nepalese rupee'], ['NZD', 'New Zealand dollar'],
  ['ZAR', 'South African rand'], ['HKD', 'Hong Kong dollar'], ['KRW', 'South Korean won'],
  ['TRY', 'Turkish lira'], ['MXN', 'Mexican peso'], ['BRL', 'Brazilian real'],
  ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'], ['DKK', 'Danish krone'],
].map(([value, name]) => ({ value, label: `${value} · ${name}` }));

const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'];

const BY_REGION = {
  US: 'USD', GB: 'GBP', IN: 'INR', JP: 'JPY', AU: 'AUD', CA: 'CAD', SG: 'SGD', AE: 'AED', CH: 'CHF',
  CN: 'CNY', TH: 'THB', ID: 'IDR', MY: 'MYR', VN: 'VND', LK: 'LKR', NP: 'NPR', NZ: 'NZD', ZA: 'ZAR',
  HK: 'HKD', KR: 'KRW', TR: 'TRY', MX: 'MXN', BR: 'BRL', SE: 'SEK', NO: 'NOK', DK: 'DKK',
  ...Object.fromEntries(EURO.map((r) => [r, 'EUR'])),
};

// Where the device is says more about someone's money than the language it is set to
// (plenty of people outside the US use an en-US browser), so the time zone is tried first.
const BY_ZONE = {
  'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'Asia/Tokyo': 'JPY', 'Europe/London': 'GBP',
  'Asia/Singapore': 'SGD', 'Asia/Dubai': 'AED', 'Europe/Zurich': 'CHF', 'Asia/Shanghai': 'CNY',
  'Asia/Bangkok': 'THB', 'Asia/Jakarta': 'IDR', 'Asia/Kuala_Lumpur': 'MYR', 'Asia/Ho_Chi_Minh': 'VND',
  'Asia/Colombo': 'LKR', 'Asia/Kathmandu': 'NPR', 'Pacific/Auckland': 'NZD', 'Africa/Johannesburg': 'ZAR',
  'Asia/Hong_Kong': 'HKD', 'Asia/Seoul': 'KRW', 'Europe/Istanbul': 'TRY', 'America/Mexico_City': 'MXN',
  'America/Sao_Paulo': 'BRL', 'Europe/Stockholm': 'SEK', 'Europe/Oslo': 'NOK', 'Europe/Copenhagen': 'DKK',
  'America/Toronto': 'CAD', 'America/Vancouver': 'CAD',
  'Europe/Berlin': 'EUR', 'Europe/Paris': 'EUR', 'Europe/Madrid': 'EUR', 'Europe/Rome': 'EUR',
  'Europe/Amsterdam': 'EUR', 'Europe/Lisbon': 'EUR', 'Europe/Dublin': 'EUR', 'Europe/Vienna': 'EUR',
  'Europe/Brussels': 'EUR', 'Europe/Helsinki': 'EUR', 'Europe/Athens': 'EUR',
};

// timeZone: an IANA zone such as "Asia/Kolkata"; locale: a tag such as "en-GB". Either may be missing.
export function guessCurrency(timeZone, locale) {
  if (timeZone && BY_ZONE[timeZone]) return BY_ZONE[timeZone];
  if (timeZone && timeZone.startsWith('Australia/')) return 'AUD';
  let region = null;
  try { region = new Intl.Locale(locale).maximize().region; } catch { /* no usable locale */ }
  return BY_REGION[region] || 'USD';
}

// The guess for this device.
export function deviceCurrency() {
  let zone = null;
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* ignore */ }
  return guessCurrency(zone, typeof navigator !== 'undefined' ? navigator.language : undefined);
}
