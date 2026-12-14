import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRng } from '../shared/rng.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function verifySharedRng() {
  const rng1 = createRng('mindgarden-seed');
  const rng2 = createRng('mindgarden-seed');
  const seq1 = Array.from({ length: 10 }, () => rng1.next());
  const seq2 = Array.from({ length: 10 }, () => rng2.next());
  assert.deepEqual(seq1, seq2, 'Mulberry32 RNG must be deterministic for identical string seeds');
}

async function main() {
  verifySharedRng();

  const manifestPath = path.join(ROOT, 'scenarios', 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

  let totalEngines = 0;
  let totalScenarios = 0;

  for (const engine of manifest.engines || []) {
    const engineId = engine.id;
    const testFile = path.join(ROOT, 'engines', engineId, 'engine.test.js');
    const scenarios = [];

    for (const entry of engine.scenarios || []) {
      const scenarioPath = path.resolve(ROOT, entry.path);
      const data = JSON.parse(await readFile(scenarioPath, 'utf8'));
      scenarios.push(data);
    }

    const testModule = await import(pathToFileURL(testFile).href);
    if (typeof testModule.runEngineTests !== 'function') {
      throw new Error(`engines/${engineId}/engine.test.js must export runEngineTests()`);
    }

    const result = await testModule.runEngineTests({
      engineId,
      scenarios,
      createRng
    });

    totalEngines += 1;
    totalScenarios += result.passed;
    console.log(`[test] PASS — engine "${engineId}" (${result.passed}/${result.total} scenarios)`);
  }

  console.log(
    `[test] ALL PASSED — ${totalEngines} engine(s), ${totalScenarios} scenario(s) verified headlessly.`
  );
}

main().catch((err) => {
  console.error('[test] FAIL:', err);
  process.exit(1);
});
