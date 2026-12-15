/**
 * Headless deterministic state engine for "flow-network".
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 */

const EPS = 1e-6;

function safeNonNegative(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function roundFlow(value) {
  if (!Number.isFinite(value) || Math.abs(value) < EPS) return 0;
  return Math.round(value * 100) / 100;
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

/**
 * Computes deterministic topological order using Kahn's algorithm.
 * Any nodes inside a cycle are appended safely in original definition order
 * so evaluation always terminates with zero infinite loops or NaN values.
 */
function computeTopologicalOrder(nodes, edges) {
  const nodeIndex = new Map();
  const inDegree = new Map();
  const adjacency = new Map();

  nodes.forEach((node, idx) => {
    nodeIndex.set(node.id, idx);
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  });

  for (const edge of edges) {
    if (!nodeIndex.has(edge.from) || !nodeIndex.has(edge.to)) continue;
    if (edge.from === edge.to) continue;
    adjacency.get(edge.from).push(edge.to);
    inDegree.set(edge.to, (inDegree.get(edge.to) || 0) + 1);
  }

  const queue = [];
  for (const node of nodes) {
    if (inDegree.get(node.id) === 0) {
      queue.push(node.id);
    }
  }

  const ordered = [];
  const visited = new Set();

  while (queue.length > 0) {
    queue.sort((a, b) => nodeIndex.get(a) - nodeIndex.get(b));
    const current = queue.shift();
    if (visited.has(current)) continue;
    visited.add(current);
    ordered.push(current);

    for (const nextId of adjacency.get(current) || []) {
      const nextDeg = (inDegree.get(nextId) || 0) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0 && !visited.has(nextId)) {
        queue.push(nextId);
      }
    }
  }

  let hasCycle = false;
  if (ordered.length < nodes.length) {
    hasCycle = true;
    for (const node of nodes) {
      if (!visited.has(node.id)) {
        ordered.push(node.id);
      }
    }
  }

  return { ordered, hasCycle };
}

/**
 * Computes steady-state flow across all nodes and edges deterministically.
 */
function solveNetwork(nodes, edges, valveModes) {
  const nodeMap = new Map();
  const outgoingMap = new Map();
  const inflowMap = new Map();

  for (const node of nodes) {
    nodeMap.set(node.id, node);
    outgoingMap.set(node.id, []);
    inflowMap.set(node.id, node.type === 'source' ? safeNonNegative(node.supply, 0) : 0);
  }

  for (const edge of edges) {
    if (!outgoingMap.has(edge.from) || !nodeMap.has(edge.to)) continue;
    if (edge.from === edge.to) continue;
    outgoingMap.get(edge.from).push(edge);
  }

  const { ordered, hasCycle } = computeTopologicalOrder(nodes, edges);
  const visitedInOrder = new Set();

  const edgeFlowMap = new Map();
  const edgeDeliveredMap = new Map();
  const edgeOverloadedMap = new Map();
  const overloadedEdgeIds = [];
  const overloadedNodeIds = [];

  for (const edge of edges) {
    edgeFlowMap.set(edge.id, 0);
    edgeDeliveredMap.set(edge.id, 0);
    edgeOverloadedMap.set(edge.id, false);
  }

  for (const nodeId of ordered) {
    visitedInOrder.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) continue;

    const inflow = safeNonNegative(inflowMap.get(nodeId), 0);
    const maxThroughput =
      node.maxThroughput !== undefined && node.maxThroughput !== null
        ? safeNonNegative(node.maxThroughput, Infinity)
        : Infinity;

    if (inflow > maxThroughput + EPS) {
      overloadedNodeIds.push(nodeId);
    }

    const outgoing = outgoingMap.get(nodeId) || [];
    if (outgoing.length === 0 || inflow <= EPS) {
      continue;
    }

    // Filter to open outgoing edges (and ignore back-edges in case of a cycle)
    let activeEdges = outgoing.filter((edge) => edge.open && !visitedInOrder.has(edge.to));

    // If this is a valve node with a targeted branch mode, route only through that branch
    if (node.type === 'valve') {
      const mode = valveModes[nodeId] || 'split';
      if (mode !== 'split') {
        const targeted = activeEdges.filter((edge) => edge.id === mode);
        if (targeted.length > 0) {
          activeEdges = targeted;
        }
      }
    }

    if (activeEdges.length === 0) {
      continue;
    }

    const share = inflow / activeEdges.length;
    if (!Number.isFinite(share) || share < 0) {
      continue;
    }

    for (const edge of activeEdges) {
      const capacity = safeNonNegative(edge.capacity, 0);
      const isOverloaded = share > capacity + EPS;
      const delivered = Math.min(share, capacity);

      edgeFlowMap.set(edge.id, share);
      edgeDeliveredMap.set(edge.id, delivered);
      edgeOverloadedMap.set(edge.id, isOverloaded);
      if (isOverloaded) {
        overloadedEdgeIds.push(edge.id);
      }

      const prevTargetInflow = safeNonNegative(inflowMap.get(edge.to), 0);
      inflowMap.set(edge.to, prevTargetInflow + delivered);
    }
  }

  let totalSinks = 0;
  let satisfiedSinks = 0;

  const computedNodes = nodes.map((node) => {
    const inflow = roundFlow(safeNonNegative(inflowMap.get(node.id), 0));
    const maxThroughput =
      node.maxThroughput !== undefined && node.maxThroughput !== null
        ? safeNonNegative(node.maxThroughput, null)
        : null;
    const nodeOverloaded = overloadedNodeIds.includes(node.id);

    let sinkStatus = null;
    if (node.type === 'sink') {
      totalSinks += 1;
      const min = safeNonNegative(node.demandMin, 0);
      const max =
        node.demandMax !== undefined && node.demandMax !== null
          ? safeNonNegative(node.demandMax, Infinity)
          : Infinity;

      if (inflow < min - EPS) {
        sinkStatus = 'under';
      } else if (inflow > max + EPS) {
        sinkStatus = 'over';
      } else {
        sinkStatus = 'satisfied';
        satisfiedSinks += 1;
      }
    }

    return {
      ...node,
      inflow,
      overloaded: nodeOverloaded,
      sinkStatus,
      valveMode: node.type === 'valve' ? valveModes[node.id] || 'split' : null,
      maxThroughput
    };
  });

  const computedEdges = edges.map((edge) => {
    const flow = roundFlow(safeNonNegative(edgeFlowMap.get(edge.id), 0));
    const delivered = roundFlow(safeNonNegative(edgeDeliveredMap.get(edge.id), 0));
    const overloaded = Boolean(edgeOverloadedMap.get(edge.id));
    return {
      ...edge,
      flow,
      delivered,
      overloaded
    };
  });

  const allSinksSatisfied = totalSinks > 0 && satisfiedSinks === totalSinks;
  const zeroOverloads = overloadedEdgeIds.length === 0 && overloadedNodeIds.length === 0;
  const status = allSinksSatisfied && zeroOverloads ? 'won' : 'playing';

  return {
    nodes: computedNodes,
    edges: computedEdges,
    overloadedEdgeIds,
    overloadedNodeIds,
    satisfiedSinks,
    totalSinks,
    hasCycle,
    status
  };
}

