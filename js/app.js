// App entry: boot, routing, shell (top bar + navigation), and re-rendering on store changes.

import { h, mount, icon } from './lib/dom.js';
import * as store from './store.js';
import { initApi } from './api.js';
import { currentTheme, toggleTheme } from './theme.js';
import { parseHash, tripPath, entryPath, PAGE_KEYS, BILL } from './router.js';
import { openWho } from './who.js';
import { shareTrip } from './share.js';
import * as home from './pages/home.js';
import * as newTrip from './pages/newtrip.js';
import * as newSplit from './pages/newsplit.js';
import * as billPage from './pages/bill.js';
import * as setup from './pages/setup.js';
import * as itinerary from './pages/itinerary.js';
import * as budget from './pages/budget.js';
import * as bookings from './pages/bookings.js';
import * as splitter from './pages/splitter.js';

const appEl = document.getElementById('app');

const PAGES = {
  itinerary: { label: 'Itinerary', icon: 'list', mod: itinerary },
  budget: { label: 'Finances', icon: 'wallet', mod: budget },
  bookings: { label: 'Reservations', icon: 'ticket', mod: bookings },
  splitter: { label: 'Bills', icon: 'split', mod: splitter },
  setup: { label: 'Settings', icon: 'sliders', mod: setup },
};

let apiStatus = null;
let current = null;      // { kind: 'home' | 'new' | 'split' | 'trip' | 'code', tripId, page, bill, message }; bill: a standalone bill
let mountedPage = null;  // page module currently rendered
const whoAsked = new Set(); // trips that already showed "which one are you?" this session
let drawQueued = false;
let deferred = false;

// ---------- shell ----------

function whoButton() {
  const m = store.me();
  const label = m ? m.name : store.meChoice() === store.GUEST ? 'Just looking' : 'Who are you?';
  return h('button', { class: 'btn ghost sm', title: 'Who you are here', onClick: openWho },
    m ? h('span', { class: 'dot-sw', style: { '--swatch': m.color || '#7b8190' } }) : icon('user'),
    label);
}

function shareButton() {
  return h('button', { class: 'btn ghost sm share-btn', title: 'Share the link', 'aria-label': 'Share the link', onClick: shareTrip },
    icon('link'), h('span', { class: 'share-text' }, 'Share'));
}

function topbar(tripName) {
  const dark = currentTheme() === 'dark';
  return h('header', { class: 'topbar' },
    h('a', { class: 'brand', href: '#/' }, 'Tally'),
    tripName ? h('span', { class: 'trip-name' }, tripName) : null,
    h('span', { class: 'spacer' }),
    store.state.offline ? h('span', { class: 'chip warn', title: 'Showing the last data we loaded' }, 'Offline') : null,
    store.state.pending > 0 ? h('span', { class: 'muted small' }, 'Saving…') : null,
    tripName && store.state.status === 'ready' ? shareButton() : null,
    tripName && store.state.status === 'ready' ? whoButton() : null,
    h('button', {
      class: 'btn ghost icon-only', title: dark ? 'Switch to light mode' : 'Switch to dark mode',
      'aria-label': 'Toggle dark mode', onClick: () => { toggleTheme(); draw(); },
    }, icon(dark ? 'sun' : 'moon')));
}

function nav(tripId, active) {
  return h('nav', { class: 'nav', 'aria-label': 'Trip sections' },
    PAGE_KEYS.map((k) => h('a', {
      href: tripPath(tripId, k),
      'aria-current': k === active ? 'page' : null,
    }, icon(PAGES[k].icon), PAGES[k].label)));
}

function frame(content, tripName) {
  mount(appEl, h('div', { class: 'app' }, topbar(tripName), content));
}

// ---------- drawing ----------

function unmountPage() {
  if (mountedPage && mountedPage.unmount) mountedPage.unmount();
  mountedPage = null;
}

