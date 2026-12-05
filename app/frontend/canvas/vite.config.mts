import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The component canvas as a standalone static site (yarn canvas:dev, yarn canvas:build). Relative
// URLs only, so the build works from any folder, such as a drop's /<id>/v<n>/.
const path = (relative: string) => new URL(relative, import.meta.url).pathname

export default defineConfig({
  root: path('./'),
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@/': path('../') } },
  build: { outDir: path('../../../tmp/canvas-dist'), emptyOutDir: true },
})
