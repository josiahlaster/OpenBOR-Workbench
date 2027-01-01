import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves project sites from /<repository>/. Dev keeps the root path.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/OpenBOR-Workbench/' : '/',
  plugins: [react()],
  build: {
    sourcemap: false,
  },
}));
