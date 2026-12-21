// Share the open trip's link: the system share sheet on touch devices, otherwise copy it.

import { copyText } from './lib/dom.js';
import * as store from './store.js';
import { shareLink } from './router.js';

// True where sharing opens the system share sheet (phones and tablets); elsewhere it copies.
export const hasShareSheet = () => window.matchMedia('(pointer: coarse)').matches && !!navigator.share;

export function shareTrip() {
  const url = shareLink(store.state.tripId, store.state.code);
  if (hasShareSheet()) {
    navigator.share({ title: store.state.trip?.name || 'Trip', url }).catch((e) => {
      if (e && e.name !== 'AbortError') copyText(url, 'Link copied'); // closing the sheet is not an error
    });
  } else {
    copyText(url, 'Link copied. Anyone with it can view and edit.');
  }
}
