import { defineConfig } from 'cf/config';

// an assets-only worker: `npm run deploy` builds with astro, then uploads dist/
export default defineConfig({
  worker: {
    name: 'portfolio',
    compatibilityDate: '2026-11-26',
    assets: { notFoundHandling: '404-page', htmlHandling: 'drop-trailing-slash' },
    domains: ['portfolio.kael.download'],
  },
});
