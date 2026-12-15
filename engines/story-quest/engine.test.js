import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

function stateKey(state) {
  const itemsKey = [...state.items].sort().join(',');
  const flagsKey = [...state.flags].sort().join(',');
  return `${state.currentNodeId}|${itemsKey}|${flagsKey}`;
}

/**
 * Bounded state-space BFS across (nodeId, items, flags) to prove a "win" ending is reachable.
 */
function findWinningChoicePath(initialState, maxVisited = 2000) {
  if (getOutcome(initialState).won) return [];

  const visited = new Set([stateKey(initialState)]);
  const queue = [{ state: initialState, actions: [] }];

  while (queue.length > 0 && visited.size <= maxVisited) {
    const { state, actions } = queue.shift();
    const available = getAvailableActions(state).filter((a) => a.type === 'CHOOSE');

    for (const action of available) {
      const next = applyAction(state, action);
      if (getOutcome(next).won) {
        return [...actions, action];
      }

      const key = stateKey(next);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: next, actions: [...actions, action] });
      }
    }
  }

  return null;
}

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    const nodes = scenario.nodes || {};
    const nodeIds = new Set(Object.keys(nodes));

    // 1. Graph integrity: startNodeId exists
    assert.ok(
      nodeIds.has(scenario.startNodeId),
      `[${scenario.id}] startNodeId "${scenario.startNodeId}" must exist in nodes`
    );

    // 2. Graph integrity: zero broken links & zero accidental dead ends
    let winEndingCount = 0;
    for (const [nodeId, node] of Object.entries(nodes)) {
      const choices = Array.isArray(node.choices) ? node.choices : [];
      if (node.isEnding) {
        if (node.endingType === 'win') winEndingCount += 1;
      } else {
        assert.ok(
          choices.length > 0,
          `[${scenario.id}] Non-ending node "${nodeId}" must have at least 1 choice`
        );
      }

      for (const choice of choices) {
        assert.ok(
          nodeIds.has(choice.nextNodeId),
          `[${scenario.id}] Choice "${choice.id}" in node "${nodeId}" points to missing node "${choice.nextNodeId}"`
        );
      }
    }
    assert.ok(winEndingCount >= 1, `[${scenario.id}] Scenario must define at least one win ending node`);

    // 3. Deterministic initialization & Step Back roundtrip
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Must start in playing state`);

    const initialActions = getAvailableActions(stateA);
    assert.ok(initialActions.length > 0, `[${scenario.id}] Start node must expose at least one unlocked choice`);

    const afterChoice = applyAction(stateA, initialActions[0]);
    assert.equal(afterChoice.moves, 1, `[${scenario.id}] Choosing increments move count`);
    const afterBack = applyAction(afterChoice, { type: 'STEP_BACK' });
    assert.equal(afterBack.currentNodeId, stateA.currentNodeId, `[${scenario.id}] STEP_BACK restores currentNodeId`);
    assert.deepEqual(afterBack.items, stateA.items, `[${scenario.id}] STEP_BACK restores items`);
    assert.deepEqual(afterBack.flags, stateA.flags, `[${scenario.id}] STEP_BACK restores flags`);

    // 4. Bounded BFS reachability proof for a "win" ending
    const winningPath = findWinningChoicePath(stateA);
    assert.ok(
      Array.isArray(winningPath) && winningPath.length > 0,
      `[${scenario.id}] At least one "win" ending must be reachable from startNodeId`
    );

    let cur = stateA;
    for (const act of winningPath) {
      cur = applyAction(cur, act);
    }
    const outcome = getOutcome(cur);
    assert.equal(outcome.won, true, `[${scenario.id}] Winning path must reach outcome.won === true`);
    assert.equal(outcome.outcome, 'win', `[${scenario.id}] Winning path must report outcome === 'win'`);

    // 5. Debug forceOutcome & JUMP_NODE checks
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
