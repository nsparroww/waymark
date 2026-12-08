import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="wrap nf">
      <div className="nf-sign" aria-hidden>🪧</div>
      <h1>Off the map</h1>
      <p>This page doesn&apos;t exist, or the guide was moved or unpublished.</p>
      <div className="nf-acts">
        <Link className="btn pri" href="/">Home</Link>
        <Link className="btn" href="/games">Browse games</Link>
      </div>
    </div>
  );
}
