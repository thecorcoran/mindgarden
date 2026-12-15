import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

function assertNoNaNStats(state, label) {
  assert.ok(Number.isFinite(state.totalObserved), `[${label}] totalObserved must be finite`);
  for (const stat of state.observedStats) {
    assert.ok(Number.isFinite(stat.count) && stat.count >= 0, `[${label}] count must be finite non-negative`);
    assert.ok(
      Number.isFinite(stat.percent) && stat.percent >= 0 && stat.percent <= 100,
      `[${label}] observed percent must be finite in [0, 100]`
    );
    assert.ok(
      Number.isFinite(stat.truePercent) && stat.truePercent >= 0 && stat.truePercent <= 100,
      `[${label}] truePercent must be finite in [0, 100]`
    );
  }
}

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Validate distribution weights and correctOptionId references
    for (const round of scenario.rounds) {
      let weightSum = 0;
      for (const item of round.distribution) {
        assert.ok(
          typeof item.weight === 'number' && Number.isFinite(item.weight) && item.weight > 0,
          `[${scenario.id}/${round.id}] Distribution weight for "${item.label}" must be > 0`
        );
        weightSum += item.weight;
      }
      assert.ok(weightSum > 0, `[${scenario.id}/${round.id}] Total distribution weight must be > 0`);

      const optionIds = round.options.map((o) => o.id);
      assert.ok(
        optionIds.includes(round.correctOptionId),
        `[${scenario.id}/${round.id}] correctOptionId "${round.correctOptionId}" must exist in options [${optionIds.join(', ')}]`
      );
    }

    // 2. Deterministic initialization and identical-seed sample draws
    let runA = createInitialState(scenario, createRng(777));
    let runB = createInitialState(scenario, createRng(777));
    assert.deepEqual(runA, runB, `[${scenario.id}] Initial state must be deterministic for seed 777`);
    assertNoNaNStats(runA, `${scenario.id}:init`);

    const initialActions = getAvailableActions(runA);
    assert.ok(initialActions.length >= 2, `[${scenario.id}] Must expose sampling and choice actions`);

    // Invalid option ID is safely ignored
    const afterInvalidChoice = applyAction(runA, { type: 'SUBMIT_CHOICE', optionId: 'bogus-option' });
    assert.deepEqual(afterInvalidChoice, runA, `[${scenario.id}] Invalid optionId must be safely ignored`);

    // Draw all batches on round 0 in both runs and verify byte-identical sample tallies
    const maxBatches0 = scenario.rounds[0].maxBatches;
    for (let b = 0; b < maxBatches0 + 1; b += 1) {
      runA = applyAction(runA, { type: 'DRAW_SAMPLE_BATCH' });
      runB = applyAction(runB, { type: 'DRAW_SAMPLE_BATCH' });
      assertNoNaNStats(runA, `${scenario.id}:batch-${b}`);
      assert.deepEqual(runA, runB, `[${scenario.id}] Identical seeds must produce identical draws at batch ${b}`);
    }
    assert.equal(
      runA.batchesDrawn,
      maxBatches0,
      `[${scenario.id}] batchesDrawn must cap cleanly at maxBatches`
    );

    // 3. Full playthrough submitting every round's correctOptionId reaches verified win state
    let cur = createInitialState(scenario, 123);
    for (let i = 0; i < scenario.rounds.length; i += 1) {
      const round = scenario.rounds[i];
      assert.equal(cur.phase, 'sampling', `[${scenario.id}] Round ${i} must start in sampling phase`);

      // Draw 2 sample batches per round
      cur = applyAction(cur, { type: 'DRAW_SAMPLE_BATCH' });
      cur = applyAction(cur, { type: 'DRAW_SAMPLE_BATCH' });
      assertNoNaNStats(cur, `${scenario.id}:round-${i}-sampled`);

      cur = applyAction(cur, { type: 'SUBMIT_CHOICE', optionId: round.correctOptionId });
      assert.equal(cur.phase, 'feedback', `[${scenario.id}] Submitting choice must enter feedback phase`);
      assert.equal(cur.roundResults[i].isCorrect, true, `[${scenario.id}] Correct option must score accurate`);

      cur = applyAction(cur, { type: 'NEXT_ROUND' });
    }

    const outcome = getOutcome(cur);
    assert.equal(outcome.phase, 'complete', `[${scenario.id}] Completing all rounds must enter complete phase`);
    assert.equal(outcome.won, true, `[${scenario.id}] Submitting all correctOptionIds must win`);
    assert.equal(outcome.correctCount, scenario.rounds.length, `[${scenario.id}] All rounds must be accurate`);

    // 4. Debug forceOutcome hook check
    const fresh = createInitialState(scenario, 1);
    const forcedWin = forceOutcome(fresh, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    const forcedLoss = forceOutcome(fresh, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
