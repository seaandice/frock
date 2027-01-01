import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command, mode }) => ({
  plugins: [
    react(),
    ...(command === 'build' ? [{
      name: 'local-content-policy',
      transformIndexHtml: () => [{
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${mode === 'server' ? "'self'" : "'none'"}; object-src 'none'`,
        },
        injectTo: 'head-prepend',
      }],
    }] : []),
  ],
  base: './',
  build: {
    outDir: mode === 'server' ? 'dist-web' : 'dist',
    // Keep bundled editor fonts as local files under the desktop content policy.
    assetsInlineLimit: filePath => /\.(woff2?|ttf)$/i.test(filePath) ? false : undefined,
  },
}))
