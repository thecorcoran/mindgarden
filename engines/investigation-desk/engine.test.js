import assert from 'node:assert/strict';
import {
  createInitialState,
  getAvailableActions,
  applyAction,
  getOutcome,
  forceOutcome
} from './state.js';

export async function runEngineTests({ scenarios, createRng }) {
  let passed = 0;

  for (const scenario of scenarios) {
    // 1. Validate that every flagged case has a valid correctReasonId in flagReasons
    for (const c of scenario.cases) {
      if (c.correctVerdict === 'flag') {
        assert.ok(
          typeof c.correctReasonId === 'string' && c.correctReasonId.length > 0,
          `[${scenario.id}/${c.id}] Flagged case must specify correctReasonId`
        );
        const reasonIds = c.flagReasons.map((r) => r.id);
        assert.ok(
          reasonIds.includes(c.correctReasonId),
          `[${scenario.id}/${c.id}] correctReasonId "${c.correctReasonId}" must exist in flagReasons [${reasonIds.join(', ')}]`
        );
      }
    }

    // 2. Deterministic initialization
    const stateA = createInitialState(scenario, createRng(42));
    const stateB = createInitialState(scenario, createRng(42));
    assert.deepEqual(stateA, stateB, `[${scenario.id}] Initial state must be deterministic for seed 42`);
    assert.equal(stateA.status, 'playing', `[${scenario.id}] Must start in playing state`);
    assert.equal(stateA.phase, 'reviewing', `[${scenario.id}] Must start in reviewing phase`);

    const initialActions = getAvailableActions(stateA);
    assert.ok(initialActions.length >= 2, `[${scenario.id}] Must expose approve and flag actions`);

    // 3. Invalid & edge-case actions must never throw and must safely preserve state
    const badFlagNoReason = applyAction(stateA, { type: 'SUBMIT_VERDICT', verdict: 'flag', reasonId: null });
    assert.deepEqual(badFlagNoReason, stateA, `[${scenario.id}] Flag without reasonId must be rejected cleanly`);

    const badFlagUnknownReason = applyAction(stateA, {
      type: 'SUBMIT_VERDICT',
      verdict: 'flag',
      reasonId: 'nonexistent-reason'
    });
    assert.deepEqual(badFlagUnknownReason, stateA, `[${scenario.id}] Flag with invalid reasonId must be rejected cleanly`);

    const badVerdict = applyAction(stateA, { type: 'SUBMIT_VERDICT', verdict: 'maybe' });
    assert.deepEqual(badVerdict, stateA, `[${scenario.id}] Invalid verdict must be rejected cleanly`);

    const badReview = applyAction(stateA, { type: 'REVIEW_CASE', index: 999 });
    assert.deepEqual(badReview, stateA, `[${scenario.id}] Out-of-range REVIEW_CASE must be rejected cleanly`);

    // Tab switching and bookmarking
    const secondTabId = scenario.referenceDocs[1].id;
    const afterTab = applyAction(stateA, { type: 'SELECT_TAB', tabId: secondTabId });
    assert.equal(afterTab.activeTabId, secondTabId, `[${scenario.id}] SELECT_TAB must switch activeTabId`);

    const afterBookmark = applyAction(afterTab, { type: 'TOGGLE_BOOKMARK', itemKey: `${secondTabId}:0:0` });
    assert.ok(
      afterBookmark.bookmarkedItems.includes(`${secondTabId}:0:0`),
      `[${scenario.id}] TOGGLE_BOOKMARK must store bookmarked reference item`
    );

    // 4. Ground-truth playthrough reaches verified win state cleanly
    let cur = createInitialState(scenario, 1);
    for (let i = 0; i < scenario.cases.length; i += 1) {
      const c = scenario.cases[i];
      assert.equal(cur.phase, 'reviewing', `[${scenario.id}] Case ${i} must be in reviewing phase`);

      cur = applyAction(cur, {
        type: 'SUBMIT_VERDICT',
        verdict: c.correctVerdict,
        reasonId: c.correctVerdict === 'flag' ? c.correctReasonId : null
      });
      assert.equal(cur.phase, 'feedback', `[${scenario.id}] Submitting verdict must enter feedback phase`);
      assert.equal(cur.results[i].isCorrect, true, `[${scenario.id}] Ground-truth verdict must score as correct`);

      cur = applyAction(cur, { type: 'NEXT_CASE' });
    }

    const outcome = getOutcome(cur);
    assert.equal(outcome.phase, 'complete', `[${scenario.id}] Finishing all cases must enter complete phase`);
    assert.equal(outcome.won, true, `[${scenario.id}] Submitting all ground-truth verdicts must win`);
    assert.equal(outcome.correctCount, scenario.cases.length, `[${scenario.id}] All cases must be marked correct`);

    // 5. Debug forceOutcome hook check
    const forcedWin = forceOutcome(stateA, 'won');
    assert.equal(forcedWin.status, 'won', `[${scenario.id}] forceOutcome('won') must set status='won'`);
    const forcedLoss = forceOutcome(stateA, 'lost');
    assert.equal(forcedLoss.status, 'lost', `[${scenario.id}] forceOutcome('lost') must set status='lost'`);

    passed += 1;
  }

  return { passed, total: scenarios.length };
}
