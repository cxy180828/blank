import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true
      }
    }
  },
  build: {
    // 代码分割策略
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-utils': ['axios', 'dayjs', 'socket.io-client'],
          'vendor-charts': ['recharts']
        }
      }
    },
    // 压缩
    minify: 'esbuild',
    // chunk 大小警告阈值
    chunkSizeWarningLimit: 500
  }
});
