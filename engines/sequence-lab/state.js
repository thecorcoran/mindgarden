/**
 * Headless deterministic state engine for "sequence-lab" (Function Machine / Rule Discovery).
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports. No eval().
 */

function safeNum(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function resolveSeed(seedOrRng, fallback = 1) {
  if (typeof seedOrRng === 'object' && seedOrRng !== null && 'seed' in seedOrRng) {
    return seedOrRng.seed;
  }
  if (seedOrRng !== undefined && seedOrRng !== null && seedOrRng !== '') {
    return seedOrRng;
  }
  return fallback;
}

/**
 * Pure deterministic rule evaluator supporting all canonical sequence-lab rule types.
 * Zero eval(), guarded against NaN, divide-by-zero, and overflow.
 * @param {string} ruleType
 * @param {object} ruleParams
 * @param {number} input
 * @returns {number}
 */
export function evaluateRule(ruleType, ruleParams = {}, input = 0) {
  const x = safeNum(input, 0);
  const params = ruleParams && typeof ruleParams === 'object' ? ruleParams : {};

  switch (ruleType) {
    case 'linear': {
      const a = safeNum(params.a, 1);
      const b = safeNum(params.b, 0);
      return a * x + b;
    }

    case 'quadratic': {
      const a = safeNum(params.a, 1);
      const b = safeNum(params.b, 0);
      const c = safeNum(params.c, 0);
      return a * x * x + b * x + c;
    }

    case 'modulo': {
      const a = safeNum(params.a, 1);
      const b = safeNum(params.b, 0);
      const rawM = Math.trunc(safeNum(params.m, 12));
      const m = rawM > 0 ? rawM : 12;
      const offset = safeNum(params.offset, 0);
      const val = a * x + b;
      return (((val % m) + m) % m) + offset;
    }

    case 'fibonacci_offset': {
      const n = Math.max(0, Math.min(60, Math.trunc(x)));
      const f1 = safeNum(params.f1, 1);
      const f2 = safeNum(params.f2, 1);
      const offset = safeNum(params.offset, 0);
      if (n === 0) return offset;
      if (n === 1) return f1 + offset;
      if (n === 2) return f2 + offset;
      let prev2 = f1;
      let prev1 = f2;
      for (let i = 3; i <= n; i += 1) {
        const next = prev1 + prev2;
        prev2 = prev1;
        prev1 = next;
      }
      return prev1 + offset;
    }

    case 'triangular': {
      const n = Math.max(0, Math.trunc(x));
      const scale = safeNum(params.scale, 1);
      const offset = safeNum(params.offset, 0);
      return scale * ((n * (n + 1)) / 2) + offset;
    }

    case 'alternating': {
      const intX = Math.trunc(x);
      if (Math.abs(intX) % 2 === 0) {
        const evenA = safeNum(params.evenA, 1);
        const evenB = safeNum(params.evenB, 0);
        return evenA * intX + evenB;
      }
      const oddA = safeNum(params.oddA, 1);
      const oddB = safeNum(params.oddB, 0);
      return oddA * intX + oddB;
    }

    default:
      return x;
  }
}

function createStageProgress(stage) {
  return {
    solved: false,
    probes: [],
    draftAnswers: stage.challenges.map(() => ''),
    wrongIndices: [],
    attempts: 0
  };
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const stages = (scenario.stages || []).map((stage) => ({
    id: stage.id,
    title: stage.title,
    prompt: stage.prompt,
    ruleType: stage.ruleType,
    ruleParams: { ...(stage.ruleParams || {}) },
    examples: (stage.examples || []).map((ex) => ({
      input: safeNum(ex.input, 0),
      output: safeNum(ex.output, 0)
    })),
    probeBudget: Math.max(1, Math.trunc(safeNum(stage.probeBudget, 5))),
    probeMin: Math.trunc(safeNum(stage.probeMin, 0)),
    probeMax: Math.trunc(safeNum(stage.probeMax, 25)),
    challenges: (stage.challenges || []).map((ch) => ({
      input: safeNum(ch.input, 0),
      expectedOutput: safeNum(ch.expectedOutput, 0)
    })),
    ruleExplanation: stage.ruleExplanation || ''
  }));

  return {
    engine: 'sequence-lab',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    status: 'playing',
    labTitle: scenario.labTitle || scenario.title,
    briefing: scenario.briefing || scenario.description || '',
    stages,
    totalStages: stages.length,
    currentStageIndex: 0,
    stageProgress: stages.map((stage) => createStageProgress(stage)),
    probeDraft: '',
    feedbackMessage: 'Inspect the examples, test a probe number, or enter your predictions below.',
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
  const stage = state.stages[state.currentStageIndex];
  const progress = state.stageProgress[state.currentStageIndex];
  if (!stage || !progress) return [];

  if (progress.solved) {
    return [{ type: 'NEXT_STAGE' }];
  }

  const actions = [];
  if (progress.probes.length < stage.probeBudget) {
    const sampleProbe = Math.min(stage.probeMax, Math.max(stage.probeMin, stage.probeMin + progress.probes.length + 1));
    actions.push({ type: 'TEST_PROBE', input: sampleProbe });
  }
  actions.push({
    type: 'SUBMIT_CHALLENGES',
    answers: stage.challenges.map((c) => c.expectedOutput)
  });
  return actions;
}

/**
 * Applies a pure deterministic state transition.
 * Supports: TEST_PROBE, UPDATE_PROBE_DRAFT, UPDATE_CHALLENGE_DRAFT, SUBMIT_CHALLENGES,
 *           NEXT_STAGE, JUMP_STAGE, TOGGLE_HINT.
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

  if (action.type === 'UPDATE_PROBE_DRAFT') {
    return { ...state, probeDraft: String(action.value ?? '') };
  }

  if (action.type === 'JUMP_STAGE') {
    const idx = Number(action.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.totalStages) return state;
    return {
      ...state,
      currentStageIndex: idx,
      probeDraft: '',
      feedbackMessage: state.stageProgress[idx].solved
        ? `Stage ${idx + 1} solved! Review the rule or continue.`
        : `Inspect Stage ${idx + 1} examples and test your hypothesis.`
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  const idx = state.currentStageIndex;
  const stage = state.stages[idx];
  const progress = state.stageProgress[idx];
  if (!stage || !progress) return state;

  if (action.type === 'UPDATE_CHALLENGE_DRAFT') {
    const slot = Number(action.index);
    if (!Number.isInteger(slot) || slot < 0 || slot >= stage.challenges.length) return state;
    const nextProgressList = state.stageProgress.map((p, i) => {
      if (i !== idx) return p;
      const nextDrafts = [...p.draftAnswers];
      nextDrafts[slot] = String(action.value ?? '');
      return {
        ...p,
        draftAnswers: nextDrafts,
        wrongIndices: p.wrongIndices.filter((w) => w !== slot)
      };
    });
    return { ...state, stageProgress: nextProgressList };
  }

  if (action.type === 'TEST_PROBE') {
    if (progress.solved) return state;
    if (progress.probes.length >= stage.probeBudget) {
      return {
        ...state,
        feedbackMessage: 'Probe budget used for this stage — use your observations to predict the challenge outputs!'
      };
    }

    const raw = action.input;
    const parsed = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
      return {
        ...state,
        feedbackMessage: `Enter a whole number between ${stage.probeMin} and ${stage.probeMax}.`
      };
    }

    if (parsed < stage.probeMin || parsed > stage.probeMax) {
      return {
        ...state,
        feedbackMessage: `Probe input must be between ${stage.probeMin} and ${stage.probeMax}.`
      };
    }

    const output = evaluateRule(stage.ruleType, stage.ruleParams, parsed);
    if (!Number.isFinite(output)) return state;

    const nextProgressList = state.stageProgress.map((p, i) =>
      i === idx ? { ...p, probes: [...p.probes, { input: parsed, output }] } : p
    );

    return {
      ...state,
      stageProgress: nextProgressList,
      probeDraft: '',
      moves: state.moves + 1,
      feedbackMessage: `Probe result: input ${parsed} → output ${output}.`
    };
  }

  if (action.type === 'SUBMIT_CHALLENGES') {
    if (progress.solved) return state;
    const rawAnswers = Array.isArray(action.answers) ? action.answers : progress.draftAnswers;
    if (rawAnswers.length !== stage.challenges.length) return state;

    const wrongIndices = [];
    const normalizedDrafts = [];

    for (let i = 0; i < stage.challenges.length; i += 1) {
      const valStr = String(rawAnswers[i] ?? '').trim();
      normalizedDrafts.push(valStr);
      const parsed = valStr === '' ? NaN : Number(valStr);
      const expected = stage.challenges[i].expectedOutput;
      if (!Number.isFinite(parsed) || parsed !== expected) {
        wrongIndices.push(i);
      }
    }

    const solved = wrongIndices.length === 0;
    const nextProgressList = state.stageProgress.map((p, i) =>
      i === idx
        ? {
            ...p,
            solved,
            draftAnswers: normalizedDrafts,
            wrongIndices,
            attempts: p.attempts + 1
          }
        : p
    );

    const allSolved = nextProgressList.every((p) => p.solved);

    return {
      ...state,
      stageProgress: nextProgressList,
      status: allSolved ? 'won' : 'playing',
      moves: state.moves + 1,
      feedbackMessage: solved
        ? allSolved
          ? 'Every stage cracked! All machine rules verified.'
          : `Stage ${idx + 1} cracked! Review the discovered rule and advance to the next stage.`
        : `${wrongIndices.length} prediction${wrongIndices.length === 1 ? '' : 's'} didn't match yet — check the highlighted slot${wrongIndices.length === 1 ? '' : 's'} or test another probe.`
    };
  }

  if (action.type === 'NEXT_STAGE') {
    const nextUnsolved = state.stageProgress.findIndex((p, i) => !p.solved && i > idx);
    const fallbackUnsolved =
      nextUnsolved !== -1 ? nextUnsolved : state.stageProgress.findIndex((p) => !p.solved);

    if (fallbackUnsolved === -1) {
      return { ...state, status: 'won' };
    }

    return {
      ...state,
      currentStageIndex: fallbackUnsolved,
      probeDraft: '',
      feedbackMessage: `Stage ${fallbackUnsolved + 1}: study the new examples and crack the rule.`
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
      won: false,
      lost: false,
      solvedStages: 0,
      totalStages: 0,
      moves: 0
    };
  }

  const solvedStages = state.stageProgress.filter((p) => p.solved).length;
  return {
    status: state.status,
    won: state.status === 'won',
    lost: state.status === 'lost',
    solvedStages,
    totalStages: state.totalStages,
    moves: state.moves
  };
}

/**
 * Forces win/loss outcome for Debug Drawer testing (marks all stages solved on 'won').
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;
  if (outcome === 'won') {
    const solvedProgress = state.stages.map((stage, i) => ({
      ...state.stageProgress[i],
      solved: true,
      draftAnswers: stage.challenges.map((c) => String(c.expectedOutput)),
      wrongIndices: []
    }));
    return {
      ...state,
      stageProgress: solvedProgress,
      status: 'won',
      feedbackMessage: 'All stages solved (debug force-win).'
    };
  }
  return { ...state, status: 'lost' };
}
