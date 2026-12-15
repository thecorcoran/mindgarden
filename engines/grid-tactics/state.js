/**
 * Headless deterministic state engine for "grid-tactics".
 * Supports two tactical modes: "route" (resource-budget pathing) and "containment" (turn-based spread defense).
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 */

const ORTHO_DIRS = Object.freeze([
  { name: 'N', dx: 0, dy: -1 },
  { name: 'S', dx: 0, dy: 1 },
  { name: 'E', dx: 1, dy: 0 },
  { name: 'W', dx: -1, dy: 0 }
]);

const PASSABLE_ROUTE_TERRAINS = new Set(['plain', 'rough', 'sample', 'goal', 'forest']);
const FLAMMABLE_TERRAINS = new Set(['forest', 'plain', 'protected']);
const FIREBREAKABLE_TERRAINS = new Set(['forest', 'plain']);

function safeInt(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : fallback;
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

function inBounds(x, y, width, height) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height;
}

function coordKey(x, y) {
  return `${x},${y}`;
}

function cloneGrid(grid) {
  return grid.map((row) => row.map((tile) => ({ ...tile })));
}

function routeStepCost(terrain) {
  if (terrain === 'rough') return 2;
  return 1;
}

function getWindSpreadDirs(windDirection) {
  if (windDirection === 'E') {
    return ORTHO_DIRS.filter((d) => d.name !== 'W');
  }
  if (windDirection === 'W') {
    return ORTHO_DIRS.filter((d) => d.name !== 'E');
  }
  if (windDirection === 'N') {
    return ORTHO_DIRS.filter((d) => d.name !== 'S');
  }
  if (windDirection === 'S') {
    return ORTHO_DIRS.filter((d) => d.name !== 'N');
  }
  return ORTHO_DIRS;
}

function getValidRouteMoves(state) {
  if (!state.pos) return [];
  const moves = [];
  for (const dir of ORTHO_DIRS) {
    const nx = state.pos.x + dir.dx;
    const ny = state.pos.y + dir.dy;
    if (!inBounds(nx, ny, state.width, state.height)) continue;
    const tile = state.grid[ny][nx];
    if (!PASSABLE_ROUTE_TERRAINS.has(tile.terrain)) continue;
    const cost = routeStepCost(tile.terrain);
    if (cost <= state.energy) {
      moves.push({ type: 'MOVE', x: nx, y: ny, cost });
    }
  }
  return moves;
}

function buildSnapshot(state) {
  return {
    grid: cloneGrid(state.grid),
    pos: state.pos ? { ...state.pos } : null,
    energy: state.energy,
    collectedSamples: [...state.collectedSamples],
    turn: state.turn,
    actionsRemaining: state.actionsRemaining,
    firebreaksPlaced: state.firebreaksPlaced,
    burnedProtected: state.burnedProtected,
    moves: state.moves,
    status: state.status,
    lastEvent: state.lastEvent
  };
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const width = Math.max(1, safeInt(scenario.width, 6));
  const height = Math.max(1, safeInt(scenario.height, 6));
  const mode = scenario.mode === 'containment' ? 'containment' : 'route';

  const grid = [];
  let totalSamples = 0;
  let totalProtected = 0;
  let goalPos = null;

  for (let y = 0; y < height; y += 1) {
    const row = [];
    for (let x = 0; x < width; x += 1) {
      const srcTile = scenario.tiles?.[y]?.[x] || { terrain: 'plain' };
      const terrain = srcTile.terrain || 'plain';
      if (terrain === 'sample') totalSamples += 1;
      if (terrain === 'protected') totalProtected += 1;
      if (terrain === 'goal') goalPos = { x, y };
      row.push({
        x,
        y,
        terrain,
        label: srcTile.label || ''
      });
    }
    grid.push(row);
  }

  const startPos =
    mode === 'route'
      ? {
          x: Math.min(width - 1, Math.max(0, safeInt(scenario.startPos?.x, 0))),
          y: Math.min(height - 1, Math.max(0, safeInt(scenario.startPos?.y, 0)))
        }
      : null;

  const energyBudget = mode === 'route' ? Math.max(1, safeInt(scenario.energyBudget, 15)) : 0;
  const actionsPerTurn = mode === 'containment' ? Math.max(1, safeInt(scenario.actionsPerTurn, 2)) : 0;
  const maxTurns = mode === 'containment' ? Math.max(1, safeInt(scenario.maxTurns, 6)) : 0;
  const windDirection = scenario.windDirection || 'ALL';

  return {
    engine: 'grid-tactics',
    mode,
    scenarioId: scenario.id,
    seed: resolvedSeed,
    status: 'playing',
    width,
    height,
    grid,
    pos: startPos,
    goalPos,
    energy: energyBudget,
    energyBudget,
    totalSamples,
    collectedSamples: [],
    turn: 1,
    maxTurns,
    actionsPerTurn,
    actionsRemaining: actionsPerTurn,
    windDirection,
    totalProtected,
    burnedProtected: 0,
    firebreaksPlaced: 0,
    moves: 0,
    showHint: false,
    lastEvent:
      mode === 'route'
        ? 'Plan your route to collect all samples and reach the relay pad.'
        : `Place up to ${actionsPerTurn} firebreaks, then click End Turn to see how the wind spreads the fire.`,
    history: []
  };
}

