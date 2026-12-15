import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

function assertStateFinite(state, label) {
  assert.ok(Number.isFinite(state.moves), `[${label}] moves must be finite`);
  assert.ok(Number.isFinite(state.energy), `[${label}] energy must be finite`);
  assert.ok(Number.isFinite(state.turn), `[${label}] turn must be finite`);
  assert.ok(Number.isFinite(state.actionsRemaining), `[${label}] actionsRemaining must be finite`);
  if (state.pos) {
    assert.ok(
      state.pos.x >= 0 && state.pos.x < state.width && state.pos.y >= 0 && state.pos.y < state.height,
      `[${label}] pos must stay in bounds`
    );
  }
}

/**
 * Shortest-energy search (Dijkstra) for "route" mode to prove a winning path exists within energyBudget.
 */
function findWinningRoutePath(initialState, maxExpanded = 8000) {
  const bestEnergy = new Map();
  const queue = [{ state: initialState, actions: [] }];

  const stateKey = (s) => {
    const samples = [...s.collectedSamples].sort().join('|');
    return `${s.pos.x},${s.pos.y}|${samples}`;
  };

  bestEnergy.set(stateKey(initialState), initialState.energy);
  let expanded = 0;

  while (queue.length > 0 && expanded < maxExpanded) {
    // Pick highest remaining energy first (equivalent to Dijkstra on energy spent)
    queue.sort((a, b) => b.state.energy - a.state.energy);
    const { state, actions } = queue.shift();
    expanded += 1;

    for (const action of getAvailableActions(state)) {
      const next = applyAction(state, action);
      assertStateFinite(next, `${initialState.scenarioId}:route-bfs`);
      if (getOutcome(next).won) {
        return [...actions, action];
      }
      if (next.status !== 'playing') continue;

      const key = stateKey(next);
      const prevBest = bestEnergy.get(key);
      if (prevBest === undefined || next.energy > prevBest) {
        bestEnergy.set(key, next.energy);
        queue.push({ state: next, actions: [...actions, action] });
      }
    }
  }

  return null;
}

/**
 * Deterministic tactical solver for "containment" mode:
 * Prioritizes placing firebreaks along the advancing fire frontier / protective corridor
 * and verifies that a valid winning action sequence exists.
 */
