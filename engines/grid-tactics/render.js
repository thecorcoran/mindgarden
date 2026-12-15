/**
 * Responsive DOM renderer for "grid-tactics" ("route" and "containment" modes).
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

const WIND_LABELS = {
  N: '↑ North',
  S: '↓ South',
  E: '→ East',
  W: '← West',
  ALL: '✦ All Directions'
};

const TERRAIN_META = {
  plain: { symbol: '·', label: 'Plain' },
  rough: { symbol: '▲', label: 'Rough Ridge (Cost 2)' },
  wall: { symbol: '■', label: 'Impassable Cliff' },
  hazard: { symbol: '✹', label: 'Active Hazard / Fire' },
  forest: { symbol: '♣', label: 'Forest (Flammable)' },
  water: { symbol: '≈', label: 'River / Water Barrier' },
  firebreak: { symbol: '═', label: 'Firebreak (Safe)' },
  goal: { symbol: '◎', label: 'Relay Goal' },
  protected: { symbol: '⌂', label: 'Protected Structure' },
  sample: { symbol: '◆', label: 'Core Sample' }
};

export function renderGame(container, state, scenario, dispatch) {
  const isPlaying = state.status === 'playing';
  const isRoute = state.mode === 'route';

  // Compute valid target coordinates for highlighting
  const validTargets = new Map();
  if (isPlaying && isRoute && state.pos) {
    const dirs = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0]
    ];
    const passable = new Set(['plain', 'rough', 'sample', 'goal', 'forest']);
    for (const [dx, dy] of dirs) {
      const nx = state.pos.x + dx;
      const ny = state.pos.y + dy;
      if (nx < 0 || nx >= state.width || ny < 0 || ny >= state.height) continue;
      const tile = state.grid[ny][nx];
      if (!passable.has(tile.terrain)) continue;
      const cost = tile.terrain === 'rough' ? 2 : 1;
      if (cost <= state.energy) {
        validTargets.set(`${nx},${ny}`, { type: 'MOVE', x: nx, y: ny, cost });
      }
    }
  } else if (isPlaying && !isRoute && state.actionsRemaining > 0) {
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        const terrain = state.grid[y][x].terrain;
        if (terrain === 'forest' || terrain === 'plain') {
          validTargets.set(`${x},${y}`, { type: 'PLACE_FIREBREAK', x, y });
        }
      }
    }
  }

  let bannerClass = 'status-banner';
  let statusText = state.lastEvent || '';
  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || statusText;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText = scenario.loseMessage || statusText;
  }

  const hudPillsHtml = isRoute
    ? `
      <span class="pill ${state.energy <= 2 && isPlaying ? 'flow-pill--danger' : 'pill--accent'}">
        Energy: ${state.energy} / ${state.energyBudget}
      </span>
      <span class="pill ${state.collectedSamples.length === state.totalSamples ? 'pill--success' : ''}">
        Samples: ${state.collectedSamples.length} / ${state.totalSamples}
      </span>
      <span class="pill">Steps: ${state.moves}</span>
    `
    : `
      <span class="pill pill--accent">Turn: ${state.turn} / ${state.maxTurns}</span>
      <span class="pill">Actions Left: ${state.actionsRemaining}</span>
      <span class="pill">Wind: ${escapeHtml(WIND_LABELS[state.windDirection] || state.windDirection)}</span>
      <span class="pill ${state.burnedProtected > 0 ? 'flow-pill--danger' : 'pill--success'}">
        Protected: ${state.totalProtected - state.burnedProtected} / ${state.totalProtected}
      </span>
    `;

  const tileButtonsHtml = [];
  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      const tile = state.grid[y][x];
      const meta = TERRAIN_META[tile.terrain] || TERRAIN_META.plain;
      const isRoverHere = isRoute && state.pos && state.pos.x === x && state.pos.y === y;
      const actionInfo = validTargets.get(`${x},${y}`) || null;
      const isValid = Boolean(actionInfo);

      const classes = [
        'tactics-tile',
        `tactics-tile--${tile.terrain}`,
        isRoverHere ? 'tactics-tile--rover' : '',
        isValid ? 'tactics-tile--valid' : ''
      ]
        .filter(Boolean)
        .join(' ');

      const symbol = isRoverHere ? '◉' : meta.symbol;
      const subBadge =
        isRoute && tile.terrain === 'rough' && !isRoverHere
          ? '<span class="tactics-tile__cost">-2</span>'
          : tile.label
            ? `<span class="tactics-tile__tag">${escapeHtml(tile.label)}</span>`
            : '';

      const ariaDesc = isRoverHere
        ? `Rover at (${x}, ${y}), ${meta.label}`
        : isValid && isRoute
          ? `Move to (${x}, ${y}), ${meta.label}, energy cost ${actionInfo.cost}`
          : isValid && !isRoute
            ? `Place firebreak at (${x}, ${y}), ${meta.label}`
            : `Tile (${x}, ${y}), ${meta.label}`;

      tileButtonsHtml.push(`
        <button
          type="button"
          class="${classes}"
          data-tx="${x}"
          data-ty="${y}"
          ${isValid ? '' : 'disabled'}
          title="${escapeHtml(ariaDesc)}"
          aria-label="${escapeHtml(ariaDesc)}"
        >
          <span class="tactics-tile__sym" aria-hidden="true">${symbol}</span>
          ${subBadge}
        </button>
      `);
    }
  }

  const legendItems = isRoute
    ? [
        { cls: 'rover', text: '◉ Rover (Arrow keys or click)' },
        { cls: 'plain', text: '· Plain (Cost 1)' },
        { cls: 'rough', text: '▲ Rough Ridge (Cost 2)' },
        { cls: 'wall', text: '■ Cliff (Blocked)' },
        { cls: 'sample', text: '◆ Core Sample' },
        { cls: 'goal', text: '◎ Relay Goal' }
      ]
    : [
        { cls: 'hazard', text: '✹ Wildfire' },
        { cls: 'forest', text: '♣ Forest (Flammable)' },
        { cls: 'plain', text: '· Meadow (Flammable)' },
        { cls: 'firebreak', text: '═ Firebreak (Blocks fire)' },
        { cls: 'water', text: '≈ River (Blocks fire)' },
        { cls: 'protected', text: '⌂ Protected Structure' }
      ];

  container.innerHTML = `
    <p class="puzzle-intro">${escapeHtml(scenario.description)}</p>

    <div class="${bannerClass}" role="status">
      <strong>${escapeHtml(statusText)}</strong>
      <div class="flow-metrics">${hudPillsHtml}</div>
    </div>

    <div class="tactics-stage">
      <div
        class="tactics-board"
        style="grid-template-columns: repeat(${state.width}, minmax(44px, 64px));"
        role="grid"
        aria-label="${escapeHtml(scenario.title)} tactical grid"
      >
        ${tileButtonsHtml.join('')}
      </div>

      <div class="tactics-legend" aria-label="Terrain legend">
        ${legendItems
          .map(
            (item) =>
              `<span class="tactics-legend__item"><span class="tactics-swatch tactics-tile--${item.cls}"></span>${escapeHtml(item.text)}</span>`
          )
          .join('')}
      </div>

      <div class="game-toolbar">
        ${
          !isRoute
            ? `<button type="button" class="btn btn--sm ${state.actionsRemaining === 0 && isPlaying ? 'btn--primary' : 'btn--secondary'}" data-end-turn ${!isPlaying ? 'disabled' : ''}>
                End Turn (Spread Fire)
              </button>`
            : ''
        }
        <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
          Undo
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Tactical Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}
    </div>
  `;

  if (isPlaying) {
    for (const tileBtn of container.querySelectorAll('.tactics-tile--valid')) {
      const x = Number(tileBtn.dataset.tx);
      const y = Number(tileBtn.dataset.ty);
      tileBtn.addEventListener('click', () => {
        if (isRoute) {
          dispatch({ type: 'MOVE', x, y });
        } else {
          dispatch({ type: 'PLACE_FIREBREAK', x, y });
        }
      });
    }
  }

  // Keyboard arrow navigation for route mode (bound cleanly via a single listener replaced per render)
  if (container._tacticsKeyHandler) {
    window.removeEventListener('keydown', container._tacticsKeyHandler);
    container._tacticsKeyHandler = null;
  }

  if (isPlaying && isRoute && state.pos) {
    const keyHandler = (event) => {
      if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
      let dx = 0;
      let dy = 0;
      if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') dy = -1;
      else if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') dy = 1;
      else if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') dx = -1;
      else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') dx = 1;
      else return;

      const nx = state.pos.x + dx;
      const ny = state.pos.y + dy;
      if (validTargets.has(`${nx},${ny}`)) {
        event.preventDefault();
        dispatch({ type: 'MOVE', x: nx, y: ny });
      }
    };
    container._tacticsKeyHandler = keyHandler;
    window.addEventListener('keydown', keyHandler);
  }

  container.querySelector('[data-end-turn]')?.addEventListener('click', () => {
    dispatch({ type: 'END_TURN' });
  });

  container.querySelector('[data-undo]')?.addEventListener('click', () => {
    dispatch({ type: 'UNDO' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
