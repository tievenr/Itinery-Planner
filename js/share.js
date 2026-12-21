// Share the open trip's link: the system share sheet on touch devices, otherwise copy it.

import { copyText } from './lib/dom.js';
import * as store from './store.js';
import { shareLink } from './router.js';

export function shareTrip() {
  const url = shareLink(store.state.tripId, store.state.code);
  const touch = window.matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) {
    navigator.share({ title: store.state.trip?.name || 'Trip', url }).catch((e) => {
      if (e && e.name !== 'AbortError') copyText(url, 'Link copied'); // closing the sheet is not an error
    });
  } else {
    copyText(url, 'Link copied. Anyone with it can view and edit.');
  }
}
