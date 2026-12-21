// "Which one are you?" Ties this browser to one traveler on the open trip.
// It is a convenience, not a login: anyone with the link can pick any name.

import { h, openSheet } from './lib/dom.js';
import * as store from './store.js';

export function openWho() {
  const current = store.me();
  const people = store.activeTravelers();
  let sheet;

  const choose = (t) => {
    store.setMe(t.id);
    store.setName(t.name);
    sheet.close();
  };

  const nameInput = h('input', {
    type: 'text', id: 'who-name', maxlength: 40, autocomplete: 'off', placeholder: 'Your name',
    value: current ? '' : store.savedName(),
  });

  const addMe = (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    const existing = people.find((t) => t.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) { choose(existing); return; }
    const used = new Set(store.state.travelers.map((t) => t.color));
    const color = store.PALETTE.find((c) => !used.has(c)) || store.PALETTE[0];
    choose(store.upsert('travelers', { name, color, sort_order: store.state.travelers.length, archived: false }));
  };

  const body = h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Pick yourself so bills and edits show as you. This is remembered on this device only.'),
    people.length
      ? h('div', { class: 'list' }, people.map((t) => h('button', {
        type: 'button', class: 'who-row', 'aria-pressed': current?.id === t.id ? 'true' : 'false',
        onClick: () => choose(t),
      }, h('span', { class: 'dot-sw', style: { '--swatch': t.color || '#7b8190' } }), t.name)))
      : null,
    h('form', { class: 'form', onSubmit: addMe },
      h('div', { class: 'field' },
        h('label', { for: 'who-name' }, people.length ? 'Not on the list? Add yourself' : 'Your name'),
        nameInput),
      h('div', { class: 'form-actions' },
        h('button', { type: 'submit', class: people.length ? 'btn' : 'btn primary' }, 'Add me'),
        h('span', { class: 'spacer' }),
        h('button', {
          type: 'button', class: 'btn ghost',
          onClick: () => { store.setMe(store.GUEST); sheet.close(); },
        }, 'Just looking'))));

  sheet = openSheet({ title: 'Which one are you?', body });
  return sheet;
}
