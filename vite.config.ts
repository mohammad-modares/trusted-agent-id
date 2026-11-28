import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages serves the app at https://mohammad-modares.github.io/trusted-agent-id/
export default defineConfig({
  base: '/trusted-agent-id/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        // One-shot helper page that pins the new Agent Card hash on-chain
        // via the owner's Browser Wallet signature.
        pin: 'pin-hash.html',
      },
    },
  },
});
