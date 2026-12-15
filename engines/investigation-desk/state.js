/**
 * Headless deterministic state engine for "investigation-desk".
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 */

function resolveSeed(seedOrRng, fallback = 1) {
  if (typeof seedOrRng === 'object' && seedOrRng !== null && 'seed' in seedOrRng) {
    return seedOrRng.seed;
  }
  if (seedOrRng !== undefined && seedOrRng !== null && seedOrRng !== '') {
    return seedOrRng;
  }
  return fallback;
}

function countCorrect(results) {
  return results.reduce((acc, r) => acc + (r && r.isCorrect ? 1 : 0), 0);
}

function countCompleted(results) {
  return results.reduce((acc, r) => acc + (r ? 1 : 0), 0);
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const referenceDocs = (scenario.referenceDocs || []).map((doc) => ({
    id: doc.id,
    title: doc.title,
    sections: (doc.sections || []).map((sec) => ({
      heading: sec.heading,
      items: [...(sec.items || [])]
    }))
  }));

  const cases = (scenario.cases || []).map((c) => ({
    id: c.id,
    title: c.title,
    subtitle: c.subtitle,
    fields: (c.fields || []).map((f) => ({ label: f.label, value: f.value })),
    correctVerdict: c.correctVerdict,
    flagReasons: (c.flagReasons || []).map((r) => ({ id: r.id, label: r.label })),
    correctReasonId: c.correctReasonId || null,
    explanation: c.explanation
  }));

  const totalCases = cases.length;
  const passingScore = Math.min(totalCases, Math.max(1, Number(scenario.passingScore) || totalCases));

  return {
    engine: 'investigation-desk',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    status: 'playing',
    phase: 'reviewing',
    deskTitle: scenario.deskTitle || scenario.title,
    roleBriefing: scenario.roleBriefing || '',
    referenceDocs,
    cases,
    totalCases,
    passingScore,
    currentCaseIndex: 0,
    activeTabId: referenceDocs[0] ? referenceDocs[0].id : null,
    results: Array.from({ length: totalCases }, () => null),
    draftVerdict: null,
    draftReasonId: null,
    bookmarkedItems: [],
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

  if (state.phase === 'feedback') {
    return [{ type: 'NEXT_CASE' }];
  }

  if (state.phase === 'reviewing') {
    const currentCase = state.cases[state.currentCaseIndex];
    if (!currentCase) return [];
    const actions = [{ type: 'SUBMIT_VERDICT', verdict: 'approve', reasonId: null }];
    for (const reason of currentCase.flagReasons) {
      actions.push({ type: 'SUBMIT_VERDICT', verdict: 'flag', reasonId: reason.id });
    }
    return actions;
  }

  return [];
}

/**
 * Applies a pure deterministic state transition.
 * Supports: SELECT_TAB, TOGGLE_BOOKMARK, SELECT_DRAFT_VERDICT, SELECT_DRAFT_REASON,
 *           SUBMIT_VERDICT, NEXT_CASE, REVIEW_CASE, TOGGLE_HINT.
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

  if (action.type === 'SELECT_TAB') {
    const exists = state.referenceDocs.some((doc) => doc.id === action.tabId);
    if (!exists) return state;
    return { ...state, activeTabId: action.tabId };
  }

  if (action.type === 'TOGGLE_BOOKMARK') {
    if (typeof action.itemKey !== 'string' || !action.itemKey) return state;
    const exists = state.bookmarkedItems.includes(action.itemKey);
    const nextBookmarks = exists
      ? state.bookmarkedItems.filter((k) => k !== action.itemKey)
      : [...state.bookmarkedItems, action.itemKey];
    return { ...state, bookmarkedItems: nextBookmarks };
  }

  if (action.type === 'REVIEW_CASE') {
    const idx = Number(action.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= state.totalCases) return state;
    const existingResult = state.results[idx];
    const nextPhase =
      state.status !== 'playing'
        ? 'complete'
        : existingResult
          ? 'feedback'
          : 'reviewing';
    return {
      ...state,
      currentCaseIndex: idx,
      phase: nextPhase,
      draftVerdict: existingResult ? existingResult.verdict : null,
      draftReasonId: existingResult ? existingResult.reasonId : null
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'SELECT_DRAFT_VERDICT') {
    if (state.phase !== 'reviewing') return state;
    if (action.verdict !== 'approve' && action.verdict !== 'flag') return state;
    return {
      ...state,
      draftVerdict: action.verdict,
      draftReasonId: action.verdict === 'approve' ? null : state.draftReasonId
    };
  }

  if (action.type === 'SELECT_DRAFT_REASON') {
    if (state.phase !== 'reviewing') return state;
    const currentCase = state.cases[state.currentCaseIndex];
    if (!currentCase) return state;
    const valid = currentCase.flagReasons.some((r) => r.id === action.reasonId);
    if (!valid) return state;
    return {
      ...state,
      draftVerdict: 'flag',
      draftReasonId: action.reasonId
    };
  }

  if (action.type === 'SUBMIT_VERDICT') {
    if (state.phase !== 'reviewing') return state;
    const currentCase = state.cases[state.currentCaseIndex];
    if (!currentCase) return state;

    const verdict = action.verdict;
    if (verdict !== 'approve' && verdict !== 'flag') {
      return state;
    }

    let reasonId = null;
    if (verdict === 'flag') {
      const validReason = currentCase.flagReasons.some((r) => r.id === action.reasonId);
      if (!validReason) {
        return state;
      }
      reasonId = action.reasonId;
    }

    const isCorrect =
      verdict === currentCase.correctVerdict &&
      (verdict === 'approve' || reasonId === currentCase.correctReasonId);

    const nextResults = [...state.results];
    nextResults[state.currentCaseIndex] = {
      caseId: currentCase.id,
      verdict,
      reasonId,
      isCorrect
    };

    return {
      ...state,
      results: nextResults,
      phase: 'feedback',
      draftVerdict: verdict,
      draftReasonId: reasonId,
      moves: state.moves + 1
    };
  }

  if (action.type === 'NEXT_CASE') {
    if (state.phase !== 'feedback') return state;

    // Find next uncompleted case, or finish if all cases are done
    const nextIndex = state.results.findIndex((r, idx) => r === null && idx > state.currentCaseIndex);
    const fallbackUncompleted = nextIndex !== -1 ? nextIndex : state.results.findIndex((r) => r === null);

    if (fallbackUncompleted !== -1) {
      return {
        ...state,
        currentCaseIndex: fallbackUncompleted,
        phase: 'reviewing',
        draftVerdict: null,
        draftReasonId: null
      };
    }

    const correctCount = countCorrect(state.results);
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
      phase: 'reviewing',
      won: false,
      lost: false,
      correctCount: 0,
      completedCount: 0,
      totalCases: 0,
      passingScore: 0,
      moves: 0
    };
  }

  return {
    status: state.status,
    phase: state.phase,
    won: state.status === 'won',
    lost: state.status === 'lost',
    correctCount: countCorrect(state.results),
    completedCount: countCompleted(state.results),
    totalCases: state.totalCases,
    passingScore: state.passingScore,
    moves: state.moves
  };
}

/**
 * Forces win/loss outcome for Debug Drawer testing (fills ground-truth verdicts on 'won').
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;

  if (outcome === 'won') {
    const solvedResults = state.cases.map((c) => ({
      caseId: c.id,
      verdict: c.correctVerdict,
      reasonId: c.correctVerdict === 'flag' ? c.correctReasonId : null,
      isCorrect: true
    }));
    return {
      ...state,
      results: solvedResults,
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
