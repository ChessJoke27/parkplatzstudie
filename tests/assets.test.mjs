import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const assets = [...sw.matchAll(/^\s+'([^']+)',?$/gm)].map(m => m[1]).filter(a => a !== './');

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap(f => {
    const p = join(dir, f);
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}

test('Service Worker kennt alle App-Dateien', () => {
  for (const a of assets) assert.ok(existsSync(join(root, a)), 'fehlt: ' + a);
  const files = ['js', 'css', 'icons', 'data'].flatMap(walk);
  for (const f of files) assert.ok(assets.includes(f), 'nicht im Cache: ' + f);
});

test('Keine Studiendaten im Repository', () => {
  const files = walk('.').filter(f => !f.startsWith('.git/') && !f.startsWith('node_modules'));
  for (const f of files) assert.ok(!/\.(xlsx|parkplatz|csv)$/i.test(f), 'Datendatei im Repo: ' + f);
});

test('Kein innerHTML im App-Code', () => {
  for (const f of walk('js')) assert.ok(!/\.innerHTML\s*=|insertAdjacentHTML|document\.write/.test(readFileSync(join(root, f), 'utf8')), f);
});
