import type { MetadataRoute } from 'next';
import { SITE } from './lib/built';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/account', '/desk', '/mine', '/name', '/new', '/record'],
    },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
