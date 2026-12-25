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
          name: 'HaHome3DCard',
          formats: ['es'],
          fileName: () => 'ha-home-3d-card.js',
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

  if (mode === 'embed') {
    return {
      base: './',
      publicDir: false,
      build: {
        outDir: 'dist-embed',
        emptyOutDir: true,
        rolldownOptions: {
          input: 'embed.html',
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