function draw() {
  if (apiStatus && !apiStatus.ok) {
    unmountPage();
    frame(home.renderNotConfigured(apiStatus.reason));
    return;
  }
  if (!current) return;

  if (current.kind === 'home') {
    unmountPage();
    frame(home.render());
    return;
  }
  if (current.kind === 'new') {
    unmountPage();
    frame(newTrip.render());
    return;
  }
  if (current.kind === 'split') {
    unmountPage();
    frame(newSplit.render());
    return;
  }
  if (current.kind === 'code') {
    unmountPage();
    frame(home.renderCodePrompt(current.tripId, current.message, current.bill ? BILL : 'trip'));
    return;
  }

  // trip
  const s = store.state;
  if (s.status === 'loading' || s.status === 'idle') {
    unmountPage();
    frame(h('div', { class: 'loading' }, 'Loading…'));
    return;
  }
  if (s.status === 'error') {
    unmountPage();
    if (s.error && s.error.invalidCode) {
      current = { kind: 'code', tripId: current.tripId, bill: current.bill, message: 'That code did not work. Check the share link or enter the code again.' };
      draw();
      return;
    }
    frame(h('div', { class: 'home stack' },
      h('h1', null, current.bill ? 'Couldn’t load this bill' : 'Couldn’t load this trip'),
      h('p', { class: 'muted' }, s.error?.message || 'Unknown error'),
      h('div', { class: 'form-actions' },
        h('button', { class: 'btn primary', onClick: () => { store.close(); route(); } }, 'Try again'),
        h('a', { class: 'btn', href: '#/' }, 'Home'))), current.bill ? 'Bill' : 'Trip');
    return;
  }

  // a standalone bill is one screen, with no trip sections around it
  const page = current.bill ? { mod: billPage } : PAGES[current.page];
  const root = h('main', { class: current.bill ? 'page solo' : 'page', id: 'page' });
  if (mountedPage && mountedPage !== page.mod && mountedPage.unmount) mountedPage.unmount();
  mountedPage = page.mod;
  frame(current.bill ? root : h('div', { class: 'shell' }, nav(current.tripId, current.page), root), s.trip?.name || (current.bill ? 'Bill' : 'Trip'));
  try {
    page.mod.render(root);
  } catch (e) {
    console.error(e);
    mount(root, h('div', { class: 'banner danger' }, 'Something went wrong showing this page: ' + e.message));
  }

  if (store.needsWho() && !whoAsked.has(current.tripId)) {
    whoAsked.add(current.tripId);
    openWho();
  }
}

// Redraw on store changes, but never while someone is typing in a page field.
let pointerDown = false;

function scheduleDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    const a = document.activeElement;
    const typing = a && a.closest && a.closest('#page') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox';
    // Don't replace the DOM mid-click (a blur-triggered save can land between mousedown and click),
    // and don't wipe a form with unsaved edits.
    const dirty = document.querySelector('#page form[data-dirty]');
    if (typing || pointerDown || dirty) { deferred = true; return; }
    draw();
  });
}

function flushDeferred(delay) {
  if (!deferred) return;
  setTimeout(() => { if (pointerDown) return; deferred = false; scheduleDraw(); }, delay);
}

document.addEventListener('focusout', () => flushDeferred(0));
let pointerTimer = null;
const releasePointer = (delay) => {
  pointerDown = false;
  clearTimeout(pointerTimer);
  flushDeferred(delay);
};
document.addEventListener('pointerdown', () => {
  pointerDown = true;
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(() => releasePointer(0), 5000); // safety: a pointerup can get lost
}, true);
['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, () => releasePointer(60), true));
window.addEventListener('blur', () => releasePointer(0));

// ---------- routing ----------

async function route() {
  if (!apiStatus) return;
  if (!apiStatus.ok) { draw(); return; }
  const { parts, params } = parseHash();

  if (parts[0] === 'new') {
    // the new-trip steps; route() only runs on navigation, so a trip created there stays open
    store.close();
    current = { kind: 'new' };
    draw();
    window.scrollTo(0, 0);
    return;
  }
  newTrip.reset(); // leaving the steps forgets what was typed

  if (parts[0] === 'split') {
    store.close();
    current = { kind: 'split' };
    draw();
    window.scrollTo(0, 0);
    return;
  }
  newSplit.reset();

  const bill = parts[0] === 'b';
  if ((parts[0] !== 't' && !bill) || !parts[1]) {
    store.close();
    current = { kind: 'home' };
    draw();
    return;
  }

  const tripId = parts[1];
  const kind = bill ? BILL : 'trip';
  const page = bill ? 'bill' : PAGES[parts[2]] ? parts[2] : 'itinerary';
  const urlCode = params.get('k');
  if (urlCode) {
    store.rememberTrip({ id: tripId, code: urlCode, kind });
    history.replaceState(null, '', bill ? entryPath(tripId, BILL) : tripPath(tripId, page)); // keep the code out of the address bar and history
  }
  // saved code first; fall back to the one already loaded (covers browsers with blocked storage)
  const code = urlCode || store.savedCode(tripId) || (store.state.tripId === tripId ? store.state.code : null);
  if (!code) {
    store.close();
    current = { kind: 'code', tripId, bill };
    draw();
    return;
  }

  current = { kind: 'trip', tripId, page, bill };
  if (store.state.tripId !== tripId || store.state.code !== code) {
    store.open(tripId, code, kind); // notifies on completion
  } else {
    store.state.kind = kind;
  }
  draw();
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
store.subscribe(scheduleDraw);

// ---------- boot ----------

(async function boot() {
  mount(appEl, h('div', { class: 'loading' }, 'Loading…'));
  apiStatus = await initApi();
  route();
})();
