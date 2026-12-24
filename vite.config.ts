import path from 'path';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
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
    const isAiStudioDev = Boolean(process.env.APPLET_ID);
    let cachedDevBundle: { gz: Buffer; raw: Buffer; version: string } | null = null;
    let devBundleDirty = true;
    let devBundleInFlight: Promise<{ gz: Buffer; raw: Buffer; version: string } | null> | null = null;

    const ensureDevBundle = async () => {
      if (!isAiStudioDev) return null;
      if (!devBundleDirty && cachedDevBundle) return cachedDevBundle;
      if (devBundleInFlight) return devBundleInFlight;
      devBundleInFlight = (async () => {
        try {
          const req = createRequire(import.meta.url);
          const esbuild = req('esbuild') as typeof import('esbuild');
          devBundleDirty = false;
          const result = await esbuild.build({
            entryPoints: [path.resolve(__dirname, 'index.tsx')],
            bundle: true,
            minify: true,
            splitting: false,
            format: 'esm',
            platform: 'browser',
            target: ['es2020'],
            write: false,
            jsx: 'automatic',
            alias: { '@': path.resolve(__dirname, '.') },
            define: {
              'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY || ''),
              'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY || ''),
              'process.env.NODE_ENV': '"production"',
            },
          });
          const raw = Buffer.from(result.outputFiles[0].contents);
          const gz = gzipSync(raw, { level: 6 });
          cachedDevBundle = { gz, raw, version: Date.now().toString(36) };
          return cachedDevBundle;
        } catch (err) {
          console.error('[AI Studio Dev Bundle Error]', err);
          devBundleDirty = true;
          return null;
        } finally {
          devBundleInFlight = null;
        }
      })();
      return devBundleInFlight;
    };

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
            theme_color: '#f7f5f0',
            background_color: '#f7f5f0',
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
            enabled: false,
            type: 'module',
          },
        }),
        {
          name: 'admin-bootstrap-api',
          transformIndexHtml: {
            order: 'post',
            async handler(html, ctx) {
              if (!ctx.server) return html;
              // Silent cleanup only: never auto-reload (reload bursts hit the preview proxy rate limit).
              const cleanup = `<script>(function(){try{if(!('serviceWorker' in navigator))return;navigator.serviceWorker.getRegistrations().then(function(regs){regs.forEach(function(r){var s=(r.active&&r.active.scriptURL)||(r.waiting&&r.waiting.scriptURL)||(r.installing&&r.installing.scriptURL)||'';if(s.indexOf('dev-sw.js')!==-1||s.indexOf('/dev-dist/')!==-1){r.unregister();}});}).catch(function(){});}catch(_){}})();</script>`;
              let out = html.replace('</head>', `${cleanup}\n</head>`);
              if (isAiStudioDev) {
                const bundle = await ensureDevBundle();
                if (bundle) {
                  out = out
                    .replace(/<script\s+type="module"\s+src="\/@vite\/client"><\/script>\s*/g, '')
                    .replace(/<script\s+type="module"\s+src="\/index\.tsx"><\/script>/g, `<script type="module" src="/@ldsdm-dev.js?v=${bundle.version}"></script>`);
                }
              }
              return out;
            },
          },
          configureServer(server) {
            if (isAiStudioDev) {
              void ensureDevBundle();
              server.watcher.on('all', (_ev, file) => {
                if (!file || file.includes('/node_modules/') || file.includes('/dist/') || file.includes('/dev-dist/')) return;
                if (/\.(ts|tsx|js|jsx|json|html|css)$/i.test(file)) {
                  devBundleDirty = true;
                }
              });
              server.middlewares.use('/@ldsdm-dev.js', async (req, res) => {
                const bundle = await ensureDevBundle();
                if (!bundle) {
                  res.statusCode = 500;
                  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                  res.end('console.error("Failed to build dev bundle");');
                  return;
                }
                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=300');
                const acceptEncoding = String(req.headers['accept-encoding'] || '');
                if (acceptEncoding.includes('gzip')) {
                  res.setHeader('Content-Encoding', 'gzip');
                  res.setHeader('Content-Length', bundle.gz.length);
                  res.end(bundle.gz);
                } else {
                  res.setHeader('Content-Length', bundle.raw.length);
                  res.end(bundle.raw);
                }
              });
            }
            const devSwKillSwitch = (_req: any, res: any) => {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.end(`self.addEventListener('install',function(){self.skipWaiting();});self.addEventListener('activate',function(e){e.waitUntil((async function(){try{var ks=await caches.keys();await Promise.all(ks.map(function(k){return caches.delete(k);}));}catch(_){}try{await self.registration.unregister();}catch(_){}})());});`);
            };
            server.middlewares.use('/dev-sw.js', devSwKillSwitch);
            server.middlewares.use('/dev-dist/sw.js', devSwKillSwitch);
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

