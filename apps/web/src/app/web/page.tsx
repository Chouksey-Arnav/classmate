// /web: tasks, a Pomodoro timer and the Classmate account, in the browser. Everything is in StudyApp (client).
import { AppEntry } from '@/components/app/AppEntry';

export const metadata = { title: 'Classmate · Tasks and focus timer', robots: { index: false } };

export default function Page() {
  return <AppEntry />;
}
