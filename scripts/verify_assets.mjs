import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTO_DIR = path.resolve(__dirname, '..', 'protocols');
const ASSETS_DIR = path.join(PROTO_DIR, 'assets');
const strictAssets = process.argv.includes('--strict-assets');
const hasAssetsDir = fs.existsSync(ASSETS_DIR);

const files = ['euroncap_2026_fc_v1_2.json', 'euroncap_2023_c2c_v4_3_1.json'];
let missing = 0;

for (const f of files) {
  const data = JSON.parse(fs.readFileSync(path.join(PROTO_DIR, f), 'utf8'));
  const keys = new Set();
  for (const c of data.cases) {
    if (keys.has(c.caseKey)) {
      throw new Error(`Duplicate caseKey in ${f}: ${c.caseKey}`);
    }
    keys.add(c.caseKey);
  }
  if (hasAssetsDir || strictAssets) {
    for (const s of data.scenarios) {
      const allAssets = [s.diagramAsset, ...(s.extraDiagrams || [])];
      for (const a of allAssets) {
        const p = path.join(ASSETS_DIR, a);
        if (!fs.existsSync(p)) {
          console.error(`MISSING ASSET [${f} / ${s.code}]: ${p}`);
          missing++;
        }
      }
    }
  }
  console.log(`Verified ${f}: ${data.scenarios.length} scenarios, ${keys.size} unique cases.`);
}

if (missing > 0) {
  process.exit(1);
}
if (!hasAssetsDir && !strictAssets) {
  console.log(
    'Note: protocols/assets/ not found (excluded from public repo for copyright). ' +
      'App runs normally without diagram images; add your locally extracted PNGs there if desired.'
  );
} else {
  console.log('All protocol JSONs and diagram assets verified successfully.');
}
