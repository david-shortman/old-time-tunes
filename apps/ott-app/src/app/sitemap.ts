import type { MetadataRoute } from 'next';
import { pathOf } from '@ot-tunes/library';
import { built, SITE } from './lib/built';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE },
    ...built().pages.map((p) => ({
      url: SITE + pathOf(p.entry),
      lastModified: p.publishedAt,
    })),
  ];
}
