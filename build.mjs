import { build } from 'esbuild';
await build({
  entryPoints: { app: 'client/main.js', style: 'client/style.css' },
  outdir: 'public/build', bundle: true, minify: true, format: 'esm', target: 'es2022',
  loader: { '.woff2': 'file', '.woff': 'file' }, logLevel: 'info',
});
