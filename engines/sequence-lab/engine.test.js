import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  evaluateRule,
  forceOutcome
} from './state.js';

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Mathematical verification: every example and challenge matches evaluateRule()
    for (const stage of scenario.stages) {
      for (const ex of stage.examples) {
        const computed = evaluateRule(stage.ruleType, stage.ruleParams, ex.input);
        assert.ok(Number.isFinite(computed), `[${scenario.id}/${stage.id}] evaluateRule must return finite number`);
        assert.equal(
          computed,
          ex.output,
          `[${scenario.id}/${stage.id}] Example input ${ex.input}: expected ${ex.output}, evaluateRule returned ${computed}`
        );
      }
      for (const ch of stage.challenges) {
        const computed = evaluateRule(stage.ruleType, stage.ruleParams, ch.input);
        assert.ok(Number.isFinite(computed), `[${scenario.id}/${stage.id}] evaluateRule must return finite number`);
        assert.equal(
          computed,
          ch.expectedOutput,
          `[${scenario.id}/${stage.id}] Challenge input ${ch.input}: expected ${ch.expectedOutput}, evaluateRule returned ${computed}`
        );
      }
    }

    // 2. Deterministic initialization
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Must start in playing state`);

    const initialActions = getAvailableActions(stateA);
    assert.ok(initialActions.length > 0, `[${scenario.id}] Must expose available actions`);

    // 3. Probes, invalid inputs, and wrong guesses never throw or produce NaN
    const stage0 = scenario.stages[0];
    let probeState = applyAction(stateA, { type: 'TEST_PROBE', input: stage0.probeMin });
    assert.equal(probeState.stageProgress[0].probes.length, 1, `[${scenario.id}] Valid probe should record result`);
    assert.ok(
      Number.isFinite(probeState.stageProgress[0].probes[0].output),
      `[${scenario.id}] Probe output must be finite`
    );

    // Out-of-bounds & non-integer probes handled safely
    const badProbeOob = applyAction(probeState, { type: 'TEST_PROBE', input: stage0.probeMax + 50 });
    assert.equal(badProbeOob.stageProgress[0].probes.length, 1, `[${scenario.id}] Out-of-range probe ignored safely`);
    const badProbeNan = applyAction(probeState, { type: 'TEST_PROBE', input: 'abc' });
    assert.equal(badProbeNan.stageProgress[0].probes.length, 1, `[${scenario.id}] Non-numeric probe ignored safely`);

    // Wrong prediction flags slot without crashing or winning
    const wrongAnswers = stage0.challenges.map((c) => c.expectedOutput + 999);
    const afterWrong = applyAction(probeState, { type: 'SUBMIT_CHALLENGES', answers: wrongAnswers });
    assert.equal(afterWrong.stageProgress[0].solved, false, `[${scenario.id}] Wrong guesses must not solve stage`);
    assert.equal(
      afterWrong.stageProgress[0].wrongIndices.length,
      stage0.challenges.length,
      `[${scenario.id}] Wrong guesses must flag mismatched slots`
    );

    // 4. Full ground-truth playthrough across all stages reaches verified win state
    let cur = createInitialState(scenario, 1);
    for (let i = 0; i < scenario.stages.length; i += 1) {
      const st = scenario.stages[i];
      cur = applyAction(cur, {
        type: 'SUBMIT_CHALLENGES',
        answers: st.challenges.map((c) => c.expectedOutput)
      });
      assert.equal(cur.stageProgress[i].solved, true, `[${scenario.id}] Stage ${i} must solve on exact answers`);
      if (i < scenario.stages.length - 1) {
        cur = applyAction(cur, { type: 'NEXT_STAGE' });
      }
    }

    const outcome = getOutcome(cur);
    assert.equal(outcome.won, true, `[${scenario.id}] Solving all stages must reach won state`);
    assert.equal(outcome.solvedStages, scenario.stages.length, `[${scenario.id}] All stages must be solved`);

    // 5. Debug forceOutcome hook check
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
