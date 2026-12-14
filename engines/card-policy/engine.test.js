import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

function assertStateIntegrity(state, scenarioId) {
  assert.ok(Number.isFinite(state.turn) && state.turn >= 0, `[${scenarioId}] turn must be finite`);
  assert.ok(Number.isFinite(state.moves) && state.moves >= 0, `[${scenarioId}] moves must be finite`);
  for (const def of state.meterDefs) {
    const val = state.meters[def.id];
    assert.ok(
      typeof val === 'number' && Number.isFinite(val),
      `[${scenarioId}] meter "${def.id}" must never be NaN or non-finite`
    );
    assert.ok(
      val >= def.min && val <= def.max,
      `[${scenarioId}] meter "${def.id}" (${val}) must stay within [${def.min}, ${def.max}]`
    );
  }
}

/**
 * Simple equilibrium heuristic policy: picks the choice that minimizes distance
 * of all four meters from their midpoint (50) while avoiding threshold crossings.
 */
function pickBalancedAction(state, actions) {
  let bestAction = actions[0];
  let bestScore = -Infinity;

  for (const action of actions) {
    const next = applyAction(state, action);
    if (next.status === 'won') return action;
    if (next.status === 'lost') {
      if (bestScore === -Infinity) bestAction = action;
      continue;
    }

    let score = 0;
    for (const def of next.meterDefs) {
      const val = next.meters[def.id];
      const dist = Math.abs(val - 50);
      score -= dist * dist;
    }
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }
  return bestAction;
}

export async function runEngineTests({ scenarios, createRng }) {
  const SIMULATIONS_PER_SCENARIO = 60;
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Determinism check for both numeric seed and RNG instance
    const stateA = createInitialState(scenario, 777);
    const stateB = createInitialState(scenario, createRng(777));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Identical seeds must yield identical initial state`);
    assertStateIntegrity(stateA, scenario.id);

    // 2. Undo & forceOutcome sanity checks
    const startActions = getAvailableActions(stateA);
    assert.equal(startActions.length, 2, `[${scenario.id}] Playing state must offer 2 choices`);
    const afterOne = applyAction(stateA, startActions[0]);
    const afterUndo = applyAction(afterOne, { type: 'UNDO' });
    assert.deepEqual(afterUndo.meters, stateA.meters, `[${scenario.id}] Undo restores meters`);
    assert.equal(afterUndo.turn, stateA.turn, `[${scenario.id}] Undo restores turn`);

    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(getOutcome(forcedWin).status, 'won', `[${scenario.id}] forceOutcome('won') works`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(getOutcome(forcedLoss).status, 'lost', `[${scenario.id}] forceOutcome('lost') works`);

    // 3. Run 60+ seeded simulated playthroughs (mix of random and balanced-heuristic policies)
    let winCount = 0;
    for (let sim = 0; sim < SIMULATIONS_PER_SCENARIO; sim += 1) {
      const seed = 1000 + sim;
      const policyRng = createRng(seed * 31 + 7);
      let state = createInitialState(scenario, seed);
      assertStateIntegrity(state, scenario.id);

      const maxSteps = scenario.totalTurns + 2;
      let steps = 0;

      while (state.status === 'playing' && steps < maxSteps) {
        const actions = getAvailableActions(state);
        assert.ok(actions.length > 0, `[${scenario.id}] Deadlock detected on turn ${state.turn} (seed ${seed})`);

        // First 20 sims use balanced heuristic; remaining 40 use pure random choices
        const chosen =
          sim < 20
            ? pickBalancedAction(state, actions)
            : policyRng.pick(actions);

        state = applyAction(state, chosen);
        assertStateIntegrity(state, scenario.id);
        steps += 1;
      }

      const outcome = getOutcome(state);
      assert.ok(
        outcome.status === 'won' || outcome.status === 'lost',
        `[${scenario.id}] Simulation ${sim} (seed ${seed}) failed to terminate cleanly`
      );
      assert.ok(
        typeof outcome.reason === 'string' && outcome.reason.length > 0,
        `[${scenario.id}] Terminal outcome must include an explanatory reason`
      );
      if (outcome.status === 'won') {
        winCount += 1;
      }
    }

    assert.ok(
      winCount >= 1,
      `[${scenario.id}] At least one winning path must be reachable across ${SIMULATIONS_PER_SCENARIO} seeded playthroughs`
    );

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
