import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
  // Comunica (and other node-targeted deps pulled into the worker) reference the
  // Node `global` object, which does not exist in a browser/worker context and
  // throws `global is not defined` at module-evaluation time — killing the worker
  // before it can boot. Map `global` to `globalThis` for app/worker source AND
  // for the dev dep pre-bundler (which optimizes deps with a separate esbuild pass).
  define: {
    global: 'globalThis',
  },
  optimizeDeps: {
    esbuildOptions: {
      define: {
        global: 'globalThis',
      },
    },
  },
  plugins: [react()],
})
