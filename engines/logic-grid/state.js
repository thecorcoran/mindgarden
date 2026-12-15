/**
 * Headless deterministic state engine for "logic-grid".
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 */

const SUBGRID_KEYS = Object.freeze(['0-1', '0-2', '1-2']);
const VALID_CELL_VALUES = new Set(['empty', 'no', 'yes']);

function resolveSeed(seedOrRng, fallback = 1) {
  if (typeof seedOrRng === 'object' && seedOrRng !== null && 'seed' in seedOrRng) {
    return seedOrRng.seed;
  }
  if (seedOrRng !== undefined && seedOrRng !== null && seedOrRng !== '') {
    return seedOrRng;
  }
  return fallback;
}

function createEmptyMatrix(size) {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => 'empty'));
}

function cloneGrids(grids) {
  return {
    '0-1': grids['0-1'].map((row) => [...row]),
    '0-2': grids['0-2'].map((row) => [...row]),
    '1-2': grids['1-2'].map((row) => [...row])
  };
}

function cellKey(subgrid, row, col) {
  return `${subgrid}:${row}:${col}`;
}

function parseSolutionIndexTuples(categories, solution) {
  if (!Array.isArray(categories) || categories.length !== 3 || !Array.isArray(solution)) {
    return [];
  }
  return solution.map((tuple) => [
    categories[0].items.indexOf(tuple[0]),
    categories[1].items.indexOf(tuple[1]),
    categories[2].items.indexOf(tuple[2])
  ]);
}

function buildExpectedYesSets(solutionTuples) {
  const expected = {
    '0-1': new Set(),
    '0-2': new Set(),
    '1-2': new Set()
  };
  for (const [i0, i1, i2] of solutionTuples) {
    if (i0 < 0 || i1 < 0 || i2 < 0) continue;
    expected['0-1'].add(`${i0}:${i1}`);
    expected['0-2'].add(`${i0}:${i2}`);
    expected['1-2'].add(`${i1}:${i2}`);
  }
  return expected;
}

/**
 * Counts structural and logical conflicts without revealing the solution.
 * Returns { count, conflictCells } where conflictCells is an array of "subgrid:row:col" keys.
 */
export function checkMistakes(state) {
  if (!state || !state.grids) {
    return { count: 0, conflictCells: [] };
  }

  const size = state.gridSize;
  const conflicts = new Set();
  const expected = buildExpectedYesSets(state.solutionTuples || []);

  // 1. Structural contradictions: multiple "yes" in the same row or column of any sub-grid
  for (const key of SUBGRID_KEYS) {
    const matrix = state.grids[key];
    for (let r = 0; r < size; r += 1) {
      const yesCols = [];
      for (let c = 0; c < size; c += 1) {
        if (matrix[r][c] === 'yes') yesCols.push(c);
      }
      if (yesCols.length > 1) {
        for (const c of yesCols) conflicts.add(cellKey(key, r, c));
      }
    }
    for (let c = 0; c < size; c += 1) {
      const yesRows = [];
      for (let r = 0; r < size; r += 1) {
        if (matrix[r][c] === 'yes') yesRows.push(r);
      }
      if (yesRows.length > 1) {
        for (const r of yesRows) conflicts.add(cellKey(key, r, c));
      }
    }
  }

  // 2. Conflicts against the verified logical solution (only for marked cells, never revealing empty ones)
  for (const key of SUBGRID_KEYS) {
    const matrix = state.grids[key];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const val = matrix[r][c];
        if (val === 'empty') continue;
        const shouldBeYes = expected[key].has(`${r}:${c}`);
        if (val === 'yes' && !shouldBeYes) {
          conflicts.add(cellKey(key, r, c));
        } else if (val === 'no' && shouldBeYes) {
          conflicts.add(cellKey(key, r, c));
        }
      }
    }
  }

  const conflictCells = [...conflicts].sort();
  return {
    count: conflictCells.length,
    conflictCells
  };
}

