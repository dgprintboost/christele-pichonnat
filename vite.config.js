import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  base: '/christele-pichonnat/',
  build: {
    // L'espace perso embarque le SDK Firebase complet (~165 Ko gzip) : normal.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        // Espace perso de Christèle (PWA)
        perso: resolve(import.meta.dirname, 'perso/index.html'),
      },
    },
  },
})
