/**
 * Calm, scientific DOM renderer for "probability-lab".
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
  const round = state.rounds[state.currentRoundIndex] || state.rounds[0];
  const roundResult = state.roundResults[state.currentRoundIndex] || null;
  const correctCount = state.roundResults.filter((r) => r && r.isCorrect).length;
  const batchesLeft = Math.max(0, round.maxBatches - state.batchesDrawn);
  const isSampling = state.phase === 'sampling' && state.status === 'playing';
  const showTrueOdds = state.phase === 'feedback' || state.phase === 'complete';

  let bannerClass = 'status-banner';
  let statusText = state.briefing || scenario.description;

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || `Survey complete (${correctCount}/${state.totalRounds} accurate)!`;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText =
      scenario.loseMessage ||
      `Completed with ${correctCount}/${state.totalRounds} accurate decisions (need ${state.passingScore}). Click Restart to run a fresh survey.`;
  }

  const stepperHtml = state.rounds
    .map((r, idx) => {
      const res = state.roundResults[idx];
      const isCurrent = idx === state.currentRoundIndex && state.phase !== 'complete';
      const cls = [
        'seq-step',
        isCurrent ? 'seq-step--active' : '',
        res ? (res.isCorrect ? 'seq-step--solved' : 'prob-step--wrong') : ''
      ]
        .filter(Boolean)
        .join(' ');
      const mark = res ? (res.isCorrect ? '✓' : '✕') : String(idx + 1);
      return `
        <span class="${cls}" aria-current="${isCurrent ? 'step' : 'false'}">
          <span class="seq-step__num">${mark}</span>
          <span class="seq-step__label">${escapeHtml(r.title)}</span>
        </span>
      `;
    })
    .join('');

  const barsHtml = state.observedStats
    .map((stat) => {
      const widthPct = Math.min(100, Math.max(0, stat.percent));
      const truePct = Math.min(100, Math.max(0, stat.truePercent));
      return `
        <div class="prob-bar-row">
          <div class="prob-bar-row__meta">
            <span class="prob-bar-row__label">
              <span class="prob-bar-dot" style="background: ${escapeHtml(stat.color)};"></span>
              ${escapeHtml(stat.label)}
            </span>
            <span class="prob-bar-row__values">
              <strong>${stat.count}</strong> (${stat.percent.toFixed(1)}%)
              ${showTrueOdds ? `<span class="prob-true-tag">True: ${truePct.toFixed(1)}%</span>` : ''}
            </span>
          </div>
          <div class="prob-bar-track" role="presentation">
            <div
              class="prob-bar-fill"
              style="width: ${widthPct}%; background: ${escapeHtml(stat.color)};"
            ></div>
            ${
              showTrueOdds
                ? `<div class="prob-bar-marker" style="left: ${truePct}%;" title="True underlying probability: ${truePct.toFixed(1)}%"></div>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  let decisionAreaHtml = '';
  if (state.phase === 'sampling' && state.status === 'playing') {
    const optionsHtml = round.options
      .map(
        (opt) => `
          <button
            type="button"
            class="prob-option-card"
            data-submit-choice="${escapeHtml(opt.id)}"
          >
            <strong class="prob-option-card__title">${escapeHtml(opt.label)}</strong>
            <span class="prob-option-card__detail">${escapeHtml(opt.detail)}</span>
          </button>
        `
      )
      .join('');

    decisionAreaHtml = `
      <section class="prob-section" aria-label="Decision options">
        <h3 class="seq-panel__title">Choose the Best Data-Backed Action</h3>
        <div class="prob-options-grid">${optionsHtml}</div>
      </section>
    `;
  } else if (state.phase === 'feedback' && roundResult) {
    const chosenOpt = round.options.find((o) => o.id === roundResult.optionId);
    const correctOpt = round.options.find((o) => o.id === round.correctOptionId);
    const isLast = state.currentRoundIndex >= state.totalRounds - 1;

    decisionAreaHtml = `
      <section
        class="desk-feedback ${roundResult.isCorrect ? 'desk-feedback--correct' : 'desk-feedback--wrong'}"
        role="region"
        aria-label="True odds and explanation"
      >
        <div class="desk-feedback__header">
          <strong>${roundResult.isCorrect ? '✓ Strong Data Decision — True Odds & Why' : '✕ Not Optimal — True Odds & Why'}</strong>
          <span class="pill">Chosen: ${escapeHtml(chosenOpt ? chosenOpt.label : roundResult.optionId)}</span>
        </div>
        ${
          !roundResult.isCorrect && correctOpt
            ? `<p class="desk-feedback__copy"><strong>Best choice:</strong> ${escapeHtml(correctOpt.label)}</p>`
            : ''
        }
        <p class="desk-feedback__copy">${escapeHtml(round.explanation)}</p>
        <div class="desk-submit-row">
          <button type="button" class="btn btn--primary" data-next-round>
            ${isLast ? 'View Final Field Report →' : 'Next Round →'}
          </button>
        </div>
      </section>
    `;
  } else if (state.phase === 'complete') {
    const summaryRows = state.rounds
      .map((r, idx) => {
        const res = state.roundResults[idx];
        const ok = Boolean(res && res.isCorrect);
        return `
          <li class="desk-summary-item">
            <span class="pill ${ok ? 'pill--success' : 'flow-pill--danger'}">${ok ? '✓ Accurate' : '✕ Missed'}</span>
            <div>
              <strong>${escapeHtml(r.title)}</strong>
              <p class="desk-summary-item__exp">${escapeHtml(r.explanation)}</p>
            </div>
          </li>
        `;
      })
      .join('');

    decisionAreaHtml = `
      <section class="desk-summary" aria-label="Final report">
        <h3 class="desk-summary__title">Final Field Report — ${correctCount} / ${state.totalRounds} Accurate (Pass: ${state.passingScore})</h3>
        <ul class="desk-summary-list">${summaryRows}</ul>
      </section>
    `;
  }

  container.innerHTML = `
    <div class="${bannerClass}" role="status">
      <div>
        <div class="desk-banner-title">${escapeHtml(state.labTitle)}</div>
        <div>${escapeHtml(statusText)}</div>
      </div>
      <div class="flow-metrics">
        <span class="pill pill--accent">Round ${state.currentRoundIndex + 1} of ${state.totalRounds}</span>
        <span class="pill ${correctCount >= state.passingScore ? 'pill--success' : ''}">
          Score: ${correctCount} / ${state.totalRounds}
        </span>
      </div>
    </div>

    <div class="seq-stepper" aria-label="Round progress">
      ${stepperHtml}
    </div>

    <div class="prob-lab">
      <div class="seq-machine__header">
        <div>
          <h2 class="seq-machine__title">${escapeHtml(round.title)}</h2>
          <p class="seq-machine__prompt">${escapeHtml(round.prompt)}</p>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Data Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}

      <section class="seq-panel" aria-label="Observed frequency chart">
        <div class="seq-panel__header">
          <h3 class="seq-panel__title">Observed Frequency Chart (n = ${state.totalObserved})</h3>
          <div class="flow-metrics">
            <span class="pill">Batches Left: ${batchesLeft} / ${round.maxBatches}</span>
            ${
              isSampling
                ? `<button
                    type="button"
                    class="btn btn--primary btn--sm"
                    data-draw-batch
                    ${batchesLeft === 0 ? 'disabled' : ''}
                  >
                    Draw Sample Batch (+${round.sampleBatchSize})
                  </button>`
                : ''
            }
          </div>
        </div>

        <div class="prob-chart">
          ${barsHtml}
        </div>
      </section>

      ${decisionAreaHtml}
    </div>
  `;

  container.querySelector('[data-draw-batch]')?.addEventListener('click', () => {
    dispatch({ type: 'DRAW_SAMPLE_BATCH' });
  });

  for (const optBtn of container.querySelectorAll('[data-submit-choice]')) {
    optBtn.addEventListener('click', () => {
      dispatch({ type: 'SUBMIT_CHOICE', optionId: optBtn.dataset.submitChoice });
    });
  }

  container.querySelector('[data-next-round]')?.addEventListener('click', () => {
    dispatch({ type: 'NEXT_ROUND' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
