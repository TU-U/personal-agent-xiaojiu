import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], server: { host:'127.0.0.1', port: 5173, strictPort: true, watch: { usePolling: true, interval: 300, ignored: ['**/.data/**', '**/.local-model/**', '**/.local-runtime/**'] }, fs:{deny:['**/.env','**/.env.*','**/.git/**','**/.data/**','**/.local-model/**','**/.local-runtime/**','**/server/provider.local.mjs','**/server/ai/provider.local.mjs']}, proxy: { '/api': { target: 'http://127.0.0.1:4317', changeOrigin: false } } }, build: { chunkSizeWarningLimit: 700 } });
