import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// AlphaFold and NCBI do not reliably send CORS headers, so both are reached
// through same-origin paths. In development Vite proxies them; in production
// vercel.json rewrites the same two paths.
export default defineConfig({
  // GitHub Pages serves a project site from /<repo>/.
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/af': {
        target: 'https://alphafold.ebi.ac.uk',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/af/, ''),
      },
      '/ncbi': {
        target: 'https://eutils.ncbi.nlm.nih.gov',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ncbi/, '/entrez/eutils'),
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Keep the molecular viewer out of the first payload; it is only
        // needed once a structure is actually drawn.
        manualChunks: (id) => (id.includes('node_modules/3dmol') ? 'molviewer' : undefined),
      },
    },
  },
})
