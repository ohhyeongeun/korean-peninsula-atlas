#!/usr/bin/env node
// data/map.json 의 GIBS layer id 가 실제로 있는지 GetCapabilities 로 확인한다.
// 네트워크가 열린 곳(GitHub Actions)에서 돌린다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function missingLayers(capabilitiesXml, ids) {
  const names = new Set();
  const re = /<Name>([^<]+)<\/Name>/g;
  let m;
  while ((m = re.exec(capabilitiesXml))) names.add(m[1].trim());
  return ids.filter((id) => !names.has(id));
}

async function main() {
  const cfg = JSON.parse(readFileSync(path.join(root, 'data', 'map.json'), 'utf8'));
  const res = await fetch(cfg.capabilitiesUrl, { headers: { 'User-Agent': 'korean-peninsula-atlas' } });
  if (!res.ok) throw new Error('GetCapabilities: HTTP ' + res.status);
  const ids = cfg.layers.concat(cfg.referenceLayers || []).map((l) => l.id);
  const missing = missingLayers(await res.text(), ids);
  if (missing.length) {
    console.error('✗ GIBS 에 없는 layer: ' + missing.join(', '));
    process.exit(1);
  }
  console.log('✓ layer ' + ids.length + '개 모두 GIBS 에 있음');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
