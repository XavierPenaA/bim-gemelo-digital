import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss()
  ],
  resolve: {
    alias: {
      'three/examples/jsm/utils/BufferGeometryUtils': fileURLToPath(new URL('./src/shims/BufferGeometryUtils.js', import.meta.url))
    }
  },
  optimizeDeps: {
    exclude: ['web-ifc', 'web-ifc-three']
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/models': 'http://127.0.0.1:8000',
      '/api': 'http://127.0.0.1:8000',
      '/ws': {
        target: 'ws://127.0.0.1:8000',
        ws: true
      }
    }
  }
})
