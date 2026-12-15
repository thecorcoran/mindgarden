/**
 * Warm, book-like DOM renderer for "story-quest".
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

function formatParagraphs(text) {
  return String(text ?? '')
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p class="story-book__para">${escapeHtml(p)}</p>`)
    .join('');
}

function isDebugQuery() {
  try {
    return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

export function renderGame(container, state, scenario, dispatch) {
  const node = state.nodes[state.currentNodeId];
  const isWinEnding = Boolean(node && node.isEnding && node.endingType === 'win');
  const isRetryEnding = Boolean(node && node.isEnding && node.endingType === 'retry');
  const debugMode = isDebugQuery();

  const itemsHtml =
    state.items.length > 0
      ? state.items
          .map((item) => `<span class="pill pill--accent">✦ ${escapeHtml(item)}</span>`)
          .join('')
      : '<span class="brand__subtitle">Backpack empty — read carefully to gather clues</span>';

  const choices = Array.isArray(node?.choices) ? node.choices : [];
  const choicesHtml = choices
    .map((choice) => {
      const missingItem = Boolean(choice.requiresItem && !state.items.includes(choice.requiresItem));
      const missingFlag = Boolean(choice.requiresFlag && !state.flags.includes(choice.requiresFlag));
      const locked = missingItem || missingFlag;
      const hint =
        choice.lockedHint ||
        (missingItem
          ? `Requires: ${choice.requiresItem}`
          : missingFlag
            ? 'Explore more clues to unlock this option.'
            : '');

      return `
        <button
          type="button"
          class="story-choice ${locked ? 'story-choice--locked' : ''}"
          data-choice-id="${escapeHtml(choice.id)}"
          ${locked || state.status !== 'playing' ? 'disabled' : ''}
          ${locked && hint ? `title="${escapeHtml(hint)}"` : ''}
        >
          <span class="story-choice__main">
            <span class="story-choice__label">${locked ? '🔒 ' : ''}${escapeHtml(choice.label)}</span>
            ${locked && hint ? `<span class="story-choice__hint">${escapeHtml(hint)}</span>` : ''}
          </span>
          <span class="story-choice__arrow" aria-hidden="true">${locked ? '' : '→'}</span>
        </button>
      `;
    })
    .join('');

  const debugJumpHtml = debugMode
    ? `
      <div class="story-debug-jump">
        <label class="filter-field" for="story-jump-select">
          <span class="debug-label">Debug Jump</span>
          <select id="story-jump-select" class="filter-select" data-jump-node>
            ${Object.entries(state.nodes)
              .map(
                ([nodeId, n]) =>
                  `<option value="${escapeHtml(nodeId)}" ${nodeId === state.currentNodeId ? 'selected' : ''}>${escapeHtml(nodeId)} — ${escapeHtml(n.title)}</option>`
              )
              .join('')}
          </select>
        </label>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="story-shell">
      <div class="story-backpack" aria-label="Collected clues and items">
        <div class="story-backpack__left">
          <span class="debug-label">Backpack</span>
          <div class="story-backpack__items">${itemsHtml}</div>
        </div>
        <span class="pill">Scenes: ${state.visitedNodes.length} / ${state.totalNodes}</span>
      </div>

      ${
        state.status === 'won'
          ? `<div class="status-banner status-banner--won" role="status">
              <strong>★ ${escapeHtml(scenario.winMessage || 'Adventure complete!')}</strong>
              <span class="pill pill--success">${state.moves} Choices</span>
            </div>`
          : state.status === 'lost'
            ? `<div class="status-banner status-banner--lost" role="status">
                <strong>Story paused (debug force-loss). Click Restart or Step Back to continue.</strong>
              </div>`
            : state.lastDiscovery
              ? `<div class="status-banner status-banner--won" role="status">
                  <strong>✦ ${escapeHtml(state.lastDiscovery)}</strong>
                </div>`
              : ''
      }

      <article class="story-book" aria-live="polite">
        <header class="story-book__header">
          ${node?.badge ? `<span class="pill pill--accent">${escapeHtml(node.badge)}</span>` : ''}
          <h2 class="story-book__title">${escapeHtml(node ? node.title : 'Unknown Scene')}</h2>
        </header>

        <div class="story-book__body">
          ${formatParagraphs(node ? node.text : '')}
        </div>

        ${
          isRetryEnding
            ? `<div class="story-retry-callout">
                <p style="margin: 0;"><strong>Not quite the end of the trail!</strong> Step back to try another path with what you've learned.</p>
                <button type="button" class="btn btn--primary btn--sm" data-step-back ${state.history.length === 0 ? 'disabled' : ''}>
                  ← Step Back
                </button>
              </div>`
            : ''
        }

        ${
          !isWinEnding && !isRetryEnding && choices.length > 0
            ? `<div class="story-choices" role="group" aria-label="Story choices">
                ${choicesHtml}
              </div>`
            : ''
        }
      </article>

      <div class="game-toolbar">
        <button type="button" class="btn btn--secondary btn--sm" data-step-back ${state.history.length === 0 ? 'disabled' : ''}>
          ← Step Back
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Explorer's Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}
      ${debugJumpHtml}
    </div>
  `;

  for (const btn of container.querySelectorAll('[data-choice-id]')) {
    btn.addEventListener('click', () => {
      dispatch({ type: 'CHOOSE', choiceId: btn.dataset.choiceId });
    });
  }

  for (const backBtn of container.querySelectorAll('[data-step-back]')) {
    backBtn.addEventListener('click', () => {
      dispatch({ type: 'STEP_BACK' });
    });
  }

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });

  container.querySelector('[data-jump-node]')?.addEventListener('change', (event) => {
    dispatch({ type: 'JUMP_NODE', nodeId: event.target.value });
  });
}
