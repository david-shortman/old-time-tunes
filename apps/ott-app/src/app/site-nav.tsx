'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AccountLink } from './lib/account';

const PLACES = [
  { href: '/record', label: 'Record', at: ['/record'] },
  { href: '/', label: 'Tunes', at: ['/', '/tune'] },
];

/** Phones: a bar at the bottom, in thumb reach. Wider: the same places along the top. */
export function SiteNav() {
  const path = usePathname();
  return (
    <>
      <header className="site-header">
        <Link href="/" className="brand">
          Old Time Tunes
        </Link>
        <nav aria-label="main" className="top-nav">
          <Link href="/">Tunes</Link>
          <Link href="/new">Add a file</Link>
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
            className={p.href === '/record' ? 'tab-record' : 'tab-tunes'}
            aria-current={p.at.includes(path) ? 'page' : undefined}
          >
            {p.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
