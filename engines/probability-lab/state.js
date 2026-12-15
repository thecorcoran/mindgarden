/**
 * Headless deterministic state engine for "probability-lab".
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 * Uses /shared/rng.js for 100% reproducible seeded sampling.
 */

import { createRng, normalizeSeed } from '../../shared/rng.js';

const DEFAULT_BAR_COLORS = ['#2563eb', '#0f766e', '#d97706', '#7c3aed', '#0284c7'];

function safePositive(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function safeNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : fallback;
}

function resolveSeed(seedOrRng, fallback = 1) {
  if (typeof seedOrRng === 'object' && seedOrRng !== null && 'seed' in seedOrRng) {
    return normalizeSeed(seedOrRng.seed);
  }
  if (seedOrRng !== undefined && seedOrRng !== null && seedOrRng !== '') {
    return normalizeSeed(seedOrRng);
  }
  return normalizeSeed(fallback);
}

function computeObservedStats(distribution, countsMap) {
  let total = 0;
  for (const item of distribution) {
    total += safeNonNegativeInt(countsMap[item.label], 0);
  }

  const totalWeight = distribution.reduce((sum, item) => sum + safePositive(item.weight, 0), 0);

  return distribution.map((item, idx) => {
    const count = safeNonNegativeInt(countsMap[item.label], 0);
    const percent = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
    const truePercent =
      totalWeight > 0 ? Math.round((safePositive(item.weight, 0) / totalWeight) * 1000) / 10 : 0;
    return {
      label: item.label,
      color: item.color || DEFAULT_BAR_COLORS[idx % DEFAULT_BAR_COLORS.length],
      count,
      percent: Number.isFinite(percent) ? percent : 0,
      truePercent: Number.isFinite(truePercent) ? truePercent : 0
    };
  });
}

function buildInitialCounts(round) {
  const counts = {};
  for (const item of round.distribution) {
    counts[item.label] = 0;
  }
  if (Array.isArray(round.priorChartData)) {
    for (const prior of round.priorChartData) {
      if (prior && typeof prior.label === 'string' && prior.label in counts) {
        counts[prior.label] += safeNonNegativeInt(prior.count, 0);
      }
    }
  }
  return counts;
}

function drawFromDistribution(distribution, batchSize, rng) {
  const totalWeight = distribution.reduce((sum, item) => sum + safePositive(item.weight, 0), 0);
  if (totalWeight <= 0 || distribution.length === 0) {
    return [];
  }

  const draws = [];
  for (let i = 0; i < batchSize; i += 1) {
    const target = rng.next() * totalWeight;
    let cumulative = 0;
    let chosen = distribution[distribution.length - 1].label;
    for (const item of distribution) {
      cumulative += safePositive(item.weight, 0);
      if (target < cumulative) {
        chosen = item.label;
        break;
      }
    }
    draws.push(chosen);
  }
  return draws;
}

function countCorrect(results) {
  return results.reduce((acc, r) => acc + (r && r.isCorrect ? 1 : 0), 0);
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const rounds = (scenario.rounds || []).map((r) => ({
    id: r.id,
    title: r.title,
    prompt: r.prompt,
    distribution: (r.distribution || []).map((d, idx) => ({
      label: d.label,
      weight: safePositive(d.weight, 1),
      color: d.color || DEFAULT_BAR_COLORS[idx % DEFAULT_BAR_COLORS.length]
    })),
    priorChartData: Array.isArray(r.priorChartData)
      ? r.priorChartData.map((p) => ({ label: p.label, count: safeNonNegativeInt(p.count, 0) }))
      : [],
    sampleBatchSize: Math.max(1, safeNonNegativeInt(r.sampleBatchSize, 10)),
    maxBatches: Math.max(1, safeNonNegativeInt(r.maxBatches, 3)),
    options: (r.options || []).map((o) => ({ id: o.id, label: o.label, detail: o.detail })),
    correctOptionId: r.correctOptionId,
    explanation: r.explanation
  }));

  const totalRounds = rounds.length;
  const passingScore = Math.min(
    totalRounds,
    Math.max(1, safeNonNegativeInt(scenario.passingScore, totalRounds))
  );

  const firstCounts = rounds[0] ? buildInitialCounts(rounds[0]) : {};
  const firstStats = rounds[0] ? computeObservedStats(rounds[0].distribution, firstCounts) : [];
  const firstTotal = firstStats.reduce((sum, s) => sum + s.count, 0);

  return {
    engine: 'probability-lab',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    status: 'playing',
    phase: 'sampling',
    labTitle: scenario.labTitle || scenario.title,
    briefing: scenario.briefing || scenario.description || '',
    rounds,
    totalRounds,
    passingScore,
    currentRoundIndex: 0,
    batchesDrawn: 0,
    observedCounts: firstCounts,
    observedStats: firstStats,
    totalObserved: firstTotal,
    roundResults: Array.from({ length: totalRounds }, () => null),
    showHint: false,
    moves: 0
  };
}

