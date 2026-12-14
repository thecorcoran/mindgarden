/**
 * DOM renderer for "card-policy".
 * Self-contained responsive layout with keyboard (ArrowLeft/ArrowRight, 1/2)
 * and mouse/touch support, using theme.css tokens.
 */

const STYLE_ID = 'card-policy-engine-styles';

function ensureStyles() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .cp-shell {
      display: grid;
      gap: 1.25rem;
      max-width: 780px;
      margin-inline: auto;
    }
    .cp-meters {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 0.75rem;
    }
    .cp-meter {
      background: var(--surface-muted);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      padding: 0.75rem 0.9rem;
      display: grid;
      gap: 0.45rem;
      transition: border-color 160ms ease, background-color 160ms ease;
    }
    .cp-meter--warn {
      border-color: var(--warning);
    }
    .cp-meter--danger {
      border-color: var(--danger);
      background: var(--danger-soft);
    }
    .cp-meter__top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      font-weight: 700;
      font-size: 0.92rem;
    }
    .cp-meter__value {
      font-variant-numeric: tabular-nums;
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .cp-delta {
      font-size: 0.78rem;
      font-weight: 700;
      padding: 0.08rem 0.35rem;
      border-radius: 6px;
    }
    .cp-delta--pos {
      background: var(--success-soft);
      color: var(--success);
    }
    .cp-delta--neg {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .cp-bar {
      position: relative;
      height: 10px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .cp-bar__fill {
      height: 100%;
      border-radius: 999px;
      background: var(--accent);
      transition: width 220ms ease, background-color 220ms ease;
    }
    .cp-meter--warn .cp-bar__fill {
      background: var(--warning);
    }
    .cp-meter--danger .cp-bar__fill {
      background: var(--danger);
    }
    .cp-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      padding: clamp(1.1rem, 3vw, 1.75rem);
      box-shadow: var(--shadow-sm);
      display: grid;
      gap: 1rem;
    }
    .cp-card__meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .cp-card__title {
      margin: 0;
      font-size: clamp(1.2rem, 2.2vw, 1.45rem);
      letter-spacing: -0.01em;
    }
    .cp-card__prompt {
      margin: 0;
      font-size: 1.02rem;
      color: var(--text);
    }
    .cp-choices {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 0.85rem;
      margin-top: 0.25rem;
    }
    .cp-choice-btn {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      text-align: left;
      gap: 0.45rem;
      padding: 1rem 1.1rem;
      border-radius: var(--radius-md);
      border: 2px solid var(--border);
      background: var(--surface-muted);
      cursor: pointer;
      min-height: 88px;
      transition: border-color 140ms ease, transform 100ms ease, background-color 140ms ease;
    }
    .cp-choice-btn:hover:not(:disabled) {
      border-color: var(--accent);
      background: var(--accent-soft);
      transform: translateY(-2px);
    }
    .cp-choice-btn__key {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .cp-choice-btn__label {
      font-size: 0.98rem;
      font-weight: 650;
      color: var(--text);
    }
    .cp-choice-btn__hints {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      font-size: 0.78rem;
      color: var(--text-muted);
    }
    .cp-last-note {
      padding: 0.8rem 1rem;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: var(--surface-muted);
      font-size: 0.92rem;
      color: var(--text-muted);
    }
    .cp-kbd-hint {
      text-align: center;
      font-size: 0.82rem;
      color: var(--text-muted);
      margin: 0;
    }
  `;
  document.head.appendChild(style);
}

let activeKeyHandler = null;

function bindKeyboardShortcuts(state, card, dispatch) {
  if (typeof window === 'undefined') return;
  if (activeKeyHandler) {
    window.removeEventListener('keydown', activeKeyHandler);
    activeKeyHandler = null;
  }
  if (state.status !== 'playing' || !card || !Array.isArray(card.choices)) return;

  activeKeyHandler = (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if ((event.key === 'ArrowLeft' || event.key === '1') && card.choices[0]) {
      event.preventDefault();
      dispatch({ type: 'CHOOSE', choiceId: card.choices[0].id });
    } else if ((event.key === 'ArrowRight' || event.key === '2') && card.choices[1]) {
      event.preventDefault();
      dispatch({ type: 'CHOOSE', choiceId: card.choices[1].id });
    }
  };
  window.addEventListener('keydown', activeKeyHandler);
}

function getMeterSeverity(def, value, triggerMeterId) {
  if (triggerMeterId === def.id || value <= def.lowFailThreshold || value >= def.highFailThreshold) {
    return 'danger';
  }
  const lowWarn = def.lowFailThreshold + 18;
  const highWarn = def.highFailThreshold - 18;
  if (value <= lowWarn || value >= highWarn) {
    return 'warn';
  }
  return 'ok';
}

export function renderGame(container, state, scenario, dispatch) {
  ensureStyles();

  const currentCard = state.cards.find((c) => c.id === state.currentCardId) ?? null;
  bindKeyboardShortcuts(state, currentCard, dispatch);

  const progressText = `${state.turnLabel} ${Math.min(state.turn + 1, state.totalTurns)} of ${state.totalTurns}`;

  let bannerClass = 'status-banner';
  let bannerHeading = `Keep all four meters in healthy balance across ${state.totalTurns} decisions.`;

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    bannerHeading = state.outcomeReason || scenario.winMessage;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    bannerHeading = state.outcomeReason || 'A critical balance threshold was crossed.';
  }

  const metersHtml = state.meterDefs
    .map((def) => {
      const value = state.meters[def.id];
      const severity = getMeterSeverity(def, value, state.triggerMeterId);
      const lastDelta = state.lastDecision?.deltas?.[def.id] ?? 0;
      const deltaBadge =
        lastDelta !== 0
          ? `<span class="cp-delta ${lastDelta > 0 ? 'cp-delta--pos' : 'cp-delta--neg'}">${lastDelta > 0 ? `+${lastDelta}` : lastDelta}</span>`
          : '';

      return `
        <div class="cp-meter ${severity === 'warn' ? 'cp-meter--warn' : severity === 'danger' ? 'cp-meter--danger' : ''}">
          <div class="cp-meter__top">
            <span>${def.icon} ${def.label}</span>
            <span class="cp-meter__value">${value} ${deltaBadge}</span>
          </div>
          <div class="cp-bar" role="progressbar" aria-label="${def.label}" aria-valuenow="${value}" aria-valuemin="${def.min}" aria-valuemax="${def.max}">
            <div class="cp-bar__fill" style="width: ${value}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const lastNoteHtml = state.lastDecision
    ? `
      <div class="cp-last-note" aria-live="polite">
        <strong>Last Decision (${state.lastDecision.cardTitle}):</strong>
        ${state.lastDecision.outcomeNote}
      </div>
    `
    : '';

  let cardHtml = '';
  if (state.status === 'playing' && currentCard) {
    const choicesHtml = currentCard.choices
      .map((choice, index) => {
        const affectedLabels = state.meterDefs
          .filter((def) => (choice.effects?.[def.id] ?? 0) !== 0)
          .map((def) => `${def.icon} ${def.label}`)
          .join(' • ');

        return `
          <button type="button" class="cp-choice-btn" data-choice-id="${choice.id}">
            <span class="cp-choice-btn__key">Option ${index + 1} (${index === 0 ? '← or 1' : '→ or 2'})</span>
            <span class="cp-choice-btn__label">${choice.label}</span>
            <span class="cp-choice-btn__hints">Affects: ${affectedLabels}</span>
          </button>
        `;
      })
      .join('');

    cardHtml = `
      <article class="cp-card" aria-label="Current decision">
        <div class="cp-card__meta">
          <span class="pill pill--accent">${currentCard.speaker}</span>
          ${currentCard.seasonTag ? `<span class="pill">${currentCard.seasonTag}</span>` : ''}
        </div>
        <h2 class="cp-card__title">${currentCard.title}</h2>
        <p class="cp-card__prompt">${currentCard.prompt}</p>
        <div class="cp-choices">${choicesHtml}</div>
      </article>
      <p class="cp-kbd-hint">Take your time — no timers. Use click/tap or press 1 / 2 (or ← / →) to decide.</p>
    `;
  } else {
    cardHtml = `
      <article class="cp-card" aria-label="Outcome summary">
        <h2 class="cp-card__title">${state.status === 'won' ? 'Term Complete!' : 'Balance Broken'}</h2>
        <p class="cp-card__prompt">${state.outcomeReason}</p>
        <div class="game-toolbar" style="justify-content: flex-start;">
          ${state.history.length > 0 ? `<button type="button" class="btn btn--secondary btn--sm" data-undo>Step Back &amp; Rethink</button>` : ''}
        </div>
      </article>
    `;
  }

  container.innerHTML = `
    <div class="cp-shell">
      <div class="${bannerClass}" role="status">
        <strong>${bannerHeading}</strong>
        <span class="pill">${state.status === 'playing' ? progressText : `Completed ${state.turn} / ${state.totalTurns}`}</span>
      </div>

      <section class="cp-meters" aria-label="Resource meters">
        ${metersHtml}
      </section>

      ${lastNoteHtml}
      ${cardHtml}

      <div class="game-toolbar">
        <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
          Undo Last Decision
        </button>
      </div>
    </div>
  `;

  for (const btn of container.querySelectorAll('[data-choice-id]')) {
    btn.addEventListener('click', () => {
      dispatch({ type: 'CHOOSE', choiceId: btn.dataset.choiceId });
    });
  }

  for (const undoBtn of container.querySelectorAll('[data-undo]')) {
    undoBtn.addEventListener('click', () => {
      dispatch({ type: 'UNDO' });
    });
  }
}
