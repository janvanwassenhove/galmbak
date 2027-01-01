import { createRequire } from 'node:module'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const { createApi } = createRequire(import.meta.url)('./desktop/server.cjs')

export default defineConfig({
  plugins: [react(), {
    name: 'library',
    configureServer(server) {
      const api = createApi('data')
      server.middlewares.use((req, res, next) => { void api(req, res).then((done: boolean) => { if (!done) next() }) })
    },
  }],
  server: { port: 5179, strictPort: true },
})