function evaluateWin(state) {
  const size = state.gridSize;
  const tuples = state.solutionTuples || [];
  if (tuples.length !== size) return false;

  const expected = buildExpectedYesSets(tuples);
  const { count } = checkMistakes(state);
  if (count > 0) return false;

  for (const key of SUBGRID_KEYS) {
    const matrix = state.grids[key];
    let yesCount = 0;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (matrix[r][c] === 'yes') {
          if (!expected[key].has(`${r}:${c}`)) return false;
          yesCount += 1;
        }
      }
    }
    if (yesCount !== size) return false;
  }

  return true;
}

function countConfirmedMatches(state) {
  const size = state.gridSize;
  let totalYes = 0;
  for (const key of SUBGRID_KEYS) {
    const matrix = state.grids[key];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (matrix[r][c] === 'yes') totalYes += 1;
      }
    }
  }
  return totalYes;
}

function applyCellUpdate(grids, subgrid, row, col, nextValue, autoEliminate) {
  const nextGrids = cloneGrids(grids);
  const matrix = nextGrids[subgrid];
  const size = matrix.length;
  matrix[row][col] = nextValue;

  if (nextValue === 'yes' && autoEliminate) {
    for (let c = 0; c < size; c += 1) {
      if (c !== col && matrix[row][c] === 'empty') {
        matrix[row][c] = 'no';
      }
    }
    for (let r = 0; r < size; r += 1) {
      if (r !== row && matrix[r][col] === 'empty') {
        matrix[r][col] = 'no';
      }
    }
  }

  return nextGrids;
}

function buildSnapshot(state) {
  return {
    grids: cloneGrids(state.grids),
    moves: state.moves
  };
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const categories = (scenario.categories || []).map((cat) => ({
    id: cat.id,
    name: cat.name,
    items: [...cat.items]
  }));
  const gridSize = categories[0] ? categories[0].items.length : 3;
  const solutionTuples = parseSolutionIndexTuples(categories, scenario.solution || []);

  return {
    engine: 'logic-grid',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    status: 'playing',
    gridSize,
    categories,
    clues: (scenario.clues || []).map((clue) => ({ id: clue.id, text: clue.text })),
    solutionTuples,
    grids: {
      '0-1': createEmptyMatrix(gridSize),
      '0-2': createEmptyMatrix(gridSize),
      '1-2': createEmptyMatrix(gridSize)
    },
    autoEliminate: true,
    checkedClues: [],
    showMistakes: false,
    mistakeCount: 0,
    conflictCells: [],
    showHint: false,
    moves: 0,
    history: []
  };
}

