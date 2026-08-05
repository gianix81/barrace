// Crea barrace-studio.html: l'intera app in UN file, condivisibile su WhatsApp.
// Font e asset diventano data URI (assetsInlineLimit), JS e CSS vengono
// incorporati qui dentro l'HTML. Nessun server: la UI rileva file:// da sola.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'apps/web/dist-single');
const outFile = path.join(root, 'barrace-studio.html');

execSync('npm run build -w apps/web', {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, SINGLE_FILE: '1' },
});

let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');

// Inline del bundle JS (con l'escape standard di </script> dentro le stringhe)
html = html.replace(
  /<script type="module"[^>]*src="\.?\/?([^"]+)"[^>]*><\/script>/g,
  (_m, src) => {
    const js = fs.readFileSync(path.join(dist, src), 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script type="module">${js}</script>`;
  },
);

// Inline del CSS
html = html.replace(
  /<link rel="stylesheet"[^>]*href="\.?\/?([^"]+)"[^>]*>/g,
  (_m, href) => `<style>${fs.readFileSync(path.join(dist, href), 'utf8')}</style>`,
);

// Favicon inline, poi via i riferimenti a file esterni inutili su file://
const icon = fs.readFileSync(path.join(root, 'apps/web/public/icon-192.png'));
html = html
  .replace(/<link rel="icon"[^>]*>\s*/g, `<link rel="icon" type="image/png" href="data:image/png;base64,${icon.toString('base64')}" />\n    `)
  .replace(/<link rel="manifest"[^>]*>\s*/g, '')
  .replace(/<link rel="apple-touch-icon"[^>]*>\s*/g, '');

fs.writeFileSync(outFile, html);
const mb = (fs.statSync(outFile).size / 1024 / 1024).toFixed(2);
console.log(`Creato ${outFile} (${mb} MB)`);
