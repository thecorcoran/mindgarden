/**
 * Headless deterministic state engine for "starlight-grid".
 * Pure JavaScript — zero DOM, Canvas, or browser API imports.
 */

function cloneGrid(grid) {
  return grid.map((row) => [...row]);
}

function getAffectedCoords(row, col, rows, cols, pattern) {
  const deltas =
    pattern === 'x'
      ? [
          [0, 0],
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1]
        ]
      : [
          [0, 0],
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1]
        ];

  const coords = [];
  for (const [dr, dc] of deltas) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
      coords.push([nr, nc]);
    }
  }
  return coords;
}

function toggleGrid(grid, row, col, pattern) {
  const rows = grid.length;
  const cols = grid[0].length;
  const next = cloneGrid(grid);
  for (const [r, c] of getAffectedCoords(row, col, rows, cols, pattern)) {
    next[r][c] = next[r][c] === 1 ? 0 : 1;
  }
  return next;
}

function isAllLit(grid) {
  for (const row of grid) {
    for (const cell of row) {
      if (cell !== 1) return false;
    }
  }
  return true;
}

function countLit(grid) {
  let count = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell === 1) count += 1;
    }
  }
  return count;
}

/**
 * Creates a guaranteed-solvable initial board by scrambling an all-lit grid
 * with distinct deterministic moves from the seeded RNG.
 * @param {object} scenario
 * @param {{ seed: number, shuffle: <T>(arr: readonly T[]) => T[] }} rng
 */
export function createInitialState(scenario, rng) {
  const { rows, cols, togglePattern, scrambleSteps } = scenario;
  let grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => 1));

  const allCoords = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      allCoords.push({ row: r, col: c });
    }
  }

  const shuffled = rng ? rng.shuffle(allCoords) : allCoords;
  const stepCount = Math.min(scrambleSteps, allCoords.length);
  const scrambleMoves = shuffled.slice(0, stepCount);

  for (const move of scrambleMoves) {
    grid = toggleGrid(grid, move.row, move.col, togglePattern);
  }

  // Edge case guard: if a symmetric scramble returned to all-lit, toggle one extra cell
  if (isAllLit(grid)) {
    const fallback = shuffled[0];
    grid = toggleGrid(grid, fallback.row, fallback.col, togglePattern);
    scrambleMoves.push(fallback);
  }

  return {
    engine: 'starlight-grid',
    scenarioId: scenario.id,
    seed: rng ? rng.seed : scenario.defaultSeed ?? 1,
    status: 'playing',
    rows,
    cols,
    togglePattern,
    grid,
    litCount: countLit(grid),
    totalCells: rows * cols,
    moves: 0,
    showHint: false,
    scrambleMoves,
    history: []
  };
}

/**
 * Applies a pure state transition.
 * @param {object} state
 * @param {object} action
 */
export function applyAction(state, action) {
  if (!action || typeof action.type !== 'string') {
    return state;
  }

  if (action.type === 'TOGGLE_HINT') {
    return { ...state, showHint: !state.showHint };
  }

  if (action.type === 'UNDO') {
    if (state.history.length === 0) return state;
    const prev = state.history[state.history.length - 1];
    const nextHistory = state.history.slice(0, -1);
    const nextGrid = cloneGrid(prev.grid);
    return {
      ...state,
      grid: nextGrid,
      litCount: countLit(nextGrid),
      moves: prev.moves,
      status: isAllLit(nextGrid) ? 'won' : 'playing',
      history: nextHistory
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'TOGGLE_CELL') {
    const { row, col } = action;
    if (
      typeof row !== 'number' ||
      typeof col !== 'number' ||
      row < 0 ||
      row >= state.rows ||
      col < 0 ||
      col >= state.cols
    ) {
      return state;
    }

    const nextGrid = toggleGrid(state.grid, row, col, state.togglePattern);
    const won = isAllLit(nextGrid);

    return {
      ...state,
      grid: nextGrid,
      litCount: countLit(nextGrid),
      moves: state.moves + 1,
      status: won ? 'won' : 'playing',
      history: [...state.history, { grid: cloneGrid(state.grid), moves: state.moves }]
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
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      actions.push({ type: 'TOGGLE_CELL', row: r, col: c });
    }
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
