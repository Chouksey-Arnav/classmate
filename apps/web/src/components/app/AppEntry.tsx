'use client';
// Loads the study app in the browser only: tasks and the timer come from this browser's storage, which the server
// can't see (and must not guess at, or the first paint would flash the wrong tasks).
import dynamic from 'next/dynamic';

const StudyApp = dynamic(() => import('./StudyApp'), { ssr: false, loading: () => <main className="st"><p className="st-muted">Loading…</p></main> });

export function AppEntry() {
  return <StudyApp />;
}
