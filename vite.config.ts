import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const LUMA_WEBGL_MODULE = '/node_modules/@luma.gl/webgl/'

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes(LUMA_WEBGL_MODULE)) {
            return 'luma-webgl'
          }
        },
      },
    },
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
  // The dev watcher ignores non-app trees: a save to docs/**, tests/**, or the
  // orchestration scratch dirs otherwise triggers a FULL page reload, wiping all
  // in-memory FSM state (selections, query results) mid-interaction — none of
  // those paths are imported by the app bundle.
  server: {
    watch: {
      ignored: ['**/docs/**', '**/tests/**', '**/.orchestration/**'],
    },
  },
  // The pipeline worker is a module worker (`new Worker(url, { type: 'module' })`).
  // ES format lets the worker bundle code-split — required once the worker lazily
  // imports the optional SqliteVecStore (wa-sqlite). The default `iife` forbids
  // code-splitting and fails the build.
  worker: {
    format: 'es',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [tailwindcss(), react()],
})
