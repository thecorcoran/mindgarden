/**
 * DOM renderer for "starlight-grid".
 * Strictly decoupled from state transition logic — dispatches plain action objects.
 */

export function renderGame(container, state, scenario, dispatch) {
  const patternLabel =
    state.togglePattern === 'x'
      ? 'itself and diagonal neighbors (× shape)'
      : 'itself and up/down/left/right neighbors (+ shape)';

  let bannerClass = 'status-banner';
  let statusText = `Illuminate every lantern (${state.litCount} / ${state.totalCells} lit). Each click toggles ${patternLabel}.`;

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = `Every lantern is glowing! Solved in ${state.moves} moves.`;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText = 'Puzzle ended (forced loss in debug mode). Click Restart to try again.';
  }

  container.innerHTML = `
    <p class="puzzle-intro">${scenario.description}</p>

    <div class="${bannerClass}" role="status">
      <strong>${statusText}</strong>
      <span class="pill">Moves: ${state.moves}</span>
    </div>

    <div class="starlight-layout">
      <div
        class="starlight-grid"
        data-grid
        role="grid"
        aria-label="Starlight lantern grid"
        style="grid-template-columns: repeat(${state.cols}, auto);"
      ></div>

      <div class="game-toolbar">
        <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
          Undo
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Thinking Hint:</strong> ${scenario.hintText}</div>` : ''}
    </div>
  `;

  const gridEl = container.querySelector('[data-grid]');

  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const lit = state.grid[r][c] === 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `starlight-cell ${lit ? 'starlight-cell--lit' : ''}`;
      btn.textContent = lit ? '★' : '☆';
      btn.disabled = state.status !== 'playing';
      btn.setAttribute('aria-label', `Row ${r + 1}, Column ${c + 1}, ${lit ? 'lit' : 'unlit'}`);
      btn.setAttribute('aria-pressed', String(lit));
      btn.addEventListener('click', () => {
        dispatch({ type: 'TOGGLE_CELL', row: r, col: c });
      });
      gridEl.appendChild(btn);
    }
  }

  container.querySelector('[data-undo]')?.addEventListener('click', () => {
    dispatch({ type: 'UNDO' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