function buildSnapshot(state) {
  return {
    edgeOpen: Object.fromEntries(state.edges.map((edge) => [edge.id, edge.open])),
    valveModes: { ...state.valveModes },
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

  const baseNodes = (scenario.nodes || []).map((node) => ({
    id: node.id,
    label: node.label,
    type: node.type,
    x: safeNonNegative(node.x, 0),
    y: safeNonNegative(node.y, 0),
    supply: node.supply !== undefined ? safeNonNegative(node.supply, 0) : undefined,
    demandMin: node.demandMin !== undefined ? safeNonNegative(node.demandMin, 0) : undefined,
    demandMax: node.demandMax !== undefined ? safeNonNegative(node.demandMax, 0) : undefined,
    maxThroughput:
      node.maxThroughput !== undefined ? safeNonNegative(node.maxThroughput, 0) : undefined
  }));

  const baseEdges = (scenario.edges || []).map((edge) => ({
    id: edge.id,
    from: edge.from,
    to: edge.to,
    capacity: safeNonNegative(edge.capacity, 1),
    defaultOpen: edge.defaultOpen !== undefined ? Boolean(edge.defaultOpen) : true,
    open: edge.defaultOpen !== undefined ? Boolean(edge.defaultOpen) : true,
    toggleable: edge.toggleable !== undefined ? Boolean(edge.toggleable) : true
  }));

  const valveModes = {};
  for (const node of baseNodes) {
    if (node.type === 'valve') {
      valveModes[node.id] = 'split';
    }
  }

  const solved = solveNetwork(baseNodes, baseEdges, valveModes);

  return {
    engine: 'flow-network',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    flowUnit: scenario.flowUnit || 'units',
    maxMoves: scenario.maxMoves ?? null,
    status: solved.status,
    nodes: solved.nodes,
    edges: solved.edges,
    valveModes,
    overloadedEdgeIds: solved.overloadedEdgeIds,
    overloadedNodeIds: solved.overloadedNodeIds,
    satisfiedSinks: solved.satisfiedSinks,
    totalSinks: solved.totalSinks,
    hasCycle: solved.hasCycle,
    moves: 0,
    lastActionLabel: 'Ready — toggle switches to balance the network.',
    showHint: false,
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

  for (const edge of state.edges || []) {
    if (edge.toggleable) {
      actions.push({ type: 'TOGGLE_EDGE', edgeId: edge.id });
    }
  }

  for (const node of state.nodes || []) {
    if (node.type === 'valve') {
      const outgoing = (state.edges || []).filter((edge) => edge.from === node.id);
      if (outgoing.length > 1) {
        actions.push({ type: 'CYCLE_VALVE', nodeId: node.id });
      }
    }
  }

  return actions;
}

/**
 * Applies a pure state transition and recomputes steady-state network flow.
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
    const nextEdges = state.edges.map((edge) => ({
      ...edge,
      open: Boolean(prev.edgeOpen[edge.id])
    }));
    const nextValveModes = { ...prev.valveModes };
    const solved = solveNetwork(state.nodes, nextEdges, nextValveModes);

    return {
      ...state,
      nodes: solved.nodes,
      edges: solved.edges,
      valveModes: nextValveModes,
      overloadedEdgeIds: solved.overloadedEdgeIds,
      overloadedNodeIds: solved.overloadedNodeIds,
      satisfiedSinks: solved.satisfiedSinks,
      totalSinks: solved.totalSinks,
      hasCycle: solved.hasCycle,
      status: solved.status,
      moves: prev.moves,
      lastActionLabel: 'Undid last switch change.',
      history: state.history.slice(0, -1)
    };
  }

  if (action.type === 'RESET_SWITCHES') {
    const nextEdges = state.edges.map((edge) => ({
      ...edge,
      open: edge.defaultOpen
    }));
    const nextValveModes = {};
    for (const node of state.nodes) {
      if (node.type === 'valve') {
        nextValveModes[node.id] = 'split';
      }
    }
    const solved = solveNetwork(state.nodes, nextEdges, nextValveModes);

    return {
      ...state,
      nodes: solved.nodes,
      edges: solved.edges,
      valveModes: nextValveModes,
      overloadedEdgeIds: solved.overloadedEdgeIds,
      overloadedNodeIds: solved.overloadedNodeIds,
      satisfiedSinks: solved.satisfiedSinks,
      totalSinks: solved.totalSinks,
      hasCycle: solved.hasCycle,
      status: solved.status,
      moves: 0,
      lastActionLabel: 'Reset all switches to starting positions.',
      history: []
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'TOGGLE_EDGE') {
    const targetEdge = state.edges.find((edge) => edge.id === action.edgeId);
    if (!targetEdge || !targetEdge.toggleable) {
      return state;
    }

    const nextOpen = !targetEdge.open;
    const nextEdges = state.edges.map((edge) =>
      edge.id === targetEdge.id ? { ...edge, open: nextOpen } : edge
    );
    const solved = solveNetwork(state.nodes, nextEdges, state.valveModes);

    const fromNode = state.nodes.find((n) => n.id === targetEdge.from);
    const toNode = state.nodes.find((n) => n.id === targetEdge.to);
    const routeName = `${fromNode ? fromNode.label : targetEdge.from} → ${toNode ? toNode.label : targetEdge.to}`;

    return {
      ...state,
      nodes: solved.nodes,
      edges: solved.edges,
      overloadedEdgeIds: solved.overloadedEdgeIds,
      overloadedNodeIds: solved.overloadedNodeIds,
      satisfiedSinks: solved.satisfiedSinks,
      totalSinks: solved.totalSinks,
      hasCycle: solved.hasCycle,
      status: solved.status,
      moves: state.moves + 1,
      lastActionLabel: `${nextOpen ? 'Opened' : 'Closed'} line: ${routeName}.`,
      history: [...state.history, buildSnapshot(state)]
    };
  }

  if (action.type === 'CYCLE_VALVE') {
    const targetNode = state.nodes.find((node) => node.id === action.nodeId && node.type === 'valve');
    if (!targetNode) return state;

    const outgoing = state.edges.filter((edge) => edge.from === targetNode.id);
    if (outgoing.length <= 1) return state;

    const modes = ['split', ...outgoing.map((edge) => edge.id)];
    const currentMode = state.valveModes[targetNode.id] || 'split';
    const currentIdx = modes.indexOf(currentMode);
    const nextMode = modes[(currentIdx + 1) % modes.length];
    const nextValveModes = { ...state.valveModes, [targetNode.id]: nextMode };
    const solved = solveNetwork(state.nodes, state.edges, nextValveModes);

    return {
      ...state,
      nodes: solved.nodes,
      edges: solved.edges,
      valveModes: nextValveModes,
      overloadedEdgeIds: solved.overloadedEdgeIds,
      overloadedNodeIds: solved.overloadedNodeIds,
      satisfiedSinks: solved.satisfiedSinks,
      totalSinks: solved.totalSinks,
      hasCycle: solved.hasCycle,
      status: solved.status,
      moves: state.moves + 1,
      lastActionLabel: `Switched valve "${targetNode.label}" routing mode.`,
      history: [...state.history, buildSnapshot(state)]
    };
  }

  return state;
}

/**
 * Returns a structured summary of the current network outcome.
 * @param {object} state
 */
export function getOutcome(state) {
  if (!state) {
    return {
      status: 'playing',
      won: false,
      lost: false,
      satisfiedSinks: 0,
      totalSinks: 0,
      overloadedEdges: 0,
      overloadedNodes: 0,
      moves: 0,
      maxMoves: null
    };
  }

  return {
    status: state.status,
    won: state.status === 'won',
    lost: state.status === 'lost',
    satisfiedSinks: state.satisfiedSinks,
    totalSinks: state.totalSinks,
    overloadedEdges: state.overloadedEdgeIds.length,
    overloadedNodes: state.overloadedNodeIds.length,
    moves: state.moves,
    maxMoves: state.maxMoves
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
