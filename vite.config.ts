import { defineConfig } from 'vite';

/**
 * Three builds from one source.
 *
 * `vite build` produces the standalone game, served from the root by the
 * Express server. `vite build --mode embed` produces the same world under
 * `/stonecraft/`, to be copied into Psalm Radio's `public/` and framed by the
 * Stone Realm page. The only difference is the base path every asset URL is
 * written against — the game itself has no idea which one it is running as.
 *
 * `--mode observatory` produces a third: the same terrain generator and the
 * same avatars with no input, no physics and no simulation, exposed as one
 * function for the dashboard to call. It is built from this source rather than
 * reimplemented because terrain is a pure function of a seed, and a second
 * implementation would drift the day either changed — showing agents standing
 * in ground that does not exist, which reads as a rendering fault long before
 * anybody suspects the generator.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'embed' ? '/stonecraft/'
    : mode === 'observatory' ? '/observatory/' : '/',
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    outDir: mode === 'embed' ? 'dist-embed'
      : mode === 'observatory' ? 'dist-observatory' : 'dist',
    ...(mode === 'observatory'
      ? { rollupOptions: { input: 'observatory.html' } }
      : {}),
  },
}));
