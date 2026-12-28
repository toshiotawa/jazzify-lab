import { pestoModelAssetPlugin } from './vite.pesto-model-plugin'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'fs'
import { resolve } from 'path'
import { defenseSeparateTracksWorkletPlugin } from './vite.defense-worklet-plugin'
import { balloonCaptureWorkletPlugin } from './vite.balloon-worklet-plugin'
import { SUPPORTED_LOCALES } from './src/i18n/locales'

const buildHtmlInputs = (): Record<string, string> => {
  const inputs: Record<string, string> = {
    main: resolve(__dirname, 'index.html'),
    balloon: resolve(__dirname, 'games/balloon/index.html'),
    rainbow: resolve(__dirname, 'games/rainbow/index.html'),
  };
  for (const locale of SUPPORTED_LOCALES) {
    if (locale === 'ja') continue;
    const htmlFile = resolve(__dirname, `index-${locale.toLowerCase()}.html`);
    if (existsSync(htmlFile)) {
      inputs[locale.toLowerCase()] = htmlFile;
    }
  }
  return inputs;
};

export default defineConfig(({ mode }) => {
  const isProduction = mode === 'production';
  
  return {
    // Allowlist public client env prefixes so legacy VITE_CLOUDFLARE_* vars can never be inlined into dist/
    // even when third-party libs (e.g. zustand) reference `import.meta.env` as an object.
    envPrefix: [
      'VITE_SUPABASE_',
      'VITE_R2_PUBLIC_URL',
      'VITE_APP_',
      'VITE_API_',
      'VITE_ENABLE_',
      'VITE_GA_',
      'VITE_META_',
      'VITE_INCLUDE_',
    ],
    plugins: [react(), defenseSeparateTracksWorkletPlugin(), balloonCaptureWorkletPlugin(), pestoModelAssetPlugin()],
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@/components': resolve(__dirname, './src/components'),
        '@/stores': resolve(__dirname, './src/stores'),
        '@/engines': resolve(__dirname, './src/engines'),
        '@/systems': resolve(__dirname, './src/systems'),
        '@/platform': resolve(__dirname, './src/platform'),
        '@/data': resolve(__dirname, './src/data'),
        '@/types': resolve(__dirname, './src/types'),
        '@/utils': resolve(__dirname, './src/utils')
      }
    },
    assetsInclude: ['**/*.wasm', '**/*.webp', '**/*.png'],
    esbuild: {
      target: 'es2020',
      sourcemap: !isProduction,
      minifyIdentifiers: isProduction,
      minifySyntax: isProduction,
      minifyWhitespace: isProduction,
      legalComments: isProduction ? 'none' : 'eof',
      // プロダクション環境でコンソール関数とデバッガーを完全削除
      ...(isProduction && {
        // drop: ['console', 'debugger'],  // console.logを残すためコメントアウト
        dropLabels: ['DEBUG'],
      }),
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      minify: 'esbuild',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1000,
      cssMinify: 'esbuild',
      reportCompressedSize: false, // ビルド時間短縮
      // LP 初回: 先読みポリフィルを無効化（supabase チャンクへの誤った同期依存を防ぐ）
      modulePreload: {
        polyfill: false,
      },
      // ビルド時間短縮のための追加設定
      write: true,
      outDir: 'dist',
      assetsDir: 'assets',
      // 並列処理の最適化
      rollupOptions: {
        input: buildHtmlInputs(),
        onwarn(warning, warn) {
          if (typeof warning.message === 'string' && warning.message.includes('sourcemap')) return;
          warn(warning);
        },
        output: {
            manualChunks(id) {
              if (id.includes('node_modules/phaser')) {
                return 'phaser';
              }
              if (id.includes('commonjsHelpers')) {
                return 'interop';
              }
              if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
                return 'react-vendor';
              }
              if (id.includes('node_modules/tone')) {
                return 'audio';
              }
              if (id.includes('node_modules/soundfont-player')) {
                return 'soundfont';
              }
              if (id.includes('node_modules/react-icons')) {
                return 'icons';
              }
              if (
                id.includes('node_modules/clsx')
                || id.includes('node_modules/tailwind-merge')
                || id.includes('node_modules/zustand')
                || id.includes('node_modules/immer')
              ) {
                return 'utils';
              }
              if (id.includes('node_modules/tonal')) {
                return 'tonal';
              }
              return undefined;
            },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]'
        },
        treeshake: {
          preset: 'recommended',
          // console関数を不要コードとして削除
          // manualPureFunctions: ['console.log', 'console.info', 'console.debug', 'console.warn', 'console.error'],  // console.logを残すためコメントアウト
        },
        // 並列処理の最適化
        maxParallelFileOps: 3,
        cache: true
      },
      commonjsOptions: {
        transformMixedEsModules: true
      },
      copyPublicDir: true
    },
    server: {
      headers: {
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Opener-Policy': 'same-origin',
      },
      // Netlify の `/cdn-proxy/*` と同様（ローカルで BGM 等の jazzify-cdn を読むため）
      proxy: {
        '/cdn-proxy': {
          target: 'https://jazzify-cdn.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/cdn-proxy/, ''),
        },
      },
    },
    optimizeDeps: {
      include: [
        'react', 
        'react-dom', 
        'react-icons',
        'clsx',
        'tailwind-merge',
        'zustand',
        'immer',
        '@supabase/supabase-js',
        '@stripe/stripe-js',
        'opensheetmusicdisplay',
        'tonal',
        'tone',
        '@breezystack/lamejs',
        '@soundtouchjs/core',
        '@soundtouchjs/audio-worklet'
      ],
      exclude: ['onnxruntime-web'],
      esbuildOptions: {
        target: 'es2020'
      },
      // 依存関係の最適化
      force: false
    },
    cacheDir: 'node_modules/.vite',
    // ビルド時間短縮のための追加設定
    logLevel: 'warn',
    clearScreen: false
  };
}) 