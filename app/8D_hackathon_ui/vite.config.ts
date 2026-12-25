import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import * as path from 'path'

// CAP backend of the healthcare product. The UI sends its own Authorization header.
const api: ProxyOptions = {
    target: 'http://127.0.0.1:4018',
    changeOrigin: true,
    secure: false,
    configure: (proxy) => {
        // Without this the browser opens its own Basic-auth prompt over the login page on a 401.
        proxy.on('proxyRes', (res) => { delete res.headers['www-authenticate'] })
    },
}

export default defineConfig({
    plugins: [
        react(),
        tailwindcss(), // Tailwind v4 — no postcss.config needed
    ],
    base: './',
    resolve: {
        alias: { '@': path.resolve(__dirname, './src') },
        dedupe: ['react', 'react-dom'],
    },
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        sourcemap: false,
    },
    server: { port: 5554, proxy: { '/api/cnma': api } },
    preview: { proxy: { '/api/cnma': api } },
})
