import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { CANONICAL_SKILL_TAGS } from '../shared/skills.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ALLOWED_SKILL_SET = new Set(CANONICAL_SKILL_TAGS);
const ALLOWED_SKILLS_TEXT = CANONICAL_SKILL_TAGS.map((t) => `"${t}"`).join(', ');

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJson(filePath) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

function hasCanonicalSkillEnum(schema) {
  const enumValues = schema?.properties?.skillTag?.enum;
  if (!Array.isArray(enumValues) || enumValues.length !== CANONICAL_SKILL_TAGS.length) {
    return false;
  }
  return CANONICAL_SKILL_TAGS.every((tag) => enumValues.includes(tag));
}

async function main() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const errors = [];
  let validatedScenarios = 0;

  const manifestPath = path.join(ROOT, 'scenarios', 'manifest.json');
  if (!(await exists(manifestPath))) {
    console.error(`ERROR: Missing manifest at ${manifestPath}`);
    process.exit(1);
  }

  let manifest;
  try {
    manifest = await readJson(manifestPath);
  } catch (err) {
    console.error(`ERROR: Failed to parse scenarios/manifest.json: ${err.message}`);
    process.exit(1);
  }

  if (!Array.isArray(manifest.engines) || manifest.engines.length === 0) {
    errors.push('manifest.json must contain a non-empty "engines" array.');
  }

  const manifestScenarioPaths = new Set();

  for (const engine of manifest.engines || []) {
    const engineId = engine.id;
    const engineDir = path.join(ROOT, 'engines', engineId);

    // Check required engine files
    for (const requiredFile of ['schema.json', 'state.js', 'render.js', 'engine.test.js']) {
      const target = path.join(engineDir, requiredFile);
      if (!(await exists(target))) {
        errors.push(`Engine "${engineId}" is missing required file: engines/${engineId}/${requiredFile}`);
      }
    }

    const schemaPath = path.join(engineDir, 'schema.json');
    if (!(await exists(schemaPath))) {
      continue;
    }

    let validate;
    try {
      const schema = await readJson(schemaPath);
      if (!hasCanonicalSkillEnum(schema)) {
        errors.push(
          `Engine "${engineId}" schema.json must enforce the canonical skillTag enum. Allowed skillTag values: [${ALLOWED_SKILLS_TEXT}]`
        );
      }
      validate = ajv.compile(schema);
    } catch (err) {
      errors.push(`Engine "${engineId}" has invalid schema.json: ${err.message}`);
      continue;
    }

    if (!Array.isArray(engine.scenarios) || engine.scenarios.length === 0) {
      errors.push(`Engine "${engineId}" in manifest.json must list at least one scenario.`);
      continue;
    }

    for (const entry of engine.scenarios) {
      for (const field of ['id', 'title', 'ageRange', 'skillTag', 'path']) {
        if (typeof entry[field] !== 'string' || entry[field].trim().length === 0) {
          errors.push(`Manifest entry in "${engineId}" is missing required string field "${field}".`);
        }
      }

      if (entry.skillTag && !ALLOWED_SKILL_SET.has(entry.skillTag)) {
        errors.push(
          `Invalid skillTag "${entry.skillTag}" in manifest.json for "${engineId}/${entry.id}". Allowed skillTag values: [${ALLOWED_SKILLS_TEXT}]`
        );
      }

      if (!entry.path) continue;
      const scenarioFullPath = path.resolve(ROOT, entry.path);
      manifestScenarioPaths.add(scenarioFullPath);

      if (!(await exists(scenarioFullPath))) {
        errors.push(`Broken manifest link for "${engineId}/${entry.id}": ${entry.path} does not exist.`);
        continue;
      }

      let scenarioData;
      try {
        scenarioData = await readJson(scenarioFullPath);
      } catch (err) {
        errors.push(`Invalid JSON in ${entry.path}: ${err.message}`);
        continue;
      }

      if (!ALLOWED_SKILL_SET.has(scenarioData.skillTag)) {
        errors.push(
          `Invalid skillTag "${scenarioData.skillTag}" in ${entry.path}. Allowed skillTag values: [${ALLOWED_SKILLS_TEXT}]`
        );
      }

      const valid = validate(scenarioData);
      if (!valid) {
        const details = ajv.errorsText(validate.errors, { separator: '; ' });
        errors.push(`Schema validation failed for ${entry.path}: ${details}`);
      } else {
        validatedScenarios += 1;
      }

      if (scenarioData.id !== entry.id) {
        errors.push(`ID mismatch in ${entry.path}: manifest has "${entry.id}", file has "${scenarioData.id}".`);
      }
      if (scenarioData.engine !== engineId) {
        errors.push(`Engine mismatch in ${entry.path}: manifest has "${engineId}", file has "${scenarioData.engine}".`);
      }
      if (scenarioData.skillTag !== entry.skillTag) {
        errors.push(
          `skillTag mismatch in ${entry.path}: manifest has "${entry.skillTag}", file has "${scenarioData.skillTag}".`
        );
      }
    }

    // Ensure no scenario JSON files on disk were forgotten in manifest.json
    const scenarioDir = path.join(ROOT, 'scenarios', engineId);
    if (await exists(scenarioDir)) {
      const files = await readdir(scenarioDir);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const full = path.join(scenarioDir, file);
        if (!manifestScenarioPaths.has(full)) {
          errors.push(`Unlisted scenario file on disk (missing from manifest.json): scenarios/${engineId}/${file}`);
        }
      }
    }
  }

  if (errors.length > 0) {
    console.error(`Validation failed with ${errors.length} error(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[validate] PASS — ${manifest.engines.length} engine(s), ${validatedScenarios} scenario(s), and ${CANONICAL_SKILL_TAGS.length} canonical skillTag rules verified with zero errors.`
  );
}

main().catch((err) => {
  console.error('[validate] Unexpected error:', err);
  process.exit(1);
});
