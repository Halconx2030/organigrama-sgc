import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingleFile = process.env.SINGLEFILE === 'true';

export default defineConfig({
  plugins: isSingleFile ? [tailwindcss(), viteSingleFile()] : [tailwindcss()],
  build: {
    outDir: isSingleFile ? 'dist-singlefile' : 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
