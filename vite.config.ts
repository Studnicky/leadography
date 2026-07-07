import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function manualChunks(id) {
  if (id.includes('/src/app/theme/iridis/')) {
    return 'iridis-engine'
  }
  if (id.includes('/src/generators/')) {
    return 'demo-generation'
  }
  if (id.includes('/src/drilldown/')) {
    return 'drilldown-engine'
  }
  if (id.includes('/src/myrm/') || id.includes('/src/app/myrm/')) {
    return 'myrm-engine'
  }
  if (id.includes('/src/schemas/')) {
    return 'leadography-schemas'
  }
  if (!id.includes('/node_modules/')) {
    return undefined
  }
  if (id.includes('/node_modules/@deck.gl/') || id.includes('/node_modules/@luma.gl/')) {
    return 'deck-map-rendering'
  }
  if (id.includes('/node_modules/maplibre-gl/') || id.includes('/node_modules/@maplibre/')) {
    return 'maplibre'
  }
  if (id.includes('/node_modules/@cosmos.gl/') || id.includes('/node_modules/d3-')) {
    return 'graph-rendering'
  }
  if (id.includes('/node_modules/recharts/') || id.includes('/node_modules/victory-vendor/')) {
    return 'charts'
  }
  if (id.includes('/node_modules/@radix-ui/') || id.includes('/node_modules/lucide-react/')) {
    return 'ui-kit'
  }
  if (id.includes('/node_modules/react/') || id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) {
    return 'react-vendor'
  }
  if (id.includes('/node_modules/@studnicky/dagonizer-adapter-') || id.includes('/node_modules/@mlc-ai/') || id.includes('/node_modules/@xenova/')) {
    return 'llm-adapters'
  }
  if (id.includes('/node_modules/@studnicky/dagonizer') || id.includes('/node_modules/@studnicky/json-tology')) {
    return 'dagonizer'
  }
  if (id.includes('/node_modules/wa-sqlite/') || id.includes('/node_modules/sqlite-vec/')) {
    return 'sqlite-vector'
  }
  if (id.includes('/node_modules/json-schema-faker/') || id.includes('/node_modules/@faker-js/')) {
    return 'demo-generation'
  }
  return 'vendor'
}

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 4096,
    modulePreload: {
      resolveDependencies(filename, deps) {
        if (filename.includes('LeadoMap-') || filename.includes('GraphExplorer-')) {
          return deps.filter((dep) => dep.includes('maplibre') || dep.includes('deck-map-rendering') || dep.includes('graph-rendering'))
        }
        return deps
      },
    },
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks,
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
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [tailwindcss(), react()],
})
