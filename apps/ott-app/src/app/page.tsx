import type { Metadata } from 'next';
import { FrontPage } from './directory/front-page';
import { built, SITE } from './lib/built';

export const metadata: Metadata = { alternates: { canonical: SITE } };

export default function Home() {
  return <FrontPage index={built().index} />;
}
