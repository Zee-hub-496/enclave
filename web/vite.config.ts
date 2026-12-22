import { existsSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const out = fileURLToPath(new URL('../public', import.meta.url));

export default defineConfig({
  plugins: [react(), {
    // Purani files hatao, magar APK ko na chhero: woh alag banti hai.
    name: 'clean',
    apply: 'build',
    buildStart() {
      if (existsSync(out)) for (const f of readdirSync(out)) if (!f.endsWith('.apk')) rmSync(`${out}/${f}`, { recursive: true });
    },
  }],
  build: {
    outDir: out,
    emptyOutDir: false,
    target: ['chrome111', 'safari16.4', 'firefox114'],
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0, // CSP data: ki ijazat nahi deta
    // Naam saada aur aik hi folder mein: server aur Android app dono inhein seedha dete hain (ETag se taaza rehti hain).
    rollupOptions: { output: { entryFileNames: 'app.js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' } },
  },
  server: {
    // changeOrigin band: server sirf apne hi pate se aayi request maanta hai.
    proxy: Object.fromEntries(['/api', '/vendor', '/ws'].map((path) => [path, { target: 'http://localhost:3000', changeOrigin: false, ws: path === '/ws' }])),
  },
  test: { setupFiles: ['./test/setup.ts'], include: ['test/*.test.ts'] },
});
