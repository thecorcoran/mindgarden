/**
 * Responsive two-pane DOM renderer for "investigation-desk".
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
  const currentCase = state.cases[state.currentCaseIndex] || state.cases[0];
  const currentResult = state.results[state.currentCaseIndex] || null;
  const activeDoc =
    state.referenceDocs.find((d) => d.id === state.activeTabId) || state.referenceDocs[0];

  const completedCount = state.results.filter(Boolean).length;
  const correctCount = state.results.filter((r) => r && r.isCorrect).length;
  const canSubmit =
    state.phase === 'reviewing' &&
    (state.draftVerdict === 'approve' ||
      (state.draftVerdict === 'flag' && Boolean(state.draftReasonId)));

  let bannerClass = 'status-banner';
  let statusText = state.roleBriefing || scenario.description;

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || `Audit passed (${correctCount}/${state.totalCases} verified)!`;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText =
      scenario.loseMessage ||
      `Completed with ${correctCount}/${state.totalCases} accurate findings (need ${state.passingScore}). Click Restart to try again.`;
  }

  const casePipsHtml = state.cases
    .map((c, idx) => {
      const res = state.results[idx];
      const isCurrent = idx === state.currentCaseIndex && state.phase !== 'complete';
      const pipClass = [
        'desk-pip',
        isCurrent ? 'desk-pip--active' : '',
        res ? (res.isCorrect ? 'desk-pip--correct' : 'desk-pip--wrong') : ''
      ]
        .filter(Boolean)
        .join(' ');
      const mark = res ? (res.isCorrect ? '✓' : '✕') : String(idx + 1);
      return `
        <button
          type="button"
          class="${pipClass}"
          data-review-case="${idx}"
          title="Case ${idx + 1}: ${escapeHtml(c.title)}"
          aria-label="Inspect Case ${idx + 1}: ${escapeHtml(c.title)}"
        >${mark}</button>
      `;
    })
    .join('');

  const fieldsHtml = currentCase.fields
    .map(
      (field) => `
        <div class="desk-field">
          <dt class="desk-field__label">${escapeHtml(field.label)}</dt>
          <dd class="desk-field__value">${escapeHtml(field.value)}</dd>
        </div>
      `
    )
    .join('');

  let leftActionAreaHtml = '';
  if (state.phase === 'reviewing') {
    const reasonsHtml =
      state.draftVerdict === 'flag'
        ? `
          <div class="desk-reasons" role="radiogroup" aria-label="Select the specific discrepancy">
            <p class="desk-reasons__prompt">Select the exact discrepancy you found:</p>
            ${currentCase.flagReasons
              .map((reason) => {
                const selected = state.draftReasonId === reason.id;
                return `
                  <button
                    type="button"
                    class="desk-reason-btn ${selected ? 'desk-reason-btn--selected' : ''}"
                    data-select-reason="${escapeHtml(reason.id)}"
                    role="radio"
                    aria-checked="${selected ? 'true' : 'false'}"
                  >
                    <span class="desk-reason-btn__dot" aria-hidden="true">${selected ? '●' : '○'}</span>
                    <span>${escapeHtml(reason.label)}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    leftActionAreaHtml = `
      <div class="desk-verdict-box">
        <div class="desk-verdict-choices" role="group" aria-label="Choose verdict">
          <button
            type="button"
            class="btn btn--sm ${state.draftVerdict === 'approve' ? 'btn--success' : 'btn--secondary'}"
            data-select-verdict="approve"
            aria-pressed="${state.draftVerdict === 'approve' ? 'true' : 'false'}"
          >
            ✓ Approve Document
          </button>
          <button
            type="button"
            class="btn btn--sm ${state.draftVerdict === 'flag' ? 'btn--danger' : 'btn--secondary'}"
            data-select-verdict="flag"
            aria-pressed="${state.draftVerdict === 'flag' ? 'true' : 'false'}"
          >
            ⚑ Flag Discrepancy
          </button>
        </div>

        ${reasonsHtml}

        <div class="desk-submit-row">
          <button type="button" class="btn btn--primary" data-submit-verdict ${canSubmit ? '' : 'disabled'}>
            Submit Finding
          </button>
          <button type="button" class="btn btn--ghost btn--sm" data-hint>
            ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
          </button>
        </div>
      </div>
    `;
  } else if (state.phase === 'feedback' && currentResult) {
    const isLast = completedCount >= state.totalCases;
    const chosenReason = currentCase.flagReasons.find((r) => r.id === currentResult.reasonId);
    leftActionAreaHtml = `
      <div class="desk-feedback ${currentResult.isCorrect ? 'desk-feedback--correct' : 'desk-feedback--wrong'}" role="region" aria-label="Evidence feedback">
        <div class="desk-feedback__header">
          <strong>${currentResult.isCorrect ? '✓ Accurate Finding' : '✕ Discrepancy Missed'}</strong>
          <span class="pill">
            Your ruling: ${currentResult.verdict === 'approve' ? 'Approve' : `Flag (${chosenReason ? chosenReason.label : currentResult.reasonId})`}
          </span>
        </div>
        <p class="desk-feedback__copy">${escapeHtml(currentCase.explanation)}</p>
        <div class="desk-submit-row">
          <button type="button" class="btn btn--primary" data-next-case>
            ${isLast ? 'View Final Audit Summary →' : 'Next Case →'}
          </button>
        </div>
      </div>
    `;
  } else if (state.phase === 'complete') {
    const summaryRows = state.cases
      .map((c, idx) => {
        const res = state.results[idx];
        const ok = Boolean(res && res.isCorrect);
        return `
          <li class="desk-summary-item">
            <span class="pill ${ok ? 'pill--success' : 'flow-pill--danger'}">${ok ? '✓ Verified' : '✕ Missed'}</span>
            <div>
              <strong>${escapeHtml(c.title)}</strong>
              <p class="desk-summary-item__exp">${escapeHtml(c.explanation)}</p>
            </div>
          </li>
        `;
      })
      .join('');

    leftActionAreaHtml = `
      <div class="desk-summary">
        <h3 class="desk-summary__title">Final Audit Report — ${correctCount} / ${state.totalCases} Accurate (Pass: ${state.passingScore})</h3>
        <ul class="desk-summary-list">${summaryRows}</ul>
      </div>
    `;
  }

  const tabsHtml = state.referenceDocs
    .map((doc) => {
      const isActive = activeDoc && doc.id === activeDoc.id;
      return `
        <button
          type="button"
          role="tab"
          class="desk-tab ${isActive ? 'desk-tab--active' : ''}"
          data-select-tab="${escapeHtml(doc.id)}"
          aria-selected="${isActive ? 'true' : 'false'}"
        >
          ${escapeHtml(doc.title)}
        </button>
      `;
    })
    .join('');

  const activeDocHtml = activeDoc
    ? activeDoc.sections
        .map((sec, secIdx) => {
          const itemsHtml = sec.items
            .map((item, itemIdx) => {
              const itemKey = `${activeDoc.id}:${secIdx}:${itemIdx}`;
              const bookmarked = state.bookmarkedItems.includes(itemKey);
              return `
                <li>
                  <button
                    type="button"
                    class="desk-ref-item ${bookmarked ? 'desk-ref-item--bookmarked' : ''}"
                    data-bookmark="${escapeHtml(itemKey)}"
                    aria-pressed="${bookmarked ? 'true' : 'false'}"
                    title="Click to highlight this reference note"
                  >
                    <span class="desk-ref-item__pin" aria-hidden="true">${bookmarked ? '★' : '•'}</span>
                    <span>${escapeHtml(item)}</span>
                  </button>
                </li>
              `;
            })
            .join('');

          return `
            <div class="desk-ref-section">
              <h3 class="desk-ref-section__heading">${escapeHtml(sec.heading)}</h3>
              <ul class="desk-ref-list">${itemsHtml}</ul>
            </div>
          `;
        })
        .join('')
    : '';

  container.innerHTML = `
    <div class="${bannerClass}" role="status">
      <div>
        <div class="desk-banner-title">${escapeHtml(state.deskTitle)}</div>
        <div>${escapeHtml(statusText)}</div>
      </div>
      <div class="flow-metrics">
        <span class="pill pill--accent">Case ${state.currentCaseIndex + 1} of ${state.totalCases}</span>
        <span class="pill ${correctCount >= state.passingScore ? 'pill--success' : ''}">
          Verified: ${correctCount} / ${state.totalCases}
        </span>
      </div>
    </div>

    <div class="desk-pips-bar" aria-label="Case progress">
      <span class="debug-label">Cases</span>
      <div class="desk-pips">${casePipsHtml}</div>
    </div>

    <div class="desk-layout">
      <section class="desk-pane" aria-label="Case Dossier">
        <div class="desk-dossier">
          <div class="desk-dossier__header">
            <span class="pill">Dossier #${state.currentCaseIndex + 1}</span>
            <h2 class="desk-dossier__title">${escapeHtml(currentCase.title)}</h2>
            <p class="desk-dossier__subtitle">${escapeHtml(currentCase.subtitle)}</p>
          </div>

          <dl class="desk-fields">${fieldsHtml}</dl>
        </div>

        ${leftActionAreaHtml}
        ${state.showHint && state.phase === 'reviewing' ? `<div class="hint-box" style="margin-top: 0.75rem;"><strong>Research Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}
      </section>

      <aside class="desk-pane desk-binder" aria-label="Reference Binder">
        <div class="desk-binder__header">
          <h2 class="desk-binder__title">Reference Binder</h2>
          <span class="brand__subtitle">Click any line to highlight</span>
        </div>

        <div class="desk-tabs" role="tablist" aria-label="Reference documents">
          ${tabsHtml}
        </div>

        <div class="desk-binder__body" role="tabpanel">
          ${activeDocHtml}
        </div>
      </aside>
    </div>
  `;

  for (const pipBtn of container.querySelectorAll('[data-review-case]')) {
    pipBtn.addEventListener('click', () => {
      dispatch({ type: 'REVIEW_CASE', index: Number(pipBtn.dataset.reviewCase) });
    });
  }

  for (const tabBtn of container.querySelectorAll('[data-select-tab]')) {
    tabBtn.addEventListener('click', () => {
      dispatch({ type: 'SELECT_TAB', tabId: tabBtn.dataset.selectTab });
    });
  }

  for (const bmBtn of container.querySelectorAll('[data-bookmark]')) {
    bmBtn.addEventListener('click', () => {
      dispatch({ type: 'TOGGLE_BOOKMARK', itemKey: bmBtn.dataset.bookmark });
    });
  }

  for (const verdictBtn of container.querySelectorAll('[data-select-verdict]')) {
    verdictBtn.addEventListener('click', () => {
      dispatch({ type: 'SELECT_DRAFT_VERDICT', verdict: verdictBtn.dataset.selectVerdict });
    });
  }

  for (const reasonBtn of container.querySelectorAll('[data-select-reason]')) {
    reasonBtn.addEventListener('click', () => {
      dispatch({ type: 'SELECT_DRAFT_REASON', reasonId: reasonBtn.dataset.selectReason });
    });
  }

  container.querySelector('[data-submit-verdict]')?.addEventListener('click', () => {
    dispatch({
      type: 'SUBMIT_VERDICT',
      verdict: state.draftVerdict,
      reasonId: state.draftReasonId
    });
  });

  container.querySelector('[data-next-case]')?.addEventListener('click', () => {
    dispatch({ type: 'NEXT_CASE' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
