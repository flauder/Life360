import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const rawBase = process.env.VITE_BASE || '/';
const base = rawBase.endsWith('/') ? rawBase : rawBase + '/';

/** Politique de sécurité (build uniquement) : la clé API Anthropic est stockée localement, donc on interdit toute
    connexion sortante hors de l'app et de api.anthropic.com. (Désactivée en dev : Vite injecte du script inline.) */
const csp = (): Plugin => ({
  name: 'life360-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' https://api.anthropic.com",
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'"
        ].join('; ')
      },
      injectTo: 'head-prepend'
    }
  ]
});

export default defineConfig({
  base,
  plugins: [
    react(),
    csp(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*', '**/*.woff']
      },
      manifest: {
        name: 'LIFE 360',
        short_name: 'LIFE 360',
        description: 'Ton coach de vie personnel : un seul cerveau, douze coachs.',
        lang: 'fr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f7f3ec',
        theme_color: '#f7f3ec',
        icons: [
          { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}icon-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Dicter ma journée', short_name: 'Dicter', url: `${base}dicter` },
          { name: 'Parler au Stratège', short_name: 'Stratège', url: `${base}stratege` }
        ]
      }
    })
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
