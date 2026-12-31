'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AccountLink, useAccount } from './lib/account';
import { useLibrary, waiting } from './lib/use-library';

const PLACES = [
  { href: '/record', label: 'Record', at: ['/record'], tab: 'tab-record' },
  { href: '/name', label: 'To name', at: ['/name'], tab: 'tab-name' },
  { href: '/mine', label: 'Yours', at: ['/mine', '/tune'], tab: 'tab-tunes' },
  { href: '/chords', label: 'Chords', at: ['/chords'], tab: 'tab-tunes' },
  { href: '/', label: 'All tunes', at: ['/'], tab: 'tab-tunes' },
];

/** Phones: a bar at the bottom, in thumb reach. Wider: the same places along the top. */
export function SiteNav() {
  const path = usePathname();
  const { recordings } = useLibrary();
  const { editor } = useAccount();
  const count = waiting(recordings ?? []).length;
  const toName = count ? `To name: ${count}` : 'To name';
  return (
    <>
      <header className="site-header">
        <Link href="/" className="brand">
          Old Time Tunes
        </Link>
        <nav aria-label="main" className="top-nav">
          <Link href="/">All tunes</Link>
          <Link href="/mine">Yours</Link>
          <Link href="/name">{toName}</Link>
          <Link href="/new">Add a file</Link>
          <Link href="/chords">Chords</Link>
          {editor && <Link href="/desk">Desk</Link>}
          <Link href="/record" className="nav-cta">
            Record
          </Link>
        </nav>
        <AccountLink />
      </header>
      <nav aria-label="main" className="tab-bar">
        {PLACES.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className={p.tab}
            aria-current={
              p.at.includes(path) ||
              (p.href === '/' && /^\/(tunes|people|places)\//.test(path))
                ? 'page'
                : undefined
            }
          >
            {p.href === '/name' ? toName : p.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
