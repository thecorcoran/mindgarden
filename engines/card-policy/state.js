/**
 * Headless deterministic state machine for "card-policy"
 * (Reigns / Oregon Trail style 4-meter decision engine).
 * Pure JavaScript — zero DOM, window, or browser API references.
 */

import { createRng } from '../../shared/rng.js';

function resolveRng(seedOrRng) {
  if (
    seedOrRng &&
    typeof seedOrRng === 'object' &&
    typeof seedOrRng.shuffle === 'function' &&
    typeof seedOrRng.seed === 'number'
  ) {
    return seedOrRng;
  }
  return createRng(seedOrRng ?? 1);
}

function clampMeter(value, min = 0, max = 100) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.round((min + max) / 2);
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

function buildDeckOrder(cards, totalTurns, rng) {
  const cardIds = cards.map((card) => card.id);
  const deck = [];
  while (deck.length < totalTurns) {
    const batch = rng.shuffle(cardIds);
    // Avoid immediate back-to-back duplicate card across reshuffles
    if (deck.length > 0 && batch.length > 1 && batch[0] === deck[deck.length - 1]) {
      const tmp = batch[0];
      batch[0] = batch[1];
      batch[1] = tmp;
    }
    for (const id of batch) {
      if (deck.length < totalTurns) {
        deck.push(id);
      }
    }
  }
  return deck;
}

function findCardById(cards, cardId) {
  return cards.find((c) => c.id === cardId) ?? null;
}

/**
 * Evaluates win/loss outcome from the current state.
 * @param {object} state
 * @returns {{ status: 'playing' | 'won' | 'lost', reason: string, triggerMeterId: string | null }}
 */
export function getOutcome(state) {
  if (!state || typeof state !== 'object') {
    return { status: 'lost', reason: 'Invalid game state.', triggerMeterId: null };
  }

  if (state.forcedOutcome === 'won') {
    return {
      status: 'won',
      reason: state.outcomeReason || state.winMessage || 'Forced win in debug mode.',
      triggerMeterId: null
    };
  }
  if (state.forcedOutcome === 'lost') {
    return {
      status: 'lost',
      reason: state.outcomeReason || 'Forced loss in debug mode.',
      triggerMeterId: null
    };
  }

  for (const def of state.meterDefs) {
    const raw = state.meters[def.id];
    const value = clampMeter(raw, def.min, def.max);
    if (value <= def.lowFailThreshold) {
      return {
        status: 'lost',
        reason: def.lowFailMessage,
        triggerMeterId: def.id
      };
    }
    if (value >= def.highFailThreshold) {
      return {
        status: 'lost',
        reason: def.highFailMessage,
        triggerMeterId: def.id
      };
    }
  }

  if (state.turn >= state.totalTurns || !state.currentCardId) {
    return {
      status: 'won',
      reason: state.winMessage,
      triggerMeterId: null
    };
  }

  return {
    status: 'playing',
    reason: '',
    triggerMeterId: null
  };
}

/**
 * Creates the initial deterministic state from a scenario and seed (or RNG instance).
 * @param {object} scenario
 * @param {number|string|object} [seedOrRng]
 */
export function createInitialState(scenario, seedOrRng) {
  const rng = resolveRng(seedOrRng ?? scenario.defaultSeed ?? 1);
  const meterDefs = scenario.meters.map((m) => ({ ...m }));
  const meters = {};
  for (const m of meterDefs) {
    meters[m.id] = clampMeter(m.initial, m.min, m.max);
  }

  const totalTurns = Math.max(1, Math.trunc(Number(scenario.totalTurns) || 12));
  const deck = buildDeckOrder(scenario.cards, totalTurns, rng);
  const currentCardId = deck[0] ?? null;

  const baseState = {
    engine: 'card-policy',
    scenarioId: scenario.id,
    seed: rng.seed,
    status: 'playing',
    forcedOutcome: null,
    outcomeReason: '',
    triggerMeterId: null,
    winMessage: scenario.winMessage,
    turnLabel: scenario.turnLabel || 'Turn',
    turn: 0,
    totalTurns,
    moves: 0,
    meterDefs,
    meters,
    cards: scenario.cards,
    deck,
    currentCardId,
    lastDecision: null,
    history: []
  };

  const outcome = getOutcome(baseState);
  return {
    ...baseState,
    status: outcome.status,
    outcomeReason: outcome.reason,
    triggerMeterId: outcome.triggerMeterId
  };
}

