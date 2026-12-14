/**
 * Headless deterministic state engine for "number-balance".
 * Pure JavaScript — zero DOM, Canvas, or browser API imports.
 */

function sumWeights(tokens) {
  return tokens.reduce((acc, token) => acc + token.value, 0);
}

function computeTotals(fixedLeftWeights, leftPan, rightPan) {
  const fixedSum = fixedLeftWeights.reduce((acc, v) => acc + v, 0);
  const leftTotal = fixedSum + sumWeights(leftPan);
  const rightTotal = sumWeights(rightPan);
  return { leftTotal, rightTotal };
}

function evaluateStatus(fixedLeftWeights, leftPan, rightPan) {
  const { leftTotal, rightTotal } = computeTotals(fixedLeftWeights, leftPan, rightPan);
  const hasPlacedWeight = leftPan.length > 0 || rightPan.length > 0;
  return hasPlacedWeight && leftTotal === rightTotal ? 'won' : 'playing';
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seeded RNG.
 * @param {object} scenario
 * @param {{ seed: number, shuffle: <T>(arr: readonly T[]) => T[] }} rng
 */
export function createInitialState(scenario, rng) {
  const tokens = scenario.availableWeights.map((value, index) => ({
    id: `w-${index + 1}`,
    value
  }));

  const shuffledTray = rng ? rng.shuffle(tokens) : tokens;
  const fixedLeftWeights = [...scenario.fixedLeftWeights];
  const { leftTotal, rightTotal } = computeTotals(fixedLeftWeights, [], []);

  return {
    engine: 'number-balance',
    scenarioId: scenario.id,
    seed: rng ? rng.seed : scenario.defaultSeed ?? 1,
    status: 'playing',
    allowLeftPan: Boolean(scenario.allowLeftPan),
    activePan: 'right',
    fixedLeftWeights,
    leftPan: [],
    rightPan: [],
    tray: shuffledTray,
    leftTotal,
    rightTotal,
    moves: 0,
    showHint: false,
    history: []
  };
}

function snapshotBoard(state) {
  return {
    leftPan: state.leftPan.map((t) => ({ ...t })),
    rightPan: state.rightPan.map((t) => ({ ...t })),
    tray: state.tray.map((t) => ({ ...t })),
    moves: state.moves
  };
}

/**
 * Applies a pure state transition and returns the next state.
 * @param {object} state
 * @param {object} action
 */
export function applyAction(state, action) {
  if (!action || typeof action.type !== 'string') {
    return state;
  }

  if (action.type === 'SELECT_PAN') {
    if (!state.allowLeftPan) return state;
    const nextPan = action.pan === 'left' ? 'left' : 'right';
    return { ...state, activePan: nextPan };
  }

  if (action.type === 'TOGGLE_HINT') {
    return { ...state, showHint: !state.showHint };
  }

  if (action.type === 'UNDO') {
    if (state.history.length === 0) return state;
    const prev = state.history[state.history.length - 1];
    const nextHistory = state.history.slice(0, -1);
    const { leftTotal, rightTotal } = computeTotals(
      state.fixedLeftWeights,
      prev.leftPan,
      prev.rightPan
    );
    return {
      ...state,
      leftPan: prev.leftPan,
      rightPan: prev.rightPan,
      tray: prev.tray,
      leftTotal,
      rightTotal,
      moves: prev.moves,
      status: evaluateStatus(state.fixedLeftWeights, prev.leftPan, prev.rightPan),
      history: nextHistory
    };
  }

  if (action.type === 'CLEAR') {
    if (state.leftPan.length === 0 && state.rightPan.length === 0) return state;
    const returned = [...state.tray, ...state.leftPan, ...state.rightPan];
    const { leftTotal, rightTotal } = computeTotals(state.fixedLeftWeights, [], []);
    return {
      ...state,
      leftPan: [],
      rightPan: [],
      tray: returned,
      leftTotal,
      rightTotal,
      moves: state.moves + 1,
      status: 'playing',
      history: [...state.history, snapshotBoard(state)]
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'PLACE_WEIGHT') {
    const tokenIndex = state.tray.findIndex((t) => t.id === action.tokenId);
    if (tokenIndex === -1) return state;

    const targetPan =
      action.pan === 'left' && state.allowLeftPan ? 'left' : 'right';
    const token = state.tray[tokenIndex];
    const nextTray = [
      ...state.tray.slice(0, tokenIndex),
      ...state.tray.slice(tokenIndex + 1)
    ];
    const nextLeftPan = targetPan === 'left' ? [...state.leftPan, token] : [...state.leftPan];
    const nextRightPan = targetPan === 'right' ? [...state.rightPan, token] : [...state.rightPan];
    const { leftTotal, rightTotal } = computeTotals(
      state.fixedLeftWeights,
      nextLeftPan,
      nextRightPan
    );

    return {
      ...state,
      leftPan: nextLeftPan,
      rightPan: nextRightPan,
      tray: nextTray,
      leftTotal,
      rightTotal,
      moves: state.moves + 1,
      status: evaluateStatus(state.fixedLeftWeights, nextLeftPan, nextRightPan),
      history: [...state.history, snapshotBoard(state)]
    };
  }

  if (action.type === 'REMOVE_WEIGHT') {
    const panName = action.pan === 'left' ? 'left' : 'right';
    const sourcePan = panName === 'left' ? state.leftPan : state.rightPan;
    const tokenIndex = sourcePan.findIndex((t) => t.id === action.tokenId);
    if (tokenIndex === -1) return state;

    const token = sourcePan[tokenIndex];
    const updatedSource = [
      ...sourcePan.slice(0, tokenIndex),
      ...sourcePan.slice(tokenIndex + 1)
    ];
    const nextLeftPan = panName === 'left' ? updatedSource : [...state.leftPan];
    const nextRightPan = panName === 'right' ? updatedSource : [...state.rightPan];
    const nextTray = [...state.tray, token];
    const { leftTotal, rightTotal } = computeTotals(
      state.fixedLeftWeights,
      nextLeftPan,
      nextRightPan
    );

    return {
      ...state,
      leftPan: nextLeftPan,
      rightPan: nextRightPan,
      tray: nextTray,
      leftTotal,
      rightTotal,
      moves: state.moves + 1,
      status: evaluateStatus(state.fixedLeftWeights, nextLeftPan, nextRightPan),
      history: [...state.history, snapshotBoard(state)]
    };
  }

  return state;
}

/**
 * Returns deterministic available actions for bots, automated QA, and Debug Step.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status !== 'playing') return [];
  const actions = [];
  for (const token of state.tray) {
    actions.push({ type: 'PLACE_WEIGHT', tokenId: token.id, pan: 'right' });
    if (state.allowLeftPan) {
      actions.push({ type: 'PLACE_WEIGHT', tokenId: token.id, pan: 'left' });
    }
  }
  for (const token of state.rightPan) {
    actions.push({ type: 'REMOVE_WEIGHT', tokenId: token.id, pan: 'right' });
  }
  for (const token of state.leftPan) {
    actions.push({ type: 'REMOVE_WEIGHT', tokenId: token.id, pan: 'left' });
  }
  return actions;
}

/**
 * Forces win/loss outcome for Debug Drawer testing.
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;
  return { ...state, status: outcome };
}
