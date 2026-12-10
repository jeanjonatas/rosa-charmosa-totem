import { defineConfig } from 'astro/config';
import solid from '@astrojs/solid-js';
import tailwind from '@tailwindcss/vite';

// Portable domain & base path configuration:
// - Custom subdomain (Cloudflare Pages): set PUBLIC_SITE_URL=https://totem.rosacharmosavestidos.com.br
// - GitHub Pages preview (default in GitHub Actions without PUBLIC_SITE_URL):
//     runs at https://jeanjonatas.github.io/rosa-charmosa-totem
const customSiteUrl = process.env.PUBLIC_SITE_URL?.trim().replace(/\/$/, '');
const customBasePath = process.env.PUBLIC_BASE_PATH?.trim();
const isGhPagesPreview = process.env.GITHUB_ACTIONS === 'true' && !customSiteUrl;

const site =
  customSiteUrl ||
  (isGhPagesPreview ? 'https://jeanjonatas.github.io' : 'https://totem.rosacharmosavestidos.com.br');
const base = customBasePath || (isGhPagesPreview ? '/rosa-charmosa-totem' : undefined);

export default defineConfig({
  site,
  base,
  integrations: [solid()],
  vite: {
    plugins: [tailwind()],
  },
  build: {
    inlineStylesheets: 'auto',
  },
});
