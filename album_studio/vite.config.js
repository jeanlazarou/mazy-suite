import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // public/ only holds the data link; the suite's demo site
    // (scripts/build_site.sh) serves its own shared copy at ../
    copyPublicDir: !process.env.SUITE_SITE,
  },
  server: {
    port: 3100,
    // public/data is a symlink into ../, and the theme list comes from
    // ../player/src
    fs: { allow: ['..'] },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
  },
});
