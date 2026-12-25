import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// AlphaFold and NCBI do not reliably send CORS headers, so both are reached
// through same-origin paths. In development Vite proxies them; in production
// vercel.json rewrites the same two paths.
export default defineConfig({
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
        manualChunks: { '3dmol': ['3dmol'] },
      },
    },
  },
})
