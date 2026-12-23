import { Besley, Libre_Franklin } from 'next/font/google';
import { AccountProvider } from './lib/account';
import { SiteNav } from './site-nav';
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
        <AccountProvider>
          <SiteNav />
          {children}
        </AccountProvider>
      </body>
    </html>
  );
}
