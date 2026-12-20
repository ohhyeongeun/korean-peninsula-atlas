#!/usr/bin/env node
// web/template.html + src/atlas.js + data/*.json(indicators, sources, map, worldbank) → docs/index.html (파일 하나로 열리는 데모)
// 사용: node build.mjs        (docs/index.html 를 다시 쓴다)
//       node build.mjs --check (다시 만들 필요가 있으면 실패, CI 용)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

// </script> 로 스크립트 블록이 끝나지 않도록 막는다.
const scriptSafe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

export function build() {
  const data = {
    indicators: JSON.parse(read('data/indicators.json')),
    sources: JSON.parse(read('data/sources.json')),
    map: JSON.parse(read('data/map.json')),
    worldbank: existsSync(path.join(root, 'data/worldbank.json')) ? JSON.parse(read('data/worldbank.json')) : null
  };
  const engine = read('src/atlas.js');
  return read('web/template.html')
    .replace('/*ATLAS_ENGINE*/', () => scriptSafe(engine))
    .replace('/*ATLAS_DATA*/', () => 'window.ATLAS_DATA = ' + scriptSafe(JSON.stringify(data)) + ';');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, 'docs', 'index.html');
  const html = build();
  if (process.argv.includes('--check')) {
    const cur = existsSync(out) ? readFileSync(out, 'utf8') : '';
    if (cur !== html) {
      console.error('docs/index.html 가 데이터·코드와 맞지 않습니다. node build.mjs 를 돌려 주세요.');
      process.exit(1);
    }
    console.log('✓ docs/index.html 최신');
  } else {
    writeFileSync(out, html);
    console.log('wrote docs/index.html (' + html.length + ' bytes)');
  }
}
