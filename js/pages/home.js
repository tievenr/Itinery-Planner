// Home: the trips and bills on this device, create / open / import. Also the "not configured" and "enter code" screens.

import { h, icon, openForm, toast, pickFile, confirmDialog } from '../lib/dom.js';
import { api } from '../api.js';
import * as store from '../store.js';
import { go, tripPath, entryPath, parseShareLink, BILL } from '../router.js';
import { fmtDay } from '../lib/dates.js';

export function render() {
  const recent = store.getRecent();
  return h('div', { class: 'home stack' },
    h('div', null,
      h('h1', null, 'Trips and bills'),
      h('p', { class: 'muted' }, 'Plan a trip with your group, or just split one bill. Everything is shared with a link.')),
    h('div', { class: 'form-actions', style: { flexWrap: 'wrap' } },
      h('button', { class: 'btn primary', onClick: () => go('#/new') }, icon('plus'), 'New trip'),
      h('button', { class: 'btn primary', onClick: () => go('#/split') }, icon('split'), 'Split a bill'),
      h('button', { class: 'btn', onClick: openTripForm }, icon('link'), 'Open with link'),
      h('button', { class: 'btn', onClick: importTrip }, icon('upload'), 'Import file')),
    section('Trips', recent.filter((t) => t.kind !== BILL), 'No trips on this device yet. Create one, or open a link someone sent you.'),
    section('Bills', recent.filter((t) => t.kind === BILL), 'No bills on this device yet. Split one, or open a link someone sent you.'));
}

function section(title, rows, empty) {
  return h('div', null,
    h('div', { class: 'section-head' }, h('h2', null, title)),
    rows.length ? h('div', { class: 'list' }, rows.map(tripRow)) : h('div', { class: 'empty' }, empty));
}

function tripRow(t) {
  const what = t.kind === BILL ? 'bill' : 'trip';
  return h('div', { class: 'trip-link' },
    h('a', { class: 'meta', href: entryPath(t.id, t.kind), style: { color: 'inherit', textDecoration: 'none' } },
      h('div', null, t.name || `Untitled ${what}`),
      h('div', { class: 'muted small' }, [t.destination, t.opened ? 'opened ' + fmtDay(new Date(t.opened).toISOString().slice(0, 10)) : ''].filter(Boolean).join(' · '))),
    h('button', {
      class: 'btn ghost icon-only sm', title: 'Remove from this device', 'aria-label': 'Remove from this device',
      onClick: async () => {
        if (await confirmDialog(`Remove this ${what} from this device? It is not deleted; you can reopen it with its link.`, { okLabel: 'Remove' })) {
          store.forgetTrip(t.id);
          go('#/');
        }
      },
    }, icon('close')));
}

function openTripForm() {
  openForm({
    title: 'Open a trip or a bill',
    submitLabel: 'Open',
    fields: [{ name: 'link', label: 'Paste the share link', type: 'text', required: true, placeholder: 'https://…?k=…' }],
    onSubmit: ({ link }) => {
      const p = parseShareLink(link);
      if (!p) throw new Error('That doesn’t look like a share link.');
      store.rememberTrip({ id: p.tripId, code: p.code, kind: p.kind });
      go(entryPath(p.tripId, p.kind));
    },
  });
}

async function importTrip() {
  const file = await pickFile('application/json,.json');
  if (!file) return;
  try {
    const snapshot = JSON.parse(await file.text());
    const res = await api.importTrip(snapshot);
    store.rememberTrip({ id: res.trip_id, code: res.code, name: snapshot.trip?.name, destination: snapshot.trip?.destination });
    store.open(res.trip_id, res.code);
    toast('Imported as a new trip');
    go(tripPath(res.trip_id, 'setup'));
  } catch (e) {
    toast(e instanceof SyntaxError ? 'That file isn’t valid JSON.' : e.message, 'error');
  }
}

export function renderCodePrompt(tripId, message, kind = 'trip') {
  const what = kind === BILL ? 'bill' : 'trip';
  const input = h('input', { type: 'text', id: 'code', autocomplete: 'off', required: true, placeholder: 'Edit code' });
  const err = h('div', { class: 'err', hidden: !message }, message || '');
  return h('div', { class: 'home stack' },
    h('h1', null, `Enter the ${what} code`),
    h('p', { class: 'muted' }, `This ${what} needs its edit code. It’s the part after “?k=” in the share link.`),
    h('form', {
      class: 'form',
      onSubmit: (e) => {
        e.preventDefault();
        const code = input.value.trim();
        if (!code) return;
        store.rememberTrip({ id: tripId, code, kind });
        store.close();
        store.open(tripId, code, kind); // hold the code in memory too, in case browser storage is blocked
        go(entryPath(tripId, kind));
      },
    },
    h('div', { class: 'field' }, h('label', { for: 'code' }, 'Code'), input),
    err,
    h('div', { class: 'form-actions' },
      h('button', { class: 'btn primary', type: 'submit' }, `Open ${what}`),
      h('a', { class: 'btn', href: '#/' }, 'Home'))));
}

export function renderNotConfigured(reason) {
  const msg = {
    missing: 'config.js was not found. Copy config.example.js to config.js and add your Supabase URL and anon key.',
    placeholder: 'config.js still has placeholder values. Add your Supabase project URL and anon key.',
    library: 'The Supabase library could not be loaded. Check your connection and reload.',
  }[reason] || 'The app could not start.';
  return h('div', { class: 'home stack' },
    h('h1', null, 'Setup needed'),
    h('div', { class: 'banner' }, msg),
    h('p', { class: 'muted' }, 'See README.md for the five-minute setup: create a Supabase project, run supabase/schema.sql and supabase/functions.sql, then fill in config.js.'));
}
