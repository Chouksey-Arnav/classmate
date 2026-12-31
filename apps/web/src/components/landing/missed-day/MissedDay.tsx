'use client';
// Starts the landing page's motion once the page is on screen. The 3D code loads on its own, after the text.
import { useEffect } from 'react';

export function MissedDay() {
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    const root = document.querySelector<HTMLElement>('.lp');
    import('./effects').then(({ start }) => {
      if (root && !gone) stop = start(root);
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return null;
}
