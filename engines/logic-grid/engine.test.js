import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  checkMistakes,
  forceOutcome
} from './state.js';

function assertValidBijection(scenario) {
  assert.equal(scenario.categories.length, 3, `[${scenario.id}] Must define exactly 3 categories`);
  const size = scenario.categories[0].items.length;
  assert.ok(size >= 3 && size <= 4, `[${scenario.id}] Category size must be 3 or 4`);

  for (const cat of scenario.categories) {
    assert.equal(cat.items.length, size, `[${scenario.id}] Category "${cat.id}" must have ${size} items`);
    assert.equal(new Set(cat.items).size, size, `[${scenario.id}] Category "${cat.id}" items must be unique`);
  }

  assert.equal(scenario.solution.length, size, `[${scenario.id}] Solution must have ${size} tuples`);

  for (let col = 0; col < 3; col += 1) {
    const allowed = new Set(scenario.categories[col].items);
    const seen = new Set();
    for (const tuple of scenario.solution) {
      assert.equal(tuple.length, 3, `[${scenario.id}] Each solution tuple must have 3 values`);
      const value = tuple[col];
      assert.ok(
        allowed.has(value),
        `[${scenario.id}] Solution value "${value}" not found in category "${scenario.categories[col].id}"`
      );
      assert.ok(
        !seen.has(value),
        `[${scenario.id}] Duplicate solution value "${value}" in category "${scenario.categories[col].id}"`
      );
      seen.add(value);
    }
    assert.equal(
      seen.size,
      size,
      `[${scenario.id}] Solution must cover every item in category "${scenario.categories[col].id}" exactly once`
    );
  }
}

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Validate 1-to-1 bijection of scenario.solution
    assertValidBijection(scenario);

    // 2. Deterministic initialization
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Must start in playing state`);

    const actions = getAvailableActions(stateA);
    assert.equal(
      actions.length,
      stateA.gridSize * stateA.gridSize * 3,
      `[${scenario.id}] Must expose all L-grid cell actions`
    );

    // 3. Auto-eliminate + Undo roundtrip check
    const withYes = applyAction(stateA, { type: 'SET_CELL', subgrid: '0-1', row: 0, col: 0, value: 'yes' });
    assert.equal(withYes.grids['0-1'][0][0], 'yes');
    assert.equal(withYes.grids['0-1'][0][1], 'no', `[${scenario.id}] Auto-eliminate must mark row peer as 'no'`);
    assert.equal(withYes.grids['0-1'][1][0], 'no', `[${scenario.id}] Auto-eliminate must mark col peer as 'no'`);

    const afterUndo = applyAction(withYes, { type: 'UNDO' });
    assert.equal(afterUndo.grids['0-1'][0][0], 'empty', `[${scenario.id}] Undo restores marked cell`);
    assert.equal(afterUndo.grids['0-1'][0][1], 'empty', `[${scenario.id}] Undo restores auto-eliminated row peer`);
    assert.equal(afterUndo.grids['0-1'][1][0], 'empty', `[${scenario.id}] Undo restores auto-eliminated col peer`);

    // 4. Random toggles, clue check-offs, Check Work, and Undo stability (zero exceptions)
    const rng1 = createRng(1337);
    const rng2 = createRng(1337);
    let walk1 = createInitialState(scenario, 11);
    let walk2 = createInitialState(scenario, 11);

    for (let step = 0; step < 50; step += 1) {
      const avail = getAvailableActions(walk1);
      if (avail.length === 0) break;
      const idx1 = Math.floor(rng1.next() * avail.length);
      const idx2 = Math.floor(rng2.next() * avail.length);
      walk1 = applyAction(walk1, avail[idx1]);
      walk2 = applyAction(walk2, avail[idx2]);
      assert.deepEqual(walk1, walk2, `[${scenario.id}] Random walk must be deterministic at step ${step}`);

      if (step % 10 === 4) {
        walk1 = applyAction(walk1, { type: 'CHECK_WORK' });
        walk2 = applyAction(walk2, { type: 'CHECK_WORK' });
        const m = checkMistakes(walk1);
        assert.equal(walk1.mistakeCount, m.count);
      }
      if (step % 10 === 7) {
        walk1 = applyAction(walk1, { type: 'UNDO' });
        walk2 = applyAction(walk2, { type: 'UNDO' });
      }
    }

    // Clue toggle check
    const clueId = scenario.clues[0].id;
    const clueChecked = applyAction(stateA, { type: 'TOGGLE_CLUE', clueId });
    assert.ok(clueChecked.checkedClues.includes(clueId), `[${scenario.id}] Clue should be checked off`);

    // 5. Solution playthrough reaches verified win state
    let solved = createInitialState(scenario, 1);
    for (const [item0, item1, item2] of scenario.solution) {
      const i0 = scenario.categories[0].items.indexOf(item0);
      const i1 = scenario.categories[1].items.indexOf(item1);
      const i2 = scenario.categories[2].items.indexOf(item2);
      solved = applyAction(solved, { type: 'SET_CELL', subgrid: '0-1', row: i0, col: i1, value: 'yes' });
      solved = applyAction(solved, { type: 'SET_CELL', subgrid: '0-2', row: i0, col: i2, value: 'yes' });
      solved = applyAction(solved, { type: 'SET_CELL', subgrid: '1-2', row: i1, col: i2, value: 'yes' });
    }

    const outcome = getOutcome(solved);
    assert.equal(outcome.won, true, `[${scenario.id}] Applying solution assignments must win`);
    assert.equal(outcome.mistakeCount, 0, `[${scenario.id}] Won state must have zero mistakes`);
    assert.equal(
      outcome.confirmedMatches,
      scenario.categories[0].items.length * 3,
      `[${scenario.id}] Won state must confirm all required matches`
    );

    // 6. Debug forceOutcome hook check
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    assert.equal(checkMistakes(forcedWin).count, 0, `[${scenario.id}] forceOutcome('won') must populate valid solution`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
