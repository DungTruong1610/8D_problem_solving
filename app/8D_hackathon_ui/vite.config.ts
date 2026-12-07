import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { retailApi } from '../../retail/api.mjs'

export default defineConfig({
  plugins: [react(), retailApi()],
  publicDir: false,
  server: { host: '127.0.0.1', port: 5544, strictPort: true },
  preview: { host: '127.0.0.1', port: 5544, strictPort: true },
})
