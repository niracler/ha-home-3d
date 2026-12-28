import { defineConfig } from 'vite';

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

  return {
    server: {
      port: 5178,
      host: '127.0.0.1',
    },
  };
});
