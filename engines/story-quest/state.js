/**
 * Headless deterministic state engine for "story-quest".
 * Pure JavaScript — zero DOM, SVG, Canvas, or browser API imports.
 */

function resolveSeed(seedOrRng, fallback = 1) {
  if (typeof seedOrRng === 'object' && seedOrRng !== null && 'seed' in seedOrRng) {
    return seedOrRng.seed;
  }
  if (seedOrRng !== undefined && seedOrRng !== null && seedOrRng !== '') {
    return seedOrRng;
  }
  return fallback;
}

function addUnique(list, value) {
  if (!value || list.includes(value)) return [...list];
  return [...list, value];
}

function isChoiceUnlocked(choice, items, flags) {
  if (choice.requiresItem && !items.includes(choice.requiresItem)) {
    return false;
  }
  if (choice.requiresFlag && !flags.includes(choice.requiresFlag)) {
    return false;
  }
  return true;
}

function buildSnapshot(state) {
  return {
    currentNodeId: state.currentNodeId,
    items: [...state.items],
    flags: [...state.flags],
    visitedNodes: [...state.visitedNodes],
    moves: state.moves,
    status: state.status,
    lastDiscovery: state.lastDiscovery
  };
}

function computeNodeStatus(node) {
  if (node && node.isEnding && node.endingType === 'win') {
    return 'won';
  }
  return 'playing';
}

/**
 * Creates the initial deterministic state from a scenario JSON object and seed/RNG.
 * @param {object} scenario
 * @param {number|string|{ seed: number }} [seed]
 */
export function createInitialState(scenario, seed) {
  const resolvedSeed = resolveSeed(seed, scenario.defaultSeed ?? 1);
  const startNodeId = scenario.startNodeId;
  const nodes = scenario.nodes || {};
  const startNode = nodes[startNodeId] || null;
  const initialItems = Array.isArray(scenario.initialItems) ? [...scenario.initialItems] : [];
  const initialFlags = Array.isArray(scenario.initialFlags) ? [...scenario.initialFlags] : [];

  return {
    engine: 'story-quest',
    scenarioId: scenario.id,
    seed: resolvedSeed,
    storyTitle: scenario.storyTitle || scenario.title,
    nodes,
    totalNodes: Object.keys(nodes).length,
    currentNodeId: startNodeId,
    items: initialItems,
    flags: initialFlags,
    visitedNodes: startNodeId ? [startNodeId] : [],
    history: [],
    status: computeNodeStatus(startNode),
    lastDiscovery: '',
    showHint: false,
    moves: 0
  };
}

/**
 * Returns deterministic available actions for bots, automated QA, and Debug Step.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status === 'won' || state.status === 'lost') return [];
  const node = state.nodes[state.currentNodeId];
  if (!node) return [];

  const actions = [];
  for (const choice of node.choices || []) {
    if (isChoiceUnlocked(choice, state.items, state.flags)) {
      actions.push({ type: 'CHOOSE', choiceId: choice.id });
    }
  }

  if (actions.length === 0 && state.history.length > 0) {
    actions.push({ type: 'STEP_BACK' });
  }

  return actions;
}

/**
 * Applies a pure deterministic state transition.
 * Supports: CHOOSE, STEP_BACK, JUMP_NODE, TOGGLE_HINT.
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

  if (action.type === 'STEP_BACK') {
    if (!state.history || state.history.length === 0) return state;
    const prev = state.history[state.history.length - 1];
    return {
      ...state,
      currentNodeId: prev.currentNodeId,
      items: [...prev.items],
      flags: [...prev.flags],
      visitedNodes: [...prev.visitedNodes],
      moves: prev.moves,
      status: prev.status,
      lastDiscovery: prev.lastDiscovery,
      history: state.history.slice(0, -1)
    };
  }

  if (action.type === 'JUMP_NODE') {
    if (typeof action.nodeId !== 'string' || !state.nodes[action.nodeId]) {
      return state;
    }
    const targetNode = state.nodes[action.nodeId];
    return {
      ...state,
      currentNodeId: action.nodeId,
      visitedNodes: addUnique(state.visitedNodes, action.nodeId),
      status: computeNodeStatus(targetNode),
      lastDiscovery: `Jumped to scene "${targetNode.title}".`,
      history: [...state.history, buildSnapshot(state)]
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'CHOOSE') {
    const currentNode = state.nodes[state.currentNodeId];
    if (!currentNode || !Array.isArray(currentNode.choices)) return state;

    const choice = currentNode.choices.find((c) => c.id === action.choiceId);
    if (!choice) return state;
    if (!isChoiceUnlocked(choice, state.items, state.flags)) return state;

    const nextNode = state.nodes[choice.nextNodeId];
    if (!nextNode) return state;

    const gainedNewItem = Boolean(choice.grantsItem && !state.items.includes(choice.grantsItem));
    const nextItems = choice.grantsItem ? addUnique(state.items, choice.grantsItem) : [...state.items];
    const nextFlags = choice.setsFlag ? addUnique(state.flags, choice.setsFlag) : [...state.flags];
    const nextVisited = addUnique(state.visitedNodes, choice.nextNodeId);
    const nextStatus = computeNodeStatus(nextNode);

    return {
      ...state,
      currentNodeId: choice.nextNodeId,
      items: nextItems,
      flags: nextFlags,
      visitedNodes: nextVisited,
      status: nextStatus,
      moves: state.moves + 1,
      lastDiscovery: gainedNewItem ? `Added to backpack: ${choice.grantsItem}` : '',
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
    return {
      status: 'playing',
      outcome: 'playing',
      won: false,
      currentNodeId: null,
      itemsCount: 0,
      visitedCount: 0,
      totalNodes: 0,
      moves: 0
    };
  }

  const won = state.status === 'won';
  return {
    status: state.status,
    outcome: won ? 'win' : 'playing',
    won,
    currentNodeId: state.currentNodeId,
    itemsCount: state.items.length,
    visitedCount: state.visitedNodes.length,
    totalNodes: state.totalNodes,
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
  if (outcome === 'won') {
    const winNodeEntry = Object.entries(state.nodes).find(
      ([, node]) => node.isEnding && node.endingType === 'win'
    );
    if (winNodeEntry) {
      return {
        ...state,
        currentNodeId: winNodeEntry[0],
        visitedNodes: addUnique(state.visitedNodes, winNodeEntry[0]),
        status: 'won'
      };
    }
  }
  return { ...state, status: outcome };
}
