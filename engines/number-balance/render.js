/**
 * DOM renderer for "number-balance".
 * Strictly decoupled from state transition logic — dispatches plain action objects.
 */

function computeTiltDegrees(leftTotal, rightTotal) {
  const diff = rightTotal - leftTotal;
  const clamped = Math.max(-14, Math.min(14, diff * 1.4));
  return clamped;
}

export function renderGame(container, state, scenario, dispatch) {
  const tilt = computeTiltDegrees(state.leftTotal, state.rightTotal);
  const diff = state.leftTotal - state.rightTotal;

  let bannerClass = 'status-banner';
  let statusText =
    diff === 0 && state.status === 'won'
      ? `Balanced! Both pans equal ${state.leftTotal} in ${state.moves} moves.`
      : diff > 0
        ? `Left pan is heavier by ${diff}. Add weights to balance the scale.`
        : diff < 0
          ? `Right pan is heavier by ${Math.abs(diff)}. Adjust weights to find equilibrium.`
          : 'Place weights onto the pans so both sides equal the same total.';

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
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

    <div class="scale-scene">
      <div class="scale-visual">
        <div class="scale-beam-wrap">
          <div class="scale-beam" style="transform: rotate(${tilt}deg);">
            <div class="scale-pan" aria-label="Left pan">
              <div class="scale-pan__header">
                <span>Left Pan</span>
                <span class="scale-pan__total">${state.leftTotal}</span>
              </div>
              <div class="scale-pan__weights" data-left-pan></div>
            </div>

            <div aria-hidden="true" style="font-weight: 800; font-size: 1.25rem; color: var(--text-muted);">
              ${state.leftTotal === state.rightTotal ? '=' : state.leftTotal > state.rightTotal ? '>' : '<'}
            </div>

            <div class="scale-pan" aria-label="Right pan">
              <div class="scale-pan__header">
                <span>Right Pan</span>
                <span class="scale-pan__total">${state.rightTotal}</span>
              </div>
              <div class="scale-pan__weights" data-right-pan></div>
            </div>
          </div>
          <div class="scale-fulcrum" aria-hidden="true"></div>
        </div>
      </div>

      ${state.allowLeftPan ? `
        <div class="game-toolbar" role="group" aria-label="Choose target pan">
          <span class="debug-label">Place next weight on:</span>
          <button type="button" class="btn btn--sm ${state.activePan === 'left' ? 'btn--primary' : 'btn--secondary'}" data-select-pan="left">
            Left Pan
          </button>
          <button type="button" class="btn btn--sm ${state.activePan === 'right' ? 'btn--primary' : 'btn--secondary'}" data-select-pan="right">
            Right Pan
          </button>
        </div>
      ` : ''}

      <div class="weight-tray">
        <h2 class="weight-tray__title">Available Weights (click to place on ${state.activePan} pan)</h2>
        <div class="weight-tray__list" data-tray></div>
      </div>

      <div class="game-toolbar">
        <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
          Undo
        </button>
        <button type="button" class="btn btn--secondary btn--sm" data-clear ${state.leftPan.length === 0 && state.rightPan.length === 0 ? 'disabled' : ''}>
          Clear Pans
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Thinking Hint:</strong> ${scenario.hintText}</div>` : ''}
    </div>
  `;

  const leftPanEl = container.querySelector('[data-left-pan]');
  const rightPanEl = container.querySelector('[data-right-pan]');
  const trayEl = container.querySelector('[data-tray]');

  for (const val of state.fixedLeftWeights) {
    const chip = document.createElement('span');
    chip.className = 'weight-chip weight-chip--fixed';
    chip.textContent = String(val);
    chip.title = 'Fixed target weight';
    leftPanEl.appendChild(chip);
  }

  for (const token of state.leftPan) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'weight-chip';
    btn.textContent = String(token.value);
    btn.disabled = state.status !== 'playing';
    btn.title = 'Click to remove from left pan';
    btn.addEventListener('click', () => {
      dispatch({ type: 'REMOVE_WEIGHT', tokenId: token.id, pan: 'left' });
    });
    leftPanEl.appendChild(btn);
  }

  if (state.rightPan.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'brand__subtitle';
    empty.textContent = 'Empty';
    rightPanEl.appendChild(empty);
  } else {
    for (const token of state.rightPan) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weight-chip';
      btn.textContent = String(token.value);
      btn.disabled = state.status !== 'playing';
      btn.title = 'Click to remove from right pan';
      btn.addEventListener('click', () => {
        dispatch({ type: 'REMOVE_WEIGHT', tokenId: token.id, pan: 'right' });
      });
      rightPanEl.appendChild(btn);
    }
  }

  if (state.tray.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'brand__subtitle';
    empty.textContent = 'All weights are on the scale.';
    trayEl.appendChild(empty);
  } else {
    for (const token of state.tray) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weight-chip';
      btn.textContent = String(token.value);
      btn.disabled = state.status !== 'playing';
      btn.addEventListener('click', () => {
        dispatch({ type: 'PLACE_WEIGHT', tokenId: token.id, pan: state.activePan });
      });
      trayEl.appendChild(btn);
    }
  }

  for (const panBtn of container.querySelectorAll('[data-select-pan]')) {
    panBtn.addEventListener('click', () => {
      dispatch({ type: 'SELECT_PAN', pan: panBtn.dataset.selectPan });
    });
  }

  container.querySelector('[data-undo]')?.addEventListener('click', () => {
    dispatch({ type: 'UNDO' });
  });

  container.querySelector('[data-clear]')?.addEventListener('click', () => {
    dispatch({ type: 'CLEAR' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
