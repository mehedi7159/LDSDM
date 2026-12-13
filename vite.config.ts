import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { handleAdminBootstrapApi } from './server/adminApi';
import { handleStaffPasswordSyncApi } from './server/staffPasswordApi';
import { handleAdminGrantApi } from './server/grantAdminApi';
import { handleAiAdvisorApi } from './server/aiAssistantApi';
import { handleAdmissionApplyApi } from './server/admissionApi';
import { handleGuardianInboxApi, handleGuardianTrxSubmitApi } from './server/guardianTransportApi';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        hmr: false,
      },
      plugins: [
        react(),
        VitePWA({
          // 'prompt', NEVER 'autoUpdate' (29 Oct 2026): autoUpdate made
          // every deploy force-reload every open phone mid-task (the
          // grey/white flash, and the stuck white screen when a chunk
          // set changed under a running page). With 'prompt' a new
          // build only downloads into a WAITING worker; nothing reloads
          // until the user taps update in PwaUpdatePrompt.
          registerType: 'prompt',
          includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
          manifest: {
            id: '/',
            name: 'মাদ্রাসা ও শিক্ষা ব্যবস্থাপনা প্ল্যাটফর্ম (Madrasah Management System)',
            short_name: 'মাদ্রাসা',
            description: 'স্মার্ট মাদ্রাসা, ফলাফল, হাজিরা, ফিন্যান্স ও শিক্ষা ব্যবস্থাপনা সিস্টেম।',
            theme_color: '#0f172a',
            background_color: '#0f172a',
            display: 'standalone',
            start_url: '/',
            scope: '/',
            icons: [
              {
                src: '/pwa-192x192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
              },
              {
                src: '/pwa-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
              },
              {
                src: '/pwa-maskable-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
              },
            ],
          },
          workbox: {
            maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
            globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
            // PDF/charts vendor chunks (~360 kB gzip) are not needed to
            // open the app; precaching them made first install download
            // ~5 MB. They runtime-cache on first use instead.
            globIgnores: ['**/vendor-pdf-*.js', '**/vendor-charts-*.js'],
            runtimeCaching: [
              {
                urlPattern: /\/assets\/vendor-(pdf|charts)-.*\.js$/,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'heavy-vendor-cache',
                  expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 365 },
                  cacheableResponse: { statuses: [0, 200] },
                },
              },
              {
                urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'google-fonts-cache',
                  expiration: {
                    maxEntries: 15,
                    maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
              {
                urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'gstatic-fonts-cache',
                  expiration: {
                    maxEntries: 20,
                    maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
            ],
          },
          devOptions: {
            enabled: true,
            type: 'module',
          },
        }),
        {
          name: 'admin-bootstrap-api',
          configureServer(server) {
            server.middlewares.use('/api/admin/bootstrap-owner', (req, res) => {
              handleAdminBootstrapApi(req, res);
            });
            server.middlewares.use('/api/admin/sync-staff-password', (req, res) => {
              handleStaffPasswordSyncApi(req, res);
            });
            server.middlewares.use('/api/admin/grant-admin', (req, res) => {
              handleAdminGrantApi(req, res);
            });
            server.middlewares.use('/api/ai/advisor', (req, res) => {
              handleAiAdvisorApi(req, res);
            });
            server.middlewares.use('/api/admission/apply', (req, res) => {
              handleAdmissionApplyApi(req, res);
            });
            server.middlewares.use('/api/guardian/inbox', (req, res) => {
              handleGuardianInboxApi(req, res);
            });
            server.middlewares.use('/api/guardian/submit-trx', (req, res) => {
              handleGuardianTrxSubmitApi(req, res);
            });
          },
          configurePreviewServer(server) {
            server.middlewares.use('/api/admin/bootstrap-owner', (req, res) => {
              handleAdminBootstrapApi(req, res);
            });
            server.middlewares.use('/api/admin/sync-staff-password', (req, res) => {
              handleStaffPasswordSyncApi(req, res);
            });
            server.middlewares.use('/api/admin/grant-admin', (req, res) => {
              handleAdminGrantApi(req, res);
            });
            server.middlewares.use('/api/ai/advisor', (req, res) => {
              handleAiAdvisorApi(req, res);
            });
            server.middlewares.use('/api/admission/apply', (req, res) => {
              handleAdmissionApplyApi(req, res);
            });
            server.middlewares.use('/api/guardian/inbox', (req, res) => {
              handleGuardianInboxApi(req, res);
            });
            server.middlewares.use('/api/guardian/submit-trx', (req, res) => {
              handleGuardianTrxSubmitApi(req, res);
            });
          }
        }
      ],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        rollupOptions: {
          output: {
            // Phase 5: split stable vendor libraries into cacheable chunks so
            // app-code updates don't force re-downloading React/Firebase/etc.
            // The PDF chain stays out of the boot path: it is only reachable
            // through dynamic import() and lazy route chunks.
            manualChunks(id: string) {
              // Vite's preload helper must live in a boot chunk, else
              // Rollup parks it in vendor-pdf and boot preloads 173 kB
              // gzip of PDF code just to import lazy tabs.
              if (id.includes('vite/preload-helper')) return 'vendor-react';
              if (!id.includes('node_modules')) return undefined;
              if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
              if (/node_modules\/(@firebase|firebase)\//.test(id)) return 'vendor-firebase';
              if (/node_modules\/recharts\//.test(id)) return 'vendor-charts';
              // Only the PDF roots: listing their small shared deps (raf,
              // performance-now, ...) here dragged the whole 243 kB-gzip
              // chunk into boot when eager code used one tiny helper.
              if (/node_modules\/(jspdf|html2canvas)\//.test(id)) return 'vendor-pdf';
              return undefined;
            }
          }
        }
      }
    };
});

