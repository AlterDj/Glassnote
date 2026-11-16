// Builds the app into one self-contained HTML fragment for publishing as a hosted
// test page: styles and script inlined, no document skeleton (the host adds it).
//
//   node scripts/build-share.mjs [output-file]

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { build } from 'vite';

const outFile = resolve(process.argv[2] ?? 'dist-share/glassnote.html');

// Test builds always show the touch readout, since a hosted page cannot take ?debug.
process.env.VITE_DEBUG_HUD = '1';

const result = await build({
  base: './',
  logLevel: 'warn',
  // Fonts and any other assets are embedded too: the hosted page can only load itself.
  // The PDF reader is normally loaded on demand; here it has to live in the one script.
  build: {
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 1e8,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});

const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
const chunks = outputs.filter((o) => o.type === 'chunk');
const styles = outputs.filter((o) => o.type === 'asset' && o.fileName.endsWith('.css'));

if (chunks.length !== 1) {
  throw new Error(`Expected one script chunk to inline, found ${chunks.length}.`);
}
const loose = outputs.filter((o) => o.type === 'asset' && !/\.(css|html)$/.test(o.fileName) && o.fileName !== 'sw.js');
if (loose.length > 0) {
  throw new Error(`Assets were not embedded: ${loose.map((o) => o.fileName).join(', ')}`);
}

// Keep the HTML parser from ending the inline blocks early.
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const css = styles.map((s) => String(s.source)).join('\n');
if (/<!--/.test(js) || /<\/style/i.test(css)) {
  throw new Error('Bundle contains a sequence that is unsafe to inline.');
}

const html = `<title>Glassnote</title>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="theme-color" content="#f1f1ed" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#121315" media="(prefers-color-scheme: dark)">
<style>
${css}
</style>
<div id="root"></div>
<script type="module">
${js}
</script>
`;

await mkdir(dirname(outFile), { recursive: true });
await writeFile(outFile, html);
console.log(`${outFile}  ${(html.length / 1024).toFixed(0)} kB`);
