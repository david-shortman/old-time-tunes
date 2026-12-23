import { Besley, Libre_Franklin } from 'next/font/google';
import Link from 'next/link';
import './global.css';

const head = Besley({
  subsets: ['latin'],
  weight: '800',
  variable: '--font-head',
});
const text = Libre_Franklin({ subsets: ['latin'], variable: '--font-text' });

export const metadata = {
  title: 'Old Time Tunes',
  description:
    'Record a tune, see every note and fingering, and build a library to learn from.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${head.variable} ${text.variable}`}>
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            Old Time Tunes
          </Link>
          <nav aria-label="main">
            <Link href="/">Library</Link>
            <Link href="/new">Add a file</Link>
            <Link href="/record" className="nav-cta">
              Record
            </Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
