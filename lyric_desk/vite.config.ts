import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [react()],
  server: {
    // The song analysis is massembler's own file, read where it lives. Only
    // that folder: the suite root also holds personal lyrics and music.
    fs: { allow: ['.', '../massembler/src/utils'] },
  },
})
