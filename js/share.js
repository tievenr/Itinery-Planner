// Share the open trip's (or bill's) link: the system share sheet on touch devices, otherwise copy it.

import { copyText } from './lib/dom.js';
import * as store from './store.js';
import { shareLink } from './router.js';

// True where sharing opens the system share sheet (phones and tablets); elsewhere it copies.
export const hasShareSheet = () => window.matchMedia('(pointer: coarse)').matches && !!navigator.share;

// Share a block of text: the share sheet on touch devices, otherwise copy it.
export function shareText(text, copiedMsg = 'Copied') {
  if (hasShareSheet()) {
    navigator.share({ text }).catch((e) => {
      if (e && e.name !== 'AbortError') copyText(text, copiedMsg);
    });
  } else {
    copyText(text, copiedMsg);
  }
}

export function shareTrip() {
  const url = shareLink(store.state.tripId, store.state.code, store.state.kind);
  if (hasShareSheet()) {
    navigator.share({ title: store.state.trip?.name || 'Tally', url }).catch((e) => {
      if (e && e.name !== 'AbortError') copyText(url, 'Link copied'); // closing the sheet is not an error
    });
  } else {
    copyText(url, 'Link copied. Anyone with it can view and edit.');
  }
}
