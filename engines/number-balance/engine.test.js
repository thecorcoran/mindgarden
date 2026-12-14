import assert from 'node:assert/strict';
import {
  createInitialState,
  applyAction,
  getAvailableActions,
  forceOutcome
} from './state.js';

/**
 * Exhaustive DFS solver to prove every number-balance scenario has at least one valid solution.
 */
function findSolutionMoves(initialState) {
  const tokens = initialState.tray;
  const fixedSum = initialState.fixedLeftWeights.reduce((a, b) => a + b, 0);
  const allowLeft = initialState.allowLeftPan;

  let solution = null;

  function dfs(index, leftSum, rightSum, chosen) {
    if (solution) return;
    if (chosen.length > 0 && leftSum === rightSum) {
      solution = [...chosen];
      return;
    }
    if (index >= tokens.length) return;

    const token = tokens[index];
    // Option 1: place on right pan
    chosen.push({ type: 'PLACE_WEIGHT', tokenId: token.id, pan: 'right' });
    dfs(index + 1, leftSum, rightSum + token.value, chosen);
    chosen.pop();

    // Option 2: place on left pan (if allowed)
    if (allowLeft) {
      chosen.push({ type: 'PLACE_WEIGHT', tokenId: token.id, pan: 'left' });
      dfs(index + 1, leftSum + token.value, rightSum, chosen);
      chosen.pop();
    }

    // Option 3: skip weight
    dfs(index + 1, leftSum, rightSum, chosen);
  }

  dfs(0, fixedSum, 0, []);
  return solution;
}

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Determinism check: identical seeds yield identical initial states
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);

    // 2. Available actions exist on start
    const actions = getAvailableActions(stateA);
    assert.ok(actions.length > 0, `[${scenario.id}] Must expose at least one available action`);

    // 3. Action + Undo roundtrip preserves totals and tray
    const afterPlace = applyAction(stateA, actions[0]);
    assert.equal(afterPlace.moves, 1, `[${scenario.id}] Placing a weight increments move count`);
    const afterUndo = applyAction(afterPlace, { type: 'UNDO' });
    assert.equal(afterUndo.leftTotal, stateA.leftTotal, `[${scenario.id}] Undo restores leftTotal`);
    assert.equal(afterUndo.rightTotal, stateA.rightTotal, `[${scenario.id}] Undo restores rightTotal`);
    assert.equal(afterUndo.tray.length, stateA.tray.length, `[${scenario.id}] Undo restores tray length`);

    // 4. Solvability playthrough check
    const solution = findSolutionMoves(stateA);
    assert.ok(solution && solution.length > 0, `[${scenario.id}] Scenario must be solvable`);

    let current = stateA;
    for (const move of solution) {
      current = applyAction(current, move);
    }
    assert.equal(current.status, 'won', `[${scenario.id}] Solution playthrough must reach status='won'`);
    assert.equal(current.leftTotal, current.rightTotal, `[${scenario.id}] Won state must have equal pan totals`);

    // 5. Debug forceOutcome hook check
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
