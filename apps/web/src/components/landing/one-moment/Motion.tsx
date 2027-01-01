'use client';
// Starts the landing page's live picture once the page is on screen. The code loads on its own, after the text.
import { useEffect } from 'react';

export function Motion() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    const root = document.querySelector<HTMLElement>('.lp');
    import('./motion').then(({ start }) => {
      if (root && !gone) stop = start(root);
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return null;
}
