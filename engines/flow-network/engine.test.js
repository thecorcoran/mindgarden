import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

function assertNoNaN(state, contextLabel) {
  for (const node of state.nodes) {
    assert.ok(Number.isFinite(node.inflow), `[${contextLabel}] node "${node.id}" inflow must be finite`);
    assert.ok(node.inflow >= 0, `[${contextLabel}] node "${node.id}" inflow must be non-negative`);
  }
  for (const edge of state.edges) {
    assert.ok(Number.isFinite(edge.flow), `[${contextLabel}] edge "${edge.id}" flow must be finite`);
    assert.ok(Number.isFinite(edge.delivered), `[${contextLabel}] edge "${edge.id}" delivered must be finite`);
    assert.ok(edge.flow >= 0, `[${contextLabel}] edge "${edge.id}" flow must be non-negative`);
  }
}

function serializeConfig(state) {
  const edgeBits = state.edges.map((e) => (e.open ? '1' : '0')).join('');
  const valveBits = Object.entries(state.valveModes || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
  return `${edgeBits}|${valveBits}`;
}

/**
 * Bounded BFS over switch/valve configurations to prove a winning state is reachable.
 */
function findWinningSequence(initialState, maxVisited = 2048) {
  if (getOutcome(initialState).won) {
    return [];
  }

  const visited = new Set([serializeConfig(initialState)]);
  const queue = [{ state: initialState, actions: [] }];

  while (queue.length > 0 && visited.size <= maxVisited) {
    const { state, actions } = queue.shift();
    const available = getAvailableActions(state);

    for (const action of available) {
      const next = applyAction(state, action);
      assertNoNaN(next, `${initialState.scenarioId}:bfs`);

      if (getOutcome(next).won) {
        return [...actions, action];
      }

      const key = serializeConfig(next);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: next, actions: [...actions, action] });
      }
    }
  }

  return null;
}

function verifyCycleAndDivideByZeroSafety() {
  const cyclicScenario = {
    id: 'synthetic-cycle',
    engine: 'flow-network',
    flowUnit: 'kW',
    defaultSeed: 1,
    nodes: [
      { id: 'src', label: 'Source', type: 'source', x: 50, y: 50, supply: 10 },
      { id: 'a', label: 'Node A', type: 'junction', x: 150, y: 50 },
      { id: 'b', label: 'Node B', type: 'junction', x: 250, y: 50 },
      { id: 'sink', label: 'Sink', type: 'sink', x: 350, y: 50, demandMin: 5, demandMax: 10 }
    ],
    edges: [
      { id: 'e1', from: 'src', to: 'a', capacity: 10, defaultOpen: true, toggleable: true },
      { id: 'e2', from: 'a', to: 'b', capacity: 10, defaultOpen: true, toggleable: true },
      { id: 'e3', from: 'b', to: 'a', capacity: 10, defaultOpen: true, toggleable: true },
      { id: 'e4', from: 'b', to: 'sink', capacity: 10, defaultOpen: false, toggleable: true }
    ]
  };

  let state = createInitialState(cyclicScenario, 1);
  assertNoNaN(state, 'synthetic-cycle:init');
  // Close all edges to trigger zero-outgoing divide-by-zero paths
  for (const edge of state.edges) {
    if (edge.open) {
      state = applyAction(state, { type: 'TOGGLE_EDGE', edgeId: edge.id });
      assertNoNaN(state, `synthetic-cycle:close-${edge.id}`);
    }
  }
}

export async function runEngineTests({ scenarios, createRng }) {
  verifyCycleAndDivideByZeroSafety();

  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Deterministic initialization
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assertNoNaN(stateA, `${scenario.id}:init`);

    // Must start playable (not pre-solved)
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Scenario should start in playing state`);

    const initialActions = getAvailableActions(stateA);
    assert.ok(initialActions.length > 0, `[${scenario.id}] Must expose toggleable actions on start`);

    // 2. Deterministic random toggle sequences + zero exceptions/NaN
    const rng1 = createRng(9001);
    const rng2 = createRng(9001);
    let walk1 = createInitialState(scenario, 7);
    let walk2 = createInitialState(scenario, 7);

    for (let step = 0; step < 60; step += 1) {
      const actions1 = getAvailableActions(walk1);
      const actions2 = getAvailableActions(walk2);
      assert.deepEqual(actions1, actions2, `[${scenario.id}] Available actions must be deterministic at step ${step}`);
      if (actions1.length === 0) break;

      const idx1 = Math.floor(rng1.next() * actions1.length);
      const idx2 = Math.floor(rng2.next() * actions2.length);
      walk1 = applyAction(walk1, actions1[idx1]);
      walk2 = applyAction(walk2, actions2[idx2]);

      assertNoNaN(walk1, `${scenario.id}:walk-${step}`);
      assert.deepEqual(walk1, walk2, `[${scenario.id}] Flow calculation must be deterministic at step ${step}`);
    }

    // 3. Undo & Reset roundtrip
    const afterOne = applyAction(stateA, initialActions[0]);
    assert.equal(afterOne.moves, 1, `[${scenario.id}] Toggling an edge increments move count`);
    const afterUndo = applyAction(afterOne, { type: 'UNDO' });
    assert.equal(afterUndo.moves, 0, `[${scenario.id}] Undo restores move count`);
    assert.deepEqual(
      afterUndo.edges.map((e) => ({ id: e.id, open: e.open, flow: e.flow })),
      stateA.edges.map((e) => ({ id: e.id, open: e.open, flow: e.flow })),
      `[${scenario.id}] Undo restores exact edge states and flows`
    );

    // 4. Bounded BFS solvability proof (all sinks satisfied, zero overloads)
    const winningPath = findWinningSequence(stateA);
    assert.ok(
      Array.isArray(winningPath) && winningPath.length > 0,
      `[${scenario.id}] Must have a reachable winning configuration via bounded search`
    );

    let solvedState = stateA;
    for (const action of winningPath) {
      solvedState = applyAction(solvedState, action);
      assertNoNaN(solvedState, `${scenario.id}:solution`);
    }

    const outcome = getOutcome(solvedState);
    assert.equal(outcome.won, true, `[${scenario.id}] Winning path must reach won outcome`);
    assert.equal(outcome.satisfiedSinks, outcome.totalSinks, `[${scenario.id}] All sinks must be satisfied`);
    assert.equal(outcome.overloadedEdges, 0, `[${scenario.id}] Winning state must have zero overloaded edges`);
    assert.equal(outcome.overloadedNodes, 0, `[${scenario.id}] Winning state must have zero overloaded nodes`);

    // 5. Debug forceOutcome hook
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
