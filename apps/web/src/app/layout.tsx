import type { Metadata } from 'next';
import { JetBrains_Mono, Newsreader, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { DownloadNudge } from '@/components/nudge/DownloadNudge';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', weight: ['400', '500'] });
// Display serif for headlines (kolly.ai's system); body and UI stay Plus Jakarta Sans, as in the app.
const serif = Newsreader({ subsets: ['latin'], variable: '--font-serif', style: ['normal', 'italic'], axes: ['opsz'] });

export const metadata: Metadata = {
  // SITE_URL if set; otherwise the free subdomain Vercel or Netlify assigns, so share previews work before a custom domain.
  metadataBase: new URL(
    process.env.SITE_URL ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
      process.env.URL ||
      'http://localhost:3000',
  ),
  title: 'Classmate: learn what your class did, even when you missed it',
  description: 'AI can explain any lesson. But it wasn’t in your class. Classmate is a free study app for Mac and Windows: show it a friend’s notes, and it teaches you the part you missed.',
  openGraph: { title: 'Classmate', description: 'AI can explain any lesson. But it wasn’t in your class. Show Classmate a friend’s notes, and it teaches you the part you missed.', images: ['/mark.png'] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <head>
        {/* Lets scroll reveals hide content only when JS can show it again. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        {children}
        <DownloadNudge />
      </body>
    </html>
  );
}
