/**
 * Safe localStorage wrapper for calm, guilt-free progress and completion badges.
 * Never tracks streaks, countdowns, or manipulative retention metrics.
 * Falls back cleanly to in-memory storage if localStorage is unavailable.
 */

const STORAGE_KEY = 'guilt_free_games_progress_v1';
const THEME_KEY = 'guilt_free_games_theme_v1';

const memoryFallback = new Map();

function getStorageBackend() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probeKey = '__gfg_probe__';
      window.localStorage.setItem(probeKey, '1');
      window.localStorage.removeItem(probeKey);
      return window.localStorage;
    }
  } catch {
    // Private browsing or restricted storage environment
  }
  return null;
}

function readRaw(key) {
  const backend = getStorageBackend();
  if (backend) {
    try {
      return backend.getItem(key);
    } catch {
      return memoryFallback.get(key) ?? null;
    }
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key, value) {
  const backend = getStorageBackend();
  if (backend) {
    try {
      backend.setItem(key, value);
      return;
    } catch {
      // Quota exceeded or storage blocked; fall back to memory
    }
  }
  memoryFallback.set(key, value);
}

function makeScenarioKey(engineId, scenarioId) {
  return `${engineId}:${scenarioId}`;
}

/**
 * Returns the full progress map keyed by "<engineId>:<scenarioId>".
 * @returns {Record<string, {completed: boolean, completions: number, bestMoves: number|null, badge: string, lastCompletedAt: string|null}>}
 */
export function getAllProgress() {
  const raw = readRaw(STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Returns progress for a single scenario.
 * @param {string} engineId
 * @param {string} scenarioId
 */
export function getScenarioProgress(engineId, scenarioId) {
  const all = getAllProgress();
  return all[makeScenarioKey(engineId, scenarioId)] ?? null;
}

/**
 * Records a completed puzzle without any streak or pressure mechanics.
 * @param {string} engineId
 * @param {string} scenarioId
 * @param {{moves?: number, badge?: string}} [summary]
 */
export function recordCompletion(engineId, scenarioId, summary = {}) {
  const all = getAllProgress();
  const key = makeScenarioKey(engineId, scenarioId);
  const existing = all[key] ?? {
    completed: false,
    completions: 0,
    bestMoves: null,
    badge: summary.badge ?? 'Solved',
    lastCompletedAt: null
  };

  const moves = typeof summary.moves === 'number' && Number.isFinite(summary.moves)
    ? summary.moves
    : null;

  const bestMoves =
    moves === null
      ? existing.bestMoves
      : existing.bestMoves === null
        ? moves
        : Math.min(existing.bestMoves, moves);

  const updated = {
    completed: true,
    completions: existing.completions + 1,
    bestMoves,
    badge: summary.badge ?? existing.badge ?? 'Solved',
    lastCompletedAt: new Date().toISOString()
  };

  all[key] = updated;
  writeRaw(STORAGE_KEY, JSON.stringify(all));
  return updated;
}

/**
 * Returns the total number of distinct scenarios completed.
 * @returns {number}
 */
export function getCompletedCount() {
  const all = getAllProgress();
  return Object.values(all).filter((entry) => entry && entry.completed).length;
}

/**
 * Clears all saved progress.
 */
export function clearProgress() {
  writeRaw(STORAGE_KEY, JSON.stringify({}));
}

/**
 * Serializes current progress as a portable JSON payload for moving between devices.
 * @returns {string}
 */
export function exportProgressJson() {
  const payload = {
    app: 'MindGarden',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    progress: getAllProgress()
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and imports a portable MindGarden progress JSON string into storage.
 * Accepts either the wrapped `{ progress: { ... } }` format or a raw progress map.
 * @param {string} rawJson
 * @returns {{ ok: boolean, count?: number, error?: string }}
 */
export function importProgressJson(rawJson) {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: 'Please provide a valid JSON progress file.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Could not parse JSON — check that the file is a valid MindGarden export.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Unexpected file structure.' };
  }

  const sourceMap =
    parsed.progress && typeof parsed.progress === 'object' && !Array.isArray(parsed.progress)
      ? parsed.progress
      : parsed;

  const sanitized = {};
  let importedCount = 0;

  for (const [key, entry] of Object.entries(sourceMap)) {
    if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(key)) continue;
    if (!entry || typeof entry !== 'object') continue;
    const completed = Boolean(entry.completed);
    const completions =
      typeof entry.completions === 'number' && Number.isFinite(entry.completions) && entry.completions >= 0
        ? Math.trunc(entry.completions)
        : completed
          ? 1
          : 0;
    const bestMoves =
      typeof entry.bestMoves === 'number' && Number.isFinite(entry.bestMoves) && entry.bestMoves >= 0
        ? Math.trunc(entry.bestMoves)
        : null;
    const badge = typeof entry.badge === 'string' && entry.badge.trim() ? entry.badge.trim() : 'Solved';
    const lastCompletedAt =
      typeof entry.lastCompletedAt === 'string' ? entry.lastCompletedAt : null;

    sanitized[key] = {
      completed,
      completions,
      bestMoves,
      badge,
      lastCompletedAt
    };
    if (completed) importedCount += 1;
  }

  writeRaw(STORAGE_KEY, JSON.stringify(sanitized));
  return { ok: true, count: importedCount };
}

/**
 * Reads saved light/dark theme preference ('light' | 'dark' | null).
 */
export function getThemePreference() {
  const value = readRaw(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

/**
 * Persists light/dark theme preference.
 * @param {'light'|'dark'} theme
 */
export function setThemePreference(theme) {
  if (theme === 'light' || theme === 'dark') {
    writeRaw(THEME_KEY, theme);
  }
}
