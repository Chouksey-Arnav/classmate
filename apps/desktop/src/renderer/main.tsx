// One bundle for every Classmate window; the URL hash picks the surface (see src/main/windows.ts).
import { createRoot } from 'react-dom/client';
import './index.css';
import { AppShell } from './surfaces/AppShell.tsx';
import { Pin } from './surfaces/Pin.tsx';
import { Presence } from './surfaces/Presence.tsx';
import { QuizPanel } from './surfaces/QuizPanel.tsx';
import { Sketch } from './surfaces/Sketch.tsx';
import { TasksPanel } from './surfaces/TasksPanel.tsx';
import { CopyChip } from './surfaces/CopyChip.tsx';
import { TimerChip } from './surfaces/TimerChip.tsx';

const hash = decodeURIComponent(location.hash.slice(1));
const surface = hash.startsWith('pin=') ? <Pin json={hash.slice(4)} /> : hash.startsWith('quiz=') ? <QuizPanel quizId={hash.slice(5)} /> : hash === 'presence' ? <Presence /> : hash === 'tasks' ? <TasksPanel /> : hash === 'sketch' ? <Sketch /> : hash === 'timer' ? <TimerChip /> : hash === 'copy' ? <CopyChip /> : <AppShell />;
createRoot(document.getElementById('root')!).render(surface);
