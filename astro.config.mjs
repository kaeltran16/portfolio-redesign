import { defineConfig } from 'astro/config';

export default defineConfig({
  // og:image and og:url are only rendered when site is set
  site: 'https://kael.life',
  // the toolbar sits over the scroll cue, which is part of what is being judged
  devToolbar: { enabled: false },
});
