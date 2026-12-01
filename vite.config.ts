import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { offline } from './scripts/offlinePlugin.ts'

// https://vite.dev/config/
export default defineConfig({
  // offline(): the service worker for working offline, built with the app (build only).
  plugins: [react(), offline()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Everything the first screen needs in one file. The panels, sheets and pages that are
            // fetched when first opened (src/shell/lazily.tsx) share a lot of code with it, and
            // left alone each shared piece becomes a file of its own: over fifty small files to
            // fetch before the plan shows. The service worker (src/offline) must stand alone, so
            // its own modules stay out.
            { name: 'app', tags: ['$initial'], test: id => !/[\\/]src[\\/]offline[\\/]/.test(id) },
          ],
        },
      },
    },
  },
})
