import { defineConfig } from 'vite';

// relative paths + stable file names so the build can be hosted anywhere
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: { output: { entryFileNames: 'assets/game.js', assetFileNames: 'assets/[name][extname]' } },
  },
});