/**
 * Returns deterministic available actions for bots, automated QA, and Debug Step.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status !== 'playing') return [];
  const round = state.rounds[state.currentRoundIndex];
  if (!round) return [];

  if (state.phase === 'feedback') {
    return [{ type: 'NEXT_ROUND' }];
  }

  if (state.phase === 'sampling') {
    const actions = [];
    if (state.batchesDrawn < round.maxBatches) {
      actions.push({ type: 'DRAW_SAMPLE_BATCH' });
    }
    for (const opt of round.options) {
      actions.push({ type: 'SUBMIT_CHOICE', optionId: opt.id });
    }
    return actions;
  }

  return [];
}

/**
 * Applies a pure deterministic state transition.
 * Supports: DRAW_SAMPLE_BATCH, SUBMIT_CHOICE, NEXT_ROUND, TOGGLE_HINT.
 * @param {object} state
 * @param {object} action
 */
export function applyAction(state, action) {
  if (!state || !action || typeof action.type !== 'string') {
    return state;
  }

  if (action.type === 'TOGGLE_HINT') {
    return { ...state, showHint: !state.showHint };
  }

  if (state.status !== 'playing') {
    return state;
  }

  const idx = state.currentRoundIndex;
  const round = state.rounds[idx];
  if (!round) return state;

  if (action.type === 'DRAW_SAMPLE_BATCH') {
    if (state.phase !== 'sampling') return state;
    if (state.batchesDrawn >= round.maxBatches) return state;

    const batchNumber = state.batchesDrawn + 1;
    const batchRng = createRng(`${state.seed}:${round.id}:batch-${batchNumber}`);
    const draws = drawFromDistribution(round.distribution, round.sampleBatchSize, batchRng);

    const nextCounts = { ...state.observedCounts };
    for (const label of draws) {
      nextCounts[label] = safeNonNegativeInt(nextCounts[label], 0) + 1;
    }

    const nextStats = computeObservedStats(round.distribution, nextCounts);
    const nextTotal = nextStats.reduce((sum, s) => sum + s.count, 0);

    return {
      ...state,
      batchesDrawn: batchNumber,
      observedCounts: nextCounts,
      observedStats: nextStats,
      totalObserved: nextTotal,
      moves: state.moves + 1
    };
  }

  if (action.type === 'SUBMIT_CHOICE') {
    if (state.phase !== 'sampling') return state;
    const validOption = round.options.some((o) => o.id === action.optionId);
    if (!validOption) return state;

    const isCorrect = action.optionId === round.correctOptionId;
    const nextResults = [...state.roundResults];
    nextResults[idx] = {
      roundId: round.id,
      optionId: action.optionId,
      isCorrect,
      batchesUsed: state.batchesDrawn,
      totalObserved: state.totalObserved
    };

    return {
      ...state,
      roundResults: nextResults,
      phase: 'feedback',
      moves: state.moves + 1
    };
  }

  if (action.type === 'NEXT_ROUND') {
    if (state.phase !== 'feedback') return state;
    const nextIdx = idx + 1;

    if (nextIdx < state.totalRounds) {
      const nextRound = state.rounds[nextIdx];
      const nextCounts = buildInitialCounts(nextRound);
      const nextStats = computeObservedStats(nextRound.distribution, nextCounts);
      const nextTotal = nextStats.reduce((sum, s) => sum + s.count, 0);

      return {
        ...state,
        currentRoundIndex: nextIdx,
        phase: 'sampling',
        batchesDrawn: 0,
        observedCounts: nextCounts,
        observedStats: nextStats,
        totalObserved: nextTotal
      };
    }

    const correctCount = countCorrect(state.roundResults);
    const won = correctCount >= state.passingScore;
    return {
      ...state,
      phase: 'complete',
      status: won ? 'won' : 'lost'
    };
  }

  return state;
}

/**
 * Returns a structured outcome summary for automated QA and UI.
 * @param {object} state
 */
export function getOutcome(state) {
  if (!state) {
    return {
      status: 'playing',
      phase: 'sampling',
      won: false,
      lost: false,
      correctCount: 0,
      totalRounds: 0,
      passingScore: 0,
      moves: 0
    };
  }

  return {
    status: state.status,
    phase: state.phase,
    won: state.status === 'won',
    lost: state.status === 'lost',
    correctCount: countCorrect(state.roundResults),
    totalRounds: state.totalRounds,
    passingScore: state.passingScore,
    moves: state.moves
  };
}

/**
 * Forces win/loss outcome for Debug Drawer testing.
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;
  if (outcome === 'won') {
    const solvedResults = state.rounds.map((r) => ({
      roundId: r.id,
      optionId: r.correctOptionId,
      isCorrect: true,
      batchesUsed: 1,
      totalObserved: r.sampleBatchSize
    }));
    return {
      ...state,
      roundResults: solvedResults,
      phase: 'complete',
      status: 'won'
    };
  }
  return {
    ...state,
    phase: 'complete',
    status: 'lost'
  };
}