/**
 * Returns all valid actions for the current state.
 * Guarantees no deadlocks while status === 'playing'.
 * @param {object} state
 */
export function getAvailableActions(state) {
  if (!state || state.status !== 'playing') return [];
  const card = findCardById(state.cards, state.currentCardId);
  if (!card || !Array.isArray(card.choices) || card.choices.length === 0) {
    return [];
  }
  return card.choices.map((choice) => ({
    type: 'CHOOSE',
    choiceId: choice.id
  }));
}

/**
 * Applies a pure deterministic action and returns the next state.
 * Guards against NaN, out-of-bounds meter values, and invalid actions.
 * @param {object} state
 * @param {object} action
 */
export function applyAction(state, action) {
  if (!state || !action || typeof action.type !== 'string') {
    return state;
  }

  if (action.type === 'UNDO') {
    if (!Array.isArray(state.history) || state.history.length === 0) {
      return state;
    }
    const prev = state.history[state.history.length - 1];
    const nextHistory = state.history.slice(0, -1);
    const restored = {
      ...state,
      forcedOutcome: null,
      turn: prev.turn,
      moves: prev.moves,
      meters: { ...prev.meters },
      currentCardId: prev.currentCardId,
      lastDecision: prev.lastDecision,
      history: nextHistory
    };
    const outcome = getOutcome(restored);
    return {
      ...restored,
      status: outcome.status,
      outcomeReason: outcome.reason,
      triggerMeterId: outcome.triggerMeterId
    };
  }

  if (state.status !== 'playing') {
    return state;
  }

  if (action.type === 'CHOOSE') {
    const card = findCardById(state.cards, state.currentCardId);
    if (!card) return state;

    const choice = card.choices.find((c) => c.id === action.choiceId);
    if (!choice) return state;

    const nextMeters = { ...state.meters };
    const deltas = {};

    for (const def of state.meterDefs) {
      const prevVal = clampMeter(state.meters[def.id], def.min, def.max);
      const rawDelta = choice.effects?.[def.id] ?? 0;
      const safeDelta = Number.isFinite(Number(rawDelta)) ? Math.trunc(Number(rawDelta)) : 0;
      const nextVal = clampMeter(prevVal + safeDelta, def.min, def.max);
      nextMeters[def.id] = nextVal;
      deltas[def.id] = nextVal - prevVal;
    }

    const nextTurn = state.turn + 1;
    const nextCardId = nextTurn < state.totalTurns ? (state.deck[nextTurn] ?? null) : null;

    const snapshot = {
      turn: state.turn,
      moves: state.moves,
      meters: { ...state.meters },
      currentCardId: state.currentCardId,
      lastDecision: state.lastDecision
    };

    const nextState = {
      ...state,
      forcedOutcome: null,
      turn: nextTurn,
      moves: state.moves + 1,
      meters: nextMeters,
      currentCardId: nextCardId,
      lastDecision: {
        turn: nextTurn,
        cardTitle: card.title,
        choiceLabel: choice.label,
        outcomeNote: choice.outcomeNote,
        deltas
      },
      history: [...state.history, snapshot]
    };

    const outcome = getOutcome(nextState);
    return {
      ...nextState,
      status: outcome.status,
      outcomeReason: outcome.reason,
      triggerMeterId: outcome.triggerMeterId
    };
  }

  return state;
}

/**
 * Debug Drawer hook for forcing win/loss outcomes cleanly.
 * @param {object} state
 * @param {'won'|'lost'} outcome
 */
export function forceOutcome(state, outcome) {
  if (outcome !== 'won' && outcome !== 'lost') return state;
  const reason =
    outcome === 'won'
      ? state.winMessage || 'Forced win in debug mode.'
      : 'Forced loss in debug mode.';
  return {
    ...state,
    forcedOutcome: outcome,
    status: outcome,
    outcomeReason: reason,
    triggerMeterId: null
  };
}
