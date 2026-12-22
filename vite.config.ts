import { defineConfig } from 'vite';
export default defineConfig({
  root: 'client',
  build: { outDir: '../dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { host: true, port: 5173, strictPort: true, proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true } }, fs: { allow: ['..'] } },
});
