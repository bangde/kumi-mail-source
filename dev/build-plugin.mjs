/* global process, console, URL */
// Packs a Kumi plugin into the ZIP that Admin > Plugins installs.
// Usage: node dev/build-plugin.mjs [kumi-assistant]   ->   dist-plugins/<id>-<version>.zip
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = `${root}kumi/plugins/${process.argv[2] || 'kumi-assistant'}`;
const manifestText = readFileSync(`${dir}/manifest.json`, 'utf8');
const { id, version, entrypoint } = JSON.parse(manifestText);

// The same settings as lib/admin/plugin-dev.ts, minified and without the source map.
const { outputFiles } = await build({
  entryPoints: [`${dir}/src/${entrypoint}`], bundle: true, write: false, minify: true,
  format: 'cjs', platform: 'neutral', mainFields: ['browser', 'module', 'main'], target: ['es2020'],
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@plugin-host'],
});
const zip = new JSZip();
zip.file('manifest.json', manifestText);
zip.file(entrypoint, outputFiles[0].text);
mkdirSync(`${root}dist-plugins`, { recursive: true });
const out = `${root}dist-plugins/${id}-${version}.zip`;
writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
console.log(out);
