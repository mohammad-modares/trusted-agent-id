import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages serves the app at https://mohammad-modares.github.io/trusted-agent-id/
export default defineConfig({
  base: '/trusted-agent-id/',
  plugins: [react()],
});
