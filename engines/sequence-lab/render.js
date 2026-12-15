/**
 * Responsive DOM renderer for "sequence-lab" (Function Machine / Rule Discovery).
 * Strictly decoupled from state transition logic — dispatches plain action objects.
 */

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderGame(container, state, scenario, dispatch) {
  const stage = state.stages[state.currentStageIndex] || state.stages[0];
  const progress = state.stageProgress[state.currentStageIndex];
  const solvedCount = state.stageProgress.filter((p) => p.solved).length;
  const probesLeft = Math.max(0, stage.probeBudget - progress.probes.length);
  const isPlaying = state.status === 'playing';

  let bannerClass = 'status-banner';
  let statusText = state.feedbackMessage || state.briefing;

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || statusText;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText = 'Puzzle ended (forced loss in debug mode). Click Restart to try again.';
  } else if (progress.solved) {
    bannerClass = 'status-banner status-banner--won';
  } else if (progress.wrongIndices.length > 0) {
    bannerClass = 'status-banner status-banner--lost';
  }

  const stepperHtml = state.stages
    .map((s, idx) => {
      const p = state.stageProgress[idx];
      const isCurrent = idx === state.currentStageIndex;
      const cls = [
        'seq-step',
        isCurrent ? 'seq-step--active' : '',
        p.solved ? 'seq-step--solved' : ''
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <button
          type="button"
          class="${cls}"
          data-jump-stage="${idx}"
          aria-current="${isCurrent ? 'step' : 'false'}"
        >
          <span class="seq-step__num">${p.solved ? '✓' : idx + 1}</span>
          <span class="seq-step__label">${escapeHtml(s.title)}</span>
        </button>
      `;
    })
    .join('');

  const examplesHtml = stage.examples
    .map(
      (ex) => `
        <div class="seq-io-card">
          <span class="seq-io-card__in">${ex.input}</span>
          <span class="seq-io-card__arrow" aria-hidden="true">→</span>
          <span class="seq-io-card__out">${ex.output}</span>
        </div>
      `
    )
    .join('');

  const probesHtml =
    progress.probes.length > 0
      ? progress.probes
          .map(
            (pr) => `
              <div class="seq-io-card seq-io-card--probe">
                <span class="seq-io-card__in">${pr.input}</span>
                <span class="seq-io-card__arrow" aria-hidden="true">→</span>
                <span class="seq-io-card__out">${pr.output}</span>
              </div>
            `
          )
          .join('')
      : '<p class="brand__subtitle" style="margin: 0;">No probes tested yet — enter any integer to observe how the machine transforms it.</p>';

  const challengesHtml = stage.challenges
    .map((ch, slotIdx) => {
      const val = progress.draftAnswers[slotIdx] ?? '';
      const isWrong = progress.wrongIndices.includes(slotIdx);
      const inputCls = [
        'seq-answer-input',
        isWrong ? 'seq-answer-input--wrong' : '',
        progress.solved ? 'seq-answer-input--solved' : ''
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <label class="seq-challenge-row">
          <span class="seq-challenge-in">Input <strong>${ch.input}</strong></span>
          <span class="seq-io-card__arrow" aria-hidden="true">→</span>
          <input
            type="number"
            step="1"
            class="${inputCls}"
            data-challenge-slot="${slotIdx}"
            value="${escapeHtml(val)}"
            placeholder="?"
            aria-label="Predicted output for input ${ch.input}"
            ${progress.solved || !isPlaying ? 'disabled' : ''}
          />
          ${isWrong ? '<span class="seq-slot-note">Try again</span>' : progress.solved ? '<span class="seq-slot-ok">✓</span>' : ''}
        </label>
      `;
    })
    .join('');

  const hasNextUnsolved = state.stageProgress.some((p) => !p.solved);

  container.innerHTML = `
    <p class="puzzle-intro">${escapeHtml(state.briefing)}</p>

    <div class="${bannerClass}" role="status">
      <strong>${escapeHtml(statusText)}</strong>
      <div class="flow-metrics">
        <span class="pill pill--accent">Stage ${state.currentStageIndex + 1} of ${state.totalStages}</span>
        <span class="pill ${solvedCount === state.totalStages ? 'pill--success' : ''}">
          Solved: ${solvedCount} / ${state.totalStages}
        </span>
      </div>
    </div>

    <nav class="seq-stepper" aria-label="Machine stages">
      ${stepperHtml}
    </nav>

    <div class="seq-machine">
      <div class="seq-machine__header">
        <div>
          <h2 class="seq-machine__title">${escapeHtml(stage.title)}</h2>
          <p class="seq-machine__prompt">${escapeHtml(stage.prompt)}</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Pattern Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}

      <div class="seq-grid">
        <section class="seq-panel" aria-label="Known examples">
          <h3 class="seq-panel__title">Observed Examples (Input → Output)</h3>
          <div class="seq-io-list">${examplesHtml}</div>
        </section>

        <section class="seq-panel" aria-label="Test probe machine">
          <div class="seq-panel__header">
            <h3 class="seq-panel__title">Test Probe Machine</h3>
            <span class="pill">Probes Left: ${probesLeft} / ${stage.probeBudget}</span>
          </div>

          <form class="seq-probe-form" data-probe-form>
            <input
              type="number"
              step="1"
              min="${stage.probeMin}"
              max="${stage.probeMax}"
              class="seq-probe-input"
              data-probe-input
              value="${escapeHtml(state.probeDraft)}"
              placeholder="${stage.probeMin}–${stage.probeMax}"
              aria-label="Test probe integer between ${stage.probeMin} and ${stage.probeMax}"
              ${probesLeft === 0 || progress.solved || !isPlaying ? 'disabled' : ''}
            />
            <button
              type="submit"
              class="btn btn--secondary btn--sm"
              ${probesLeft === 0 || progress.solved || !isPlaying ? 'disabled' : ''}
            >
              Run Probe
            </button>
          </form>

          <div class="seq-io-list" style="margin-top: 0.75rem;">
            ${probesHtml}
          </div>
        </section>
      </div>

      <section class="seq-panel seq-panel--challenge" aria-label="Challenge predictions">
        <h3 class="seq-panel__title">Predict the Missing Outputs</h3>
        <form class="seq-challenge-form" data-challenge-form>
          <div class="seq-challenge-list">
            ${challengesHtml}
          </div>

          ${
            !progress.solved && isPlaying
              ? `<div class="desk-submit-row" style="margin-top: 0.85rem;">
                  <button type="submit" class="btn btn--primary">Verify Predictions</button>
                </div>`
              : ''
          }
        </form>

        ${
          progress.solved
            ? `<div class="seq-rule-reveal" role="region" aria-label="Discovered rule">
                <strong>✓ Rule Discovered:</strong>
                <p style="margin: 0.3rem 0 0;">${escapeHtml(stage.ruleExplanation)}</p>
                ${
                  hasNextUnsolved
                    ? `<div style="margin-top: 0.75rem;">
                        <button type="button" class="btn btn--primary btn--sm" data-next-stage>Next Stage →</button>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }
      </section>
    </div>
  `;

  for (const stepBtn of container.querySelectorAll('[data-jump-stage]')) {
    stepBtn.addEventListener('click', () => {
      dispatch({ type: 'JUMP_STAGE', index: Number(stepBtn.dataset.jumpStage) });
    });
  }

  const probeForm = container.querySelector('[data-probe-form]');
  const probeInput = container.querySelector('[data-probe-input]');
  if (probeForm && probeInput) {
    probeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      dispatch({ type: 'TEST_PROBE', input: probeInput.value });
    });
  }

  const challengeForm = container.querySelector('[data-challenge-form]');
  if (challengeForm) {
    challengeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const inputs = [...challengeForm.querySelectorAll('[data-challenge-slot]')];
      const answers = inputs.map((el) => el.value);
      dispatch({ type: 'SUBMIT_CHALLENGES', answers });
    });
  }

  container.querySelector('[data-next-stage]')?.addEventListener('click', () => {
    dispatch({ type: 'NEXT_STAGE' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
