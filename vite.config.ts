import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Copies ONLY the public Sample Diorama asset so gitignored `public/local-assets/` can never enter `dist-demo/`. */
function copyPublicSampleStudio(outDir: string): Plugin {
  return {
    name: 'copy-public-sample-studio',
    closeBundle() {
      const src = resolve('public/sample/studio.glb');
      const dest = resolve(outDir, 'sample/studio.glb');
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(src, dest);
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === 'lib') {
    return {
      publicDir: false,
      build: {
        outDir: 'dist',
        emptyOutDir: true,
        lib: {
          entry: 'src/index.ts',
          name: 'HakoniwaCard',
          formats: ['es'],
          fileName: () => 'hakoniwa-card.js',
        },
        rolldownOptions: {
          output: {
            codeSplitting: false,
          },
        },
        target: 'es2022',
        minify: true,
      },
    };
  }

  if (mode === 'demo') {
    return {
      base: './',
      publicDir: false,
      plugins: [copyPublicSampleStudio('dist-demo')],
      build: {
        outDir: 'dist-demo',
        emptyOutDir: true,
        target: 'es2022',
        minify: true,
      },
    };
  }

  return {
    server: {
      port: 5178,
      host: '127.0.0.1',
    },
  };
});
