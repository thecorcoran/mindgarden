/**
 * Responsive DOM renderer for "logic-grid" (L-shaped deductive puzzle matrix).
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

function renderCellButton({
  subgrid,
  row,
  col,
  visualRow,
  visualCol,
  value,
  rowLabel,
  colLabel,
  isConflict,
  disabled
}) {
  const symbol = value === 'yes' ? '✓' : value === 'no' ? '✕' : '';
  const stateLabel = value === 'yes' ? 'confirmed match' : value === 'no' ? 'eliminated' : 'empty';
  const cellClasses = [
    'logic-cell',
    value === 'yes' ? 'logic-cell--yes' : '',
    value === 'no' ? 'logic-cell--no' : '',
    isConflict ? 'logic-cell--conflict' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <button
      type="button"
      class="${cellClasses}"
      data-subgrid="${subgrid}"
      data-row="${row}"
      data-col="${col}"
      data-vrow="${visualRow}"
      data-vcol="${visualCol}"
      ${disabled ? 'disabled' : ''}
      aria-label="${escapeHtml(`${rowLabel} and ${colLabel}: ${stateLabel}${isConflict ? ', conflict' : ''}. Click to cycle mark.`)}"
    >${symbol}</button>
  `;
}

export function renderGame(container, state, scenario, dispatch) {
  const [cat0, cat1, cat2] = state.categories;
  const size = state.gridSize;
  const isPlaying = state.status === 'playing';
  const conflictSet = new Set(state.showMistakes ? state.conflictCells : []);

  let confirmedYes = 0;
  for (const key of ['0-1', '0-2', '1-2']) {
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (state.grids[key][r][c] === 'yes') confirmedYes += 1;
      }
    }
  }
  const requiredYes = size * 3;

  let bannerClass = 'status-banner';
  let statusText = 'Left-click cells to cycle (✕ / ✓). Right-click to toggle ✕. Click clues to check them off.';

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || `Solved in ${state.moves} moves!`;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText = 'Puzzle ended (forced loss in debug mode). Click Restart to try again.';
  } else if (state.showMistakes) {
    if (state.mistakeCount > 0) {
      bannerClass = 'status-banner status-banner--lost';
      statusText = `Found ${state.mistakeCount} highlighted cell${state.mistakeCount === 1 ? '' : 's'} with a contradiction. Double-check those clues and adjust calmly.`;
    } else {
      bannerClass = 'status-banner status-banner--won';
      statusText = 'No contradictions found! Everything you have marked so far is consistent.';
    }
  }

  // Build L-shaped table HTML:
  // Columns: [Category Group Header] [Row Item Header] [cat1 items (0..size-1)] [cat2 items (0..size-1)]
  const topColHeaders = [
    ...cat1.items.map(
      (item, idx) =>
        `<th scope="col" class="logic-col-label ${idx === 0 ? 'logic-block-left' : ''}"><span class="logic-col-label__text">${escapeHtml(item)}</span></th>`
    ),
    ...cat2.items.map(
      (item, idx) =>
        `<th scope="col" class="logic-col-label ${idx === 0 ? 'logic-block-left' : ''}"><span class="logic-col-label__text">${escapeHtml(item)}</span></th>`
    )
  ].join('');

  // Upper band rows: cat0 vs cat1 ('0-1') AND cat0 vs cat2 ('0-2')
  const upperRowsHtml = cat0.items
    .map((item0, i0) => {
      const groupCell =
        i0 === 0
          ? `<th scope="rowgroup" rowspan="${size}" class="logic-group-v"><span class="logic-group-v__text">${escapeHtml(cat0.name)}</span></th>`
          : '';

      const cells01 = cat1.items
        .map((item1, i1) => {
          const val = state.grids['0-1'][i0][i1];
          const isConflict = conflictSet.has(`0-1:${i0}:${i1}`);
          const tdClass = [
            'logic-td',
            i0 === 0 ? 'logic-block-top' : '',
            i1 === 0 ? 'logic-block-left' : ''
          ]
            .filter(Boolean)
            .join(' ');
          return `<td class="${tdClass}">${renderCellButton({
            subgrid: '0-1',
            row: i0,
            col: i1,
            visualRow: i0,
            visualCol: i1,
            value: val,
            rowLabel: item0,
            colLabel: item1,
            isConflict,
            disabled: !isPlaying
          })}</td>`;
        })
        .join('');

      const cells02 = cat2.items
        .map((item2, i2) => {
          const val = state.grids['0-2'][i0][i2];
          const isConflict = conflictSet.has(`0-2:${i0}:${i2}`);
          const tdClass = [
            'logic-td',
            i0 === 0 ? 'logic-block-top' : '',
            i2 === 0 ? 'logic-block-left' : ''
          ]
            .filter(Boolean)
            .join(' ');
          return `<td class="${tdClass}">${renderCellButton({
            subgrid: '0-2',
            row: i0,
            col: i2,
            visualRow: i0,
            visualCol: size + i2,
            value: val,
            rowLabel: item0,
            colLabel: item2,
            isConflict,
            disabled: !isPlaying
          })}</td>`;
        })
        .join('');

      return `
        <tr>
          ${groupCell}
          <th scope="row" class="logic-row-label ${i0 === 0 ? 'logic-block-top' : ''}">${escapeHtml(item0)}</th>
          ${cells01}
          ${cells02}
        </tr>
      `;
    })
    .join('');

  // Lower band rows: cat2 vs cat1 (maps cleanly to canonical subgrid '1-2' at [i1][i2])
  const lowerRowsHtml = cat2.items
    .map((item2, i2) => {
      const groupCell =
        i2 === 0
          ? `<th scope="rowgroup" rowspan="${size}" class="logic-group-v logic-block-top"><span class="logic-group-v__text">${escapeHtml(cat2.name)}</span></th>`
          : '';

      const cells12 = cat1.items
        .map((item1, i1) => {
          const val = state.grids['1-2'][i1][i2];
          const isConflict = conflictSet.has(`1-2:${i1}:${i2}`);
          const tdClass = [
            'logic-td',
            i2 === 0 ? 'logic-block-top' : '',
            i1 === 0 ? 'logic-block-left' : ''
          ]
            .filter(Boolean)
            .join(' ');
          return `<td class="${tdClass}">${renderCellButton({
            subgrid: '1-2',
            row: i1,
            col: i2,
            visualRow: size + i2,
            visualCol: i1,
            value: val,
            rowLabel: item2,
            colLabel: item1,
            isConflict,
            disabled: !isPlaying
          })}</td>`;
        })
        .join('');

      const spacerCell =
        i2 === 0
          ? `<td colspan="${size}" rowspan="${size}" class="logic-corner-empty" aria-hidden="true"></td>`
          : '';

      return `
        <tr>
          ${groupCell}
          <th scope="row" class="logic-row-label ${i2 === 0 ? 'logic-block-top' : ''}">${escapeHtml(item2)}</th>
          ${cells12}
          ${spacerCell}
        </tr>
      `;
    })
    .join('');

  const cluesHtml = state.clues
    .map((clue, index) => {
      const checked = state.checkedClues.includes(clue.id);
      return `
        <li>
          <button
            type="button"
            class="logic-clue ${checked ? 'logic-clue--checked' : ''}"
            data-toggle-clue="${escapeHtml(clue.id)}"
            aria-pressed="${checked ? 'true' : 'false'}"
          >
            <span class="logic-clue__box" aria-hidden="true">${checked ? '✓' : index + 1}</span>
            <span class="logic-clue__text">${escapeHtml(clue.text)}</span>
          </button>
        </li>
      `;
    })
    .join('');

  container.innerHTML = `
    <p class="puzzle-intro">${escapeHtml(scenario.description)}</p>

    <div class="${bannerClass}" role="status">
      <strong>${escapeHtml(statusText)}</strong>
      <div class="flow-metrics">
        <span class="pill ${confirmedYes === requiredYes && state.status === 'won' ? 'pill--success' : ''}">
          Matches: ${confirmedYes} / ${requiredYes}
        </span>
        <span class="pill">Moves: ${state.moves}</span>
      </div>
    </div>

    <div class="logic-layout">
      <div class="logic-board-card">
        <div class="logic-table-wrap">
          <table class="logic-table" aria-label="${escapeHtml(scenario.title)} logic puzzle matrix">
            <thead>
              <tr>
                <th colspan="2" rowspan="2" class="logic-corner-header" aria-hidden="true">
                  <span class="logic-corner-note">L-Grid</span>
                </th>
                <th scope="colgroup" colspan="${size}" class="logic-group-h logic-block-left">${escapeHtml(cat1.name)}</th>
                <th scope="colgroup" colspan="${size}" class="logic-group-h logic-block-left">${escapeHtml(cat2.name)}</th>
              </tr>
              <tr>
                ${topColHeaders}
              </tr>
            </thead>
            <tbody>
              ${upperRowsHtml}
              ${lowerRowsHtml}
            </tbody>
          </table>
        </div>

        <div class="game-toolbar" style="margin-top: 1rem;">
          <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
            Undo
          </button>
          <button type="button" class="btn btn--secondary btn--sm" data-clear-grid ${!isPlaying ? 'disabled' : ''}>
            Clear Grid
          </button>
          <button
            type="button"
            class="btn btn--sm ${state.autoEliminate ? 'btn--primary' : 'btn--secondary'}"
            data-toggle-auto
            aria-pressed="${state.autoEliminate ? 'true' : 'false'}"
          >
            Auto-✕: ${state.autoEliminate ? 'On' : 'Off'}
          </button>
          <button type="button" class="btn btn--secondary btn--sm" data-check-work ${!isPlaying ? 'disabled' : ''}>
            Check Work
          </button>
          <button type="button" class="btn btn--ghost btn--sm" data-hint>
            ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
          </button>
        </div>

        ${state.showHint ? `<div class="hint-box" style="margin-top: 0.85rem;"><strong>Deduction Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}
      </div>

      <aside class="logic-clues-card" aria-label="Puzzle clues">
        <div class="logic-clues-card__header">
          <h2 class="logic-clues-card__title">Clues</h2>
          <span class="pill">${state.checkedClues.length} / ${state.clues.length} Used</span>
        </div>
        <ol class="logic-clues-list">
          ${cluesHtml}
        </ol>
      </aside>
    </div>
  `;

  if (isPlaying) {
    for (const cellBtn of container.querySelectorAll('.logic-cell')) {
      const subgrid = cellBtn.dataset.subgrid;
      const row = Number(cellBtn.dataset.row);
      const col = Number(cellBtn.dataset.col);

      cellBtn.addEventListener('click', () => {
        dispatch({ type: 'CYCLE_CELL', subgrid, row, col });
      });

      cellBtn.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        dispatch({ type: 'TOGGLE_NO', subgrid, row, col });
      });

      cellBtn.addEventListener('keydown', (event) => {
        if (event.key === 'x' || event.key === 'X') {
          event.preventDefault();
          dispatch({ type: 'TOGGLE_NO', subgrid, row, col });
          return;
        }

        const vrow = Number(cellBtn.dataset.vrow);
        const vcol = Number(cellBtn.dataset.vcol);
        let nextRow = vrow;
        let nextCol = vcol;

        if (event.key === 'ArrowRight') nextCol += 1;
        else if (event.key === 'ArrowLeft') nextCol -= 1;
        else if (event.key === 'ArrowDown') nextRow += 1;
        else if (event.key === 'ArrowUp') nextRow -= 1;
        else return;

        const target = container.querySelector(
          `.logic-cell[data-vrow="${nextRow}"][data-vcol="${nextCol}"]`
        );
        if (target) {
          event.preventDefault();
          target.focus();
        }
      });
    }
  }

  for (const clueBtn of container.querySelectorAll('[data-toggle-clue]')) {
    clueBtn.addEventListener('click', () => {
      dispatch({ type: 'TOGGLE_CLUE', clueId: clueBtn.dataset.toggleClue });
    });
  }

  container.querySelector('[data-undo]')?.addEventListener('click', () => {
    dispatch({ type: 'UNDO' });
  });

  container.querySelector('[data-clear-grid]')?.addEventListener('click', () => {
    dispatch({ type: 'CLEAR_GRID' });
  });

  container.querySelector('[data-toggle-auto]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_AUTO_ELIMINATE' });
  });

  container.querySelector('[data-check-work]')?.addEventListener('click', () => {
    dispatch({ type: 'CHECK_WORK' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