/**
 * Returns deterministic available actions for bots, automated QA, and Debug Step.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status !== 'playing') return [];
  const actions = [];
  const size = state.gridSize;
  for (const subgrid of SUBGRID_KEYS) {
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        actions.push({ type: 'CYCLE_CELL', subgrid, row, col });
      }
    }
  }
  return actions;
}

/**
 * Applies a pure state transition and returns the next state.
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

  if (action.type === 'TOGGLE_AUTO_ELIMINATE') {
    return { ...state, autoEliminate: !state.autoEliminate };
  }

  if (action.type === 'TOGGLE_CLUE') {
    if (typeof action.clueId !== 'string') return state;
    const exists = state.checkedClues.includes(action.clueId);
    const nextChecked = exists
      ? state.checkedClues.filter((id) => id !== action.clueId)
      : [...state.checkedClues, action.clueId];
    return { ...state, checkedClues: nextChecked };
  }

  if (action.type === 'CHECK_WORK') {
    const result = checkMistakes(state);
    return {
      ...state,
      showMistakes: true,
      mistakeCount: result.count,
      conflictCells: result.conflictCells
    };
  }

  if (action.type === 'UNDO') {
    if (!state.history || state.history.length === 0) return state;
    const prev = state.history[state.history.length - 1];
    const nextState = {
      ...state,
      grids: cloneGrids(prev.grids),
      moves: prev.moves,
      showMistakes: false,
      mistakeCount: 0,
      conflictCells: [],
      history: state.history.slice(0, -1)
    };
    return {
      ...nextState,
      status: evaluateWin(nextState) ? 'won' : 'playing'
    };
  }

  if (action.type === 'CLEAR_GRID') {
    const emptyGrids = {
      '0-1': createEmptyMatrix(state.gridSize),
      '0-2': createEmptyMatrix(state.gridSize),
      '1-2': createEmptyMatrix(state.gridSize)
    };
    return {
      ...state,
      grids: emptyGrids,
      status: 'playing',
      showMistakes: false,
      mistakeCount: 0,
      conflictCells: [],
      moves: state.moves + 1,
      history: [...state.history, buildSnapshot(state)]
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'CYCLE_CELL' || action.type === 'SET_CELL' || action.type === 'TOGGLE_NO') {
    const { subgrid, row, col } = action;
    if (!SUBGRID_KEYS.includes(subgrid)) return state;
    if (!Number.isInteger(row) || !Number.isInteger(col)) return state;
    if (row < 0 || row >= state.gridSize || col < 0 || col >= state.gridSize) return state;

    const current = state.grids[subgrid][row][col];
    let nextValue = current;

    if (action.type === 'CYCLE_CELL') {
      nextValue = current === 'empty' ? 'no' : current === 'no' ? 'yes' : 'empty';
    } else if (action.type === 'TOGGLE_NO') {
      nextValue = current === 'no' ? 'empty' : 'no';
    } else if (action.type === 'SET_CELL') {
      if (!VALID_CELL_VALUES.has(action.value)) return state;
      nextValue = action.value;
    }

    if (nextValue === current) return state;

    const nextGrids = applyCellUpdate(
      state.grids,
      subgrid,
      row,
      col,
      nextValue,
      state.autoEliminate
    );

    const candidateState = {
      ...state,
      grids: nextGrids,
      moves: state.moves + 1,
      showMistakes: false,
      mistakeCount: 0,
      conflictCells: [],
      history: [...state.history, buildSnapshot(state)]
    };

    const won = evaluateWin(candidateState);
    return {
      ...candidateState,
      status: won ? 'won' : 'playing'
    };
  }

  return state;
}

/**
 * Returns a structured summary of the current puzzle outcome.
 * @param {object} state
 */
export function getOutcome(state) {
  if (!state) {
    return {
      status: 'playing',
      won: false,
      lost: false,
      confirmedMatches: 0,
      requiredMatches: 0,
      mistakeCount: 0,
      moves: 0
    };
  }

  const mistakes = checkMistakes(state);
  return {
    status: state.status,
    won: state.status === 'won',
    lost: state.status === 'lost',
    confirmedMatches: countConfirmedMatches(state),
    requiredMatches: state.gridSize * 3,
    mistakeCount: mistakes.count,
    moves: state.moves
  };
}

/**
 * Forces win/loss outcome for Debug Drawer testing (populates solution on 'won').
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;

  if (outcome === 'won') {
    const size = state.gridSize;
    const expected = buildExpectedYesSets(state.solutionTuples || []);
    const solvedGrids = {
      '0-1': createEmptyMatrix(size),
      '0-2': createEmptyMatrix(size),
      '1-2': createEmptyMatrix(size)
    };
    for (const key of SUBGRID_KEYS) {
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          solvedGrids[key][r][c] = expected[key].has(`${r}:${c}`) ? 'yes' : 'no';
        }
      }
    }
    return {
      ...state,
      grids: solvedGrids,
      status: 'won',
      showMistakes: false,
      mistakeCount: 0,
      conflictCells: []
    };
  }

  return { ...state, status: 'lost' };
}