/**
 * Returns deterministic available actions for bots, automated QA, and Debug Step.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status !== 'playing') return [];

  if (state.mode === 'route') {
    return getValidRouteMoves(state).map(({ type, x, y }) => ({ type, x, y }));
  }

  // Containment mode
  const actions = [];
  if (state.actionsRemaining > 0) {
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        if (FIREBREAKABLE_TERRAINS.has(state.grid[y][x].terrain)) {
          actions.push({ type: 'PLACE_FIREBREAK', x, y });
        }
      }
    }
  }
  actions.push({ type: 'END_TURN' });
  return actions;
}

/**
 * Applies a pure deterministic state transition.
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

  if (action.type === 'UNDO') {
    if (!state.history || state.history.length === 0) return state;
    const prev = state.history[state.history.length - 1];
    return {
      ...state,
      grid: cloneGrid(prev.grid),
      pos: prev.pos ? { ...prev.pos } : null,
      energy: prev.energy,
      collectedSamples: [...prev.collectedSamples],
      turn: prev.turn,
      actionsRemaining: prev.actionsRemaining,
      firebreaksPlaced: prev.firebreaksPlaced,
      burnedProtected: prev.burnedProtected,
      moves: prev.moves,
      status: prev.status,
      lastEvent: prev.lastEvent,
      history: state.history.slice(0, -1)
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  // --- ROUTE MODE ---
  if (state.mode === 'route' && action.type === 'MOVE') {
    const tx = safeInt(action.x, -1);
    const ty = safeInt(action.y, -1);
    if (!inBounds(tx, ty, state.width, state.height) || !state.pos) {
      return state;
    }

    const manhattan = Math.abs(tx - state.pos.x) + Math.abs(ty - state.pos.y);
    if (manhattan !== 1) return state;

    const targetTile = state.grid[ty][tx];
    if (!PASSABLE_ROUTE_TERRAINS.has(targetTile.terrain)) return state;

    const cost = routeStepCost(targetTile.terrain);
    if (cost > state.energy) return state;

    const nextGrid = cloneGrid(state.grid);
    const nextEnergy = state.energy - cost;
    const nextCollected = [...state.collectedSamples];
    let eventText = `Moved to (${tx}, ${ty}) — cost ${cost} energy.`;

    const key = coordKey(tx, ty);
    if (targetTile.terrain === 'sample' && !nextCollected.includes(key)) {
      nextCollected.push(key);
      nextGrid[ty][tx] = { ...nextGrid[ty][tx], terrain: 'plain' };
      eventText = `Collected core sample ${nextCollected.length}/${state.totalSamples}!`;
    }

    const nextPos = { x: tx, y: ty };
    const candidate = {
      ...state,
      grid: nextGrid,
      pos: nextPos,
      energy: nextEnergy,
      collectedSamples: nextCollected,
      moves: state.moves + 1,
      lastEvent: eventText,
      history: [...state.history, buildSnapshot(state)]
    };

    const atGoal =
      state.goalPos && nextPos.x === state.goalPos.x && nextPos.y === state.goalPos.y;
    const allSamplesCollected = nextCollected.length >= state.totalSamples;

    if (atGoal && allSamplesCollected && nextEnergy >= 0) {
      return {
        ...candidate,
        status: 'won',
        lastEvent: 'All samples gathered and relay pad reached!'
      };
    }

    const remainingMoves = getValidRouteMoves(candidate);
    if (nextEnergy <= 0 || remainingMoves.length === 0) {
      return {
        ...candidate,
        status: 'lost',
        lastEvent: 'Out of solar energy before completing the survey.'
      };
    }

    return candidate;
  }

  // --- CONTAINMENT MODE ---
  if (state.mode === 'containment' && action.type === 'PLACE_FIREBREAK') {
    if (state.actionsRemaining <= 0) return state;
    const tx = safeInt(action.x, -1);
    const ty = safeInt(action.y, -1);
    if (!inBounds(tx, ty, state.width, state.height)) return state;

    const targetTile = state.grid[ty][tx];
    if (!FIREBREAKABLE_TERRAINS.has(targetTile.terrain)) return state;

    const nextGrid = cloneGrid(state.grid);
    nextGrid[ty][tx] = { ...nextGrid[ty][tx], terrain: 'firebreak' };
    const nextRemaining = state.actionsRemaining - 1;

    return {
      ...state,
      grid: nextGrid,
      actionsRemaining: nextRemaining,
      firebreaksPlaced: state.firebreaksPlaced + 1,
      moves: state.moves + 1,
      lastEvent:
        nextRemaining > 0
          ? `Firebreak cleared at (${tx}, ${ty}). ${nextRemaining} action${nextRemaining === 1 ? '' : 's'} left this turn.`
          : `Firebreak cleared at (${tx}, ${ty}). Click End Turn to advance the fire.`,
      history: [...state.history, buildSnapshot(state)]
    };
  }

  if (state.mode === 'containment' && action.type === 'END_TURN') {
    const nextGrid = cloneGrid(state.grid);
    const spreadDirs = getWindSpreadDirs(state.windDirection);
    const toIgnite = [];
    const seen = new Set();

    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        if (state.grid[y][x].terrain !== 'hazard') continue;
        for (const dir of spreadDirs) {
          const nx = x + dir.dx;
          const ny = y + dir.dy;
          if (!inBounds(nx, ny, state.width, state.height)) continue;
          const neighbor = state.grid[ny][nx];
          const key = coordKey(nx, ny);
          if (FLAMMABLE_TERRAINS.has(neighbor.terrain) && !seen.has(key)) {
            seen.add(key);
            toIgnite.push({ x: nx, y: ny, wasProtected: neighbor.terrain === 'protected' });
          }
        }
      }
    }

    let newlyBurnedProtected = 0;
    for (const cell of toIgnite) {
      nextGrid[cell.y][cell.x] = { ...nextGrid[cell.y][cell.x], terrain: 'hazard' };
      if (cell.wasProtected) newlyBurnedProtected += 1;
    }

    const totalBurnedProtected = state.burnedProtected + newlyBurnedProtected;
    const completedTurn = state.turn;
    const nextTurn = completedTurn + 1;

    let status = 'playing';
    let lastEvent = `Turn ${completedTurn} ended: fire spread to ${toIgnite.length} tile${toIgnite.length === 1 ? '' : 's'}.`;

    if (totalBurnedProtected > 0) {
      status = 'lost';
      lastEvent = 'Wildfire reached a protected structure!';
    } else if (toIgnite.length === 0) {
      status = 'won';
      lastEvent = `Fire completely contained on Turn ${completedTurn} with all structures safe!`;
    } else if (completedTurn >= state.maxTurns) {
      status = 'won';
      lastEvent = `Held the line through all ${state.maxTurns} turns with zero structures lost!`;
    }

    return {
      ...state,
      grid: nextGrid,
      turn: status === 'playing' ? nextTurn : completedTurn,
      actionsRemaining: status === 'playing' ? state.actionsPerTurn : 0,
      burnedProtected: totalBurnedProtected,
      moves: state.moves + 1,
      status,
      lastEvent,
      history: [...state.history, buildSnapshot(state)]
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
    return { status: 'playing', won: false, lost: false, moves: 0 };
  }

  if (state.mode === 'route') {
    return {
      status: state.status,
      won: state.status === 'won',
      lost: state.status === 'lost',
      energy: state.energy,
      samplesCollected: state.collectedSamples.length,
      totalSamples: state.totalSamples,
      moves: state.moves
    };
  }

  return {
    status: state.status,
    won: state.status === 'won',
    lost: state.status === 'lost',
    turn: state.turn,
    maxTurns: state.maxTurns,
    protectedIntact: state.totalProtected - state.burnedProtected,
    totalProtected: state.totalProtected,
    firebreaksPlaced: state.firebreaksPlaced,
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
  return { ...state, status: outcome };
}
