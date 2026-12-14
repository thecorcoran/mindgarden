import assert from 'node:assert/strict';
import {
  createInitialState,
  applyAction,
  getAvailableActions,
  forceOutcome
} from './state.js';

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Determinism check across identical seeds
    const stateA = createInitialState(scenario, createRng(101));
    const stateB = createInitialState(scenario, createRng(101));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 101`);

    // 2. Puzzle must not start already solved
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Initial state must be playable`);
    assert.ok(stateA.litCount < stateA.totalCells, `[${scenario.id}] At least one lantern must start unlit`);

    // 3. Available actions match grid size
    const actions = getAvailableActions(stateA);
    assert.equal(
      actions.length,
      scenario.rows * scenario.cols,
      `[${scenario.id}] Available actions must equal rows * cols`
    );

    // 4. Toggle + Undo roundtrip restores grid exactly
    const afterToggle = applyAction(stateA, actions[0]);
    assert.equal(afterToggle.moves, 1, `[${scenario.id}] Toggling increments moves`);
    const afterUndo = applyAction(afterToggle, { type: 'UNDO' });
    assert.deepEqual(afterUndo.grid, stateA.grid, `[${scenario.id}] Undo restores exact grid`);

    // 5. Solvability playthrough: applying the inverse scramble moves solves the board
    let current = stateA;
    for (const move of stateA.scrambleMoves) {
      current = applyAction(current, {
        type: 'TOGGLE_CELL',
        row: move.row,
        col: move.col
      });
    }
    assert.equal(current.status, 'won', `[${scenario.id}] Automated playthrough must reach status='won'`);
    assert.equal(current.litCount, current.totalCells, `[${scenario.id}] All cells must be lit on win`);

    // 6. Debug forceOutcome hook check
    assert.equal(forceOutcome(stateA, 'lost').status, 'lost', `[${scenario.id}] forceOutcome('lost') works`);
    assert.equal(forceOutcome(stateA, 'won').status, 'won', `[${scenario.id}] forceOutcome('won') works`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