function findWinningContainmentSequence(initialState) {
  // Strategy: try building a vertical containment line at each column between hazards and protected tiles,
  // prioritizing tiles adjacent to natural barriers or directly west of protected tiles.
  const hazardXs = [];
  const protectedXs = [];
  for (let y = 0; y < initialState.height; y += 1) {
    for (let x = 0; x < initialState.width; x += 1) {
      const t = initialState.grid[y][x].terrain;
      if (t === 'hazard') hazardXs.push(x);
      if (t === 'protected') protectedXs.push(x);
    }
  }

  const minHazardX = hazardXs.length ? Math.max(...hazardXs) : 0;
  const minProtectedX = protectedXs.length ? Math.min(...protectedXs) : initialState.width - 1;

  // Candidate firebreak plans: test each interior column barrier between hazards and protected structures
  for (let barrierX = minHazardX + 1; barrierX < minProtectedX; barrierX += 1) {
    // Also allow bridging diagonally into adjacent water/wall columns
    const targets = [];
    for (let y = 0; y < initialState.height; y += 1) {
      const t = initialState.grid[y][barrierX].terrain;
      if (t === 'forest' || t === 'plain') {
        // Check if barrierX+1 already has water/wall on this row
        const nextColTerrain =
          barrierX + 1 < initialState.width ? initialState.grid[y][barrierX + 1].terrain : null;
        if (nextColTerrain === 'water' || nextColTerrain === 'wall') {
          // Still safe if we seal above/below; add as lower priority
          targets.push({ x: barrierX, y, priority: 2 });
        } else {
          targets.push({ x: barrierX, y, priority: 1 });
        }
      }
    }
    targets.sort((a, b) => a.priority - b.priority || a.y - b.y);

    let current = initialState;
    const actions = [];
    let guard = 0;

    while (current.status === 'playing' && guard < 40) {
      guard += 1;
      while (current.status === 'playing' && current.actionsRemaining > 0) {
        const nextTarget = targets.find(
          (pt) =>
            current.grid[pt.y][pt.x].terrain === 'forest' ||
            current.grid[pt.y][pt.x].terrain === 'plain'
        );
        if (!nextTarget) break;
        const act = { type: 'PLACE_FIREBREAK', x: nextTarget.x, y: nextTarget.y };
        current = applyAction(current, act);
        actions.push(act);
      }
      if (current.status === 'playing') {
        const endAct = { type: 'END_TURN' };
        current = applyAction(current, endAct);
        actions.push(endAct);
      }
    }

    if (getOutcome(current).won) {
      return actions;
    }
  }

  // Fallback: ring-fence directly around protected tiles
  const ringTargets = [];
  const seen = new Set();
  for (let y = 0; y < initialState.height; y += 1) {
    for (let x = 0; x < initialState.width; x += 1) {
      if (initialState.grid[y][x].terrain !== 'protected') continue;
      for (const [dx, dy] of [
        [-1, 0],
        [0, -1],
        [0, 1],
        [1, 0]
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        const key = `${nx},${ny}`;
        if (
          nx >= 0 &&
          nx < initialState.width &&
          ny >= 0 &&
          ny < initialState.height &&
          !seen.has(key)
        ) {
          const t = initialState.grid[ny][nx].terrain;
          if (t === 'forest' || t === 'plain') {
            seen.add(key);
            ringTargets.push({ x: nx, y: ny });
          }
        }
      }
    }
  }

  let current = initialState;
  const actions = [];
  let guard = 0;
  while (current.status === 'playing' && guard < 40) {
    guard += 1;
    while (current.status === 'playing' && current.actionsRemaining > 0) {
      const nextTarget = ringTargets.find(
        (pt) =>
          current.grid[pt.y][pt.x].terrain === 'forest' ||
          current.grid[pt.y][pt.x].terrain === 'plain'
      );
      if (!nextTarget) break;
      const act = { type: 'PLACE_FIREBREAK', x: nextTarget.x, y: nextTarget.y };
      current = applyAction(current, act);
      actions.push(act);
    }
    if (current.status === 'playing') {
      const endAct = { type: 'END_TURN' };
      current = applyAction(current, endAct);
      actions.push(endAct);
    }
  }

  return getOutcome(current).won ? actions : null;
}

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Deterministic initialization
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assertStateFinite(stateA, `${scenario.id}:init`);
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Must start in playing state`);

    // Guard against out-of-bounds action
    const afterOob = applyAction(stateA, { type: 'MOVE', x: -5, y: 999 });
    assert.deepEqual(afterOob, stateA, `[${scenario.id}] Out-of-bounds MOVE must be safely ignored`);
    const afterOobBreak = applyAction(stateA, { type: 'PLACE_FIREBREAK', x: 99, y: -1 });
    assert.deepEqual(afterOobBreak, stateA, `[${scenario.id}] Out-of-bounds PLACE_FIREBREAK must be safely ignored`);

    // 2. Deterministic random valid action walk + Undo roundtrip
    const rng1 = createRng(2026);
    const rng2 = createRng(2026);
    let walk1 = createInitialState(scenario, 1);
    let walk2 = createInitialState(scenario, 1);

    for (let step = 0; step < 30; step += 1) {
      const avail1 = getAvailableActions(walk1);
      const avail2 = getAvailableActions(walk2);
      assert.deepEqual(avail1, avail2, `[${scenario.id}] Available actions must be deterministic at step ${step}`);
      if (avail1.length === 0) break;

      const idx1 = Math.floor(rng1.next() * avail1.length);
      const idx2 = Math.floor(rng2.next() * avail2.length);
      walk1 = applyAction(walk1, avail1[idx1]);
      walk2 = applyAction(walk2, avail2[idx2]);
      assertStateFinite(walk1, `${scenario.id}:walk-${step}`);
      assert.deepEqual(walk1, walk2, `[${scenario.id}] State transitions must be deterministic at step ${step}`);
    }

    const firstActions = getAvailableActions(stateA);
    assert.ok(firstActions.length > 0, `[${scenario.id}] Must expose valid actions`);
    const afterOne = applyAction(stateA, firstActions[0]);
    assert.equal(afterOne.moves, 1, `[${scenario.id}] Action increments move count`);
    const afterUndo = applyAction(afterOne, { type: 'UNDO' });
    assert.equal(afterUndo.moves, 0, `[${scenario.id}] Undo restores move count`);
    assert.deepEqual(afterUndo.grid, stateA.grid, `[${scenario.id}] Undo restores exact grid`);

    // 3. Solvability proof
    if (scenario.mode === 'route') {
      const winningPath = findWinningRoutePath(stateA);
      assert.ok(
        Array.isArray(winningPath) && winningPath.length > 0,
        `[${scenario.id}] Route scenario must have a reachable winning path within energyBudget`
      );

      let cur = stateA;
      for (const act of winningPath) {
        cur = applyAction(cur, act);
        assertStateFinite(cur, `${scenario.id}:solution`);
      }
      const outcome = getOutcome(cur);
      assert.equal(outcome.won, true, `[${scenario.id}] Route solution must win`);
      assert.equal(outcome.samplesCollected, outcome.totalSamples, `[${scenario.id}] All samples must be collected`);
      assert.ok(outcome.energy >= 0, `[${scenario.id}] Must finish with non-negative energy`);
    } else {
      const winningSeq = findWinningContainmentSequence(stateA);
      assert.ok(
        Array.isArray(winningSeq) && winningSeq.length > 0,
        `[${scenario.id}] Containment scenario must have a verifiable winning firebreak strategy`
      );

      let cur = stateA;
      for (const act of winningSeq) {
        cur = applyAction(cur, act);
        assertStateFinite(cur, `${scenario.id}:solution`);
      }
      const outcome = getOutcome(cur);
      assert.equal(outcome.won, true, `[${scenario.id}] Containment solution must win`);
      assert.equal(
        outcome.protectedIntact,
        outcome.totalProtected,
        `[${scenario.id}] All protected structures must remain intact`
      );
    }

    // 4. Debug forceOutcome hook
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
