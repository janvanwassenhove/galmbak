import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The port is fixed on purpose: songs live in the browser's storage, which belongs to
// one address. Another port would look like an empty library.
export default defineConfig({
  plugins: [react()],
  server: { port: 5179, strictPort: true },
  preview: { port: 5179, strictPort: true },
})
