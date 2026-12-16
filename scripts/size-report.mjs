// Prints the minified bytes each source file adds to an entry point, and the gzip total.
// Usage: node scripts/size-report.mjs packages/panokit/src/index.ts
import * as esbuild from 'esbuild';
import { gzipSync } from 'node:zlib';

const entry = process.argv[2] || 'packages/panokit/src/index.ts';
const r = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
  metafile: true,
  define: { __DEV__: 'false' },
  mangleProps: /^[a-z]\w*_$/,
  target: 'es2022',
});
const out = r.outputFiles[0].contents;
console.log(`${entry}: ${out.length} B min, ${gzipSync(out, { level: 9 }).length} B min+gzip`);
const inputs = Object.values(r.metafile.outputs)[0].inputs;
for (const [file, v] of Object.entries(inputs).sort(
  (a, b) => b[1].bytesInOutput - a[1].bytesInOutput,
))
  console.log(String(v.bytesInOutput).padStart(7), file);
