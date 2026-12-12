import Link from 'next/link';

const features = [
  {
    num: '01 · Ask',
    title: 'Quick answers, actually quick.',
    body: 'Vocab, a fact, a formula. Simple questions get a short answer in a couple of seconds.',
    say: '“Classmate, define osmosis.”',
  },
  {
    num: '02 · Learn',
    title: 'It sees the page with you.',
    body: 'Stuck on a worksheet? Snap it. Classmate finds where you are and gives you the next step, not the answer sheet.',
    say: '“Take picture.”',
  },
  {
    num: '03 · Memory',
    title: 'It remembers your world.',
    body: 'Teachers, classes, the docs you open every day. See and delete everything it knows, anytime.',
    say: '“Save this link as my TED Talk.”',
  },
  {
    num: '04 · Auto',
    title: 'Hand it off. Come back to a plan.',
    body: 'Describe what’s due. Get a step-by-step plan, study materials, and a briefing on the key ideas.',
    say: '“Bio test on cells next Tuesday.”',
  },
];

export default function Home() {
  return (
    <main>
      <div className="wrap">
        <header className="nav">
          <Link href="/" className="brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mark.png" alt="" />
            Classmate
          </Link>
          <a className="pill ghost" href="#get">
            Get the app
          </a>
        </header>

        <section className="hero">
          <span className="eyebrow">Study companion · iPhone</span>
          <h1>
            Your study companion, <em>ready.</em>
          </h1>
          <p className="lede">Ask quick questions, snap a worksheet when you’re stuck, and let Classmate remember your classes, teachers and docs.</p>
          <div className="cta" id="get">
            <span className="pill dark">Coming soon to the App Store</span>
          </div>
          <div className="stage">
            <video autoPlay muted loop playsInline preload="metadata" poster="/mark.png" aria-label="Classmate intro animation">
              <source src="/video/launch-intro.webm" type="video/webm" />
              <source src="/video/launch-intro.mp4" type="video/mp4" />
            </video>
          </div>
        </section>

        <section className="section">
          <span className="eyebrow">What it does</span>
          <h2>Four things, done really well.</h2>
          <div className="grid">
            {features.map((f) => (
              <article className="card" key={f.num}>
                <span className="num">{f.num}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <span className="say">{f.say}</span>
              </article>
            ))}
          </div>
        </section>

        <section className="section">
          <span className="eyebrow">Built-in guardrails</span>
          <h2>Guided steps, never shortcuts.</h2>
          <p className="sub">Classmate is built to make you better at school, not to get you in trouble with it.</p>
          <div className="promise" style={{ marginTop: 40 }}>
            <ul className="list">
              <li>Coaches you to the answer, step by step</li>
              <li>Drafts plans, outlines, flashcards and study guides</li>
              <li>Memory stays on your phone, and you can delete any of it</li>
            </ul>
            <ul className="list no">
              <li>Never submits work or takes tests for you</li>
              <li>Never stores your passwords or login codes</li>
              <li>Never sells your data</li>
            </ul>
          </div>
        </section>

        <footer className="footer">
          <span>© 2026 Classmate</span>
          <nav>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/support">Support</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
