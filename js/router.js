// Hash routing:  #/                       home
//                #/new                    create a trip, step by step
//                #/split                  split one bill, step by step
//                #/t/<tripId>/<page>      a trip page (setup | itinerary | budget | bookings | splitter)
//                #/t/<tripId>/<page>?k=<code>   share link (code is stored, then stripped from the URL)
//                #/b/<id>                 a standalone bill; #/b/<id>?k=<code> is its share link
//
// A standalone bill is stored like a trip with one bill in it. The link decides which
// screen opens: "t" shows the trip pages, "b" shows only the bill.

export const PAGE_KEYS = ['itinerary', 'budget', 'bookings', 'splitter', 'setup'];
export const BILL = 'bill'; // the kind of a standalone bill; anything else is a trip

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(qs || '') };
}

export function tripPath(tripId, page) {
  return `#/t/${tripId}/${page}`;
}

// Where a trip or a standalone bill opens.
export function entryPath(id, kind) {
  return kind === BILL ? `#/b/${id}` : tripPath(id, 'itinerary');
}

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function shareLink(tripId, code, kind) {
  const base = location.href.split('#')[0];
  return `${base}${entryPath(tripId, kind)}?k=${encodeURIComponent(code)}`;
}

// Accepts a full share link pasted by a person.
export function parseShareLink(text) {
  const m = String(text).match(/#\/([tb])\/([0-9a-f-]{36})(?:\/[a-z]+)?\?k=([A-Za-z0-9]+)/i);
  return m ? { tripId: m[2], code: m[3], kind: m[1].toLowerCase() === 'b' ? BILL : 'trip' } : null;
}
