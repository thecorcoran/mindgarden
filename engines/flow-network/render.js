/**
 * Responsive SVG renderer for "flow-network".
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

function formatNum(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 10) / 10);
}

function formatDemandRange(node, unit) {
  const hasMin = node.demandMin !== undefined && node.demandMin !== null;
  const hasMax = node.demandMax !== undefined && node.demandMax !== null;
  if (hasMin && hasMax) {
    return `${formatNum(node.demandMin)}–${formatNum(node.demandMax)} ${unit}`;
  }
  if (hasMin) {
    return `≥ ${formatNum(node.demandMin)} ${unit}`;
  }
  if (hasMax) {
    return `≤ ${formatNum(node.demandMax)} ${unit}`;
  }
  return `Any ${unit}`;
}

function computeEdgeGeometry(fromNode, toNode, edgeIndex, pairCount) {
  const dx = toNode.x - fromNode.x;
  const dy = toNode.y - fromNode.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const startPad = fromNode.type === 'junction' || fromNode.type === 'valve' ? 30 : 54;
  const endPad = toNode.type === 'junction' || toNode.type === 'valve' ? 34 : 58;

  const x1 = fromNode.x + ux * startPad;
  const y1 = fromNode.y + uy * startPad;
  const x2 = toNode.x - ux * endPad;
  const y2 = toNode.y - uy * endPad;

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;

  // Slight perpendicular curve offset if multiple edges share endpoints or for long diagonals
  const nx = -uy;
  const ny = ux;
  const curveOffset = pairCount > 1 ? (edgeIndex - (pairCount - 1) / 2) * 28 : 0;
  const cx = mx + nx * curveOffset;
  const cy = my + ny * curveOffset;

  const labelX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const labelY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;

  return {
    pathD: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    labelX,
    labelY
  };
}

export function renderGame(container, state, scenario, dispatch) {
  const unit = state.flowUnit || scenario.flowUnit || 'units';
  const overloadCount = state.overloadedEdgeIds.length + state.overloadedNodeIds.length;
  const isPlaying = state.status === 'playing';

  let bannerClass = 'status-banner';
  let statusText = state.lastActionLabel || 'Toggle switches on lines to balance the network.';

  if (state.status === 'won') {
    bannerClass = 'status-banner status-banner--won';
    statusText = scenario.winMessage || `Network balanced in ${state.moves} moves!`;
  } else if (state.status === 'lost') {
    bannerClass = 'status-banner status-banner--lost';
    statusText = 'Puzzle ended (forced loss in debug mode). Click Restart to try again.';
  } else if (overloadCount > 0) {
    bannerClass = 'status-banner status-banner--lost';
    statusText = `${overloadCount} line overload${overloadCount === 1 ? '' : 's'} detected — open another branch to split the flow safely.`;
  }

  const nodeMap = new Map(state.nodes.map((node) => [node.id, node]));

  // Count edges between same node pairs for clean separation
  const pairTotals = new Map();
  const pairSeen = new Map();
  for (const edge of state.edges) {
    const key = `${edge.from}->${edge.to}`;
    pairTotals.set(key, (pairTotals.get(key) || 0) + 1);
  }

  const edgeSvgParts = [];
  for (const edge of state.edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode || !toNode) continue;

    const pairKey = `${edge.from}->${edge.to}`;
    const pairIdx = pairSeen.get(pairKey) || 0;
    pairSeen.set(pairKey, pairIdx + 1);

    const { pathD, labelX, labelY } = computeEdgeGeometry(
      fromNode,
      toNode,
      pairIdx,
      pairTotals.get(pairKey) || 1
    );

    const isActiveFlow = edge.open && edge.flow > 0;
    let edgeStateClass = 'flow-edge--closed';
    let markerId = 'flow-arrow-muted';
    if (edge.overloaded) {
      edgeStateClass = 'flow-edge--overloaded';
      markerId = 'flow-arrow-danger';
    } else if (isActiveFlow) {
      edgeStateClass = 'flow-edge--active';
      markerId = 'flow-arrow-active';
    } else if (edge.open) {
      edgeStateClass = 'flow-edge--idle';
      markerId = 'flow-arrow-muted';
    }

    const labelText = edge.open
      ? `${formatNum(edge.flow)} / ${formatNum(edge.capacity)} ${unit}`
      : `OFF · ${formatNum(edge.capacity)} ${unit}`;
    const pillWidth = Math.max(76, labelText.length * 6.8 + 18);
    const interactiveClass = edge.toggleable && isPlaying ? 'flow-edge--toggleable' : '';
    const ariaLabel = edge.toggleable
      ? `${fromNode.label} to ${toNode.label}, currently ${edge.open ? 'open' : 'closed'}, flow ${formatNum(edge.flow)} of ${formatNum(edge.capacity)} ${unit}${edge.overloaded ? ', overloaded' : ''}. Activate to ${edge.open ? 'close' : 'open'}.`
      : `Fixed feeder from ${fromNode.label} to ${toNode.label}, flow ${formatNum(edge.flow)} of ${formatNum(edge.capacity)} ${unit}.`;

    edgeSvgParts.push(`
      <g
        class="flow-edge ${edgeStateClass} ${interactiveClass}"
        ${edge.toggleable ? `data-toggle-edge="${escapeHtml(edge.id)}"` : ''}
        ${edge.toggleable && isPlaying ? 'tabindex="0" role="button"' : ''}
        aria-label="${escapeHtml(ariaLabel)}"
      >
        <path class="flow-edge__hit" d="${pathD}" />
        <path class="flow-edge__base" d="${pathD}" marker-end="url(#${markerId})" />
        ${isActiveFlow ? `<path class="flow-edge__stream" d="${pathD}" />` : ''}
        <g class="flow-edge__label" transform="translate(${labelX.toFixed(1)}, ${labelY.toFixed(1)})">
          <rect
            x="${(-pillWidth / 2).toFixed(1)}"
            y="-12"
            width="${pillWidth.toFixed(1)}"
            height="24"
            rx="12"
            class="flow-edge__pill"
          />
          <text text-anchor="middle" dy="4" class="flow-edge__text">${escapeHtml(labelText)}</text>
        </g>
      </g>
    `);
  }

  const nodeSvgParts = [];
  for (const node of state.nodes) {
    if (node.type === 'source') {
      nodeSvgParts.push(`
        <g class="flow-node flow-node--source" transform="translate(${node.x}, ${node.y})">
          <rect x="-56" y="-30" width="112" height="60" rx="14" class="flow-node__shape" />
          <text y="-7" text-anchor="middle" class="flow-node__title">${escapeHtml(node.label)}</text>
          <text y="14" text-anchor="middle" class="flow-node__metric">+${formatNum(node.supply)} ${escapeHtml(unit)}</text>
        </g>
      `);
    } else if (node.type === 'sink') {
      const sinkModifier =
        node.sinkStatus === 'satisfied'
          ? 'flow-node--satisfied'
          : node.sinkStatus === 'over'
            ? 'flow-node--over'
            : 'flow-node--under';
      const statusBadge =
        node.sinkStatus === 'satisfied'
          ? '✓ OK'
          : node.sinkStatus === 'over'
            ? '⚠ HIGH'
            : 'LOW';

      nodeSvgParts.push(`
        <g class="flow-node flow-node--sink ${sinkModifier}" transform="translate(${node.x}, ${node.y})">
          <rect x="-62" y="-34" width="124" height="68" rx="14" class="flow-node__shape" />
          <text y="-12" text-anchor="middle" class="flow-node__title">${escapeHtml(node.label)}</text>
          <text y="7" text-anchor="middle" class="flow-node__metric">${formatNum(node.inflow)} ${escapeHtml(unit)} · ${statusBadge}</text>
          <text y="23" text-anchor="middle" class="flow-node__sub">Need ${escapeHtml(formatDemandRange(node, unit))}</text>
        </g>
      `);
    } else if (node.type === 'valve') {
      const modeText = node.valveMode === 'split' ? 'SPLIT' : 'DIRECT';
      nodeSvgParts.push(`
        <g
          class="flow-node flow-node--valve ${isPlaying ? 'flow-node--interactive' : ''}"
          transform="translate(${node.x}, ${node.y})"
          data-cycle-valve="${escapeHtml(node.id)}"
          ${isPlaying ? 'tabindex="0" role="button"' : ''}
          aria-label="${escapeHtml(`${node.label} valve, currently ${modeText}, inflow ${formatNum(node.inflow)} ${unit}. Activate to cycle routing mode.`)}"
        >
          <polygon points="0,-30 34,0 0,30 -34,0" class="flow-node__shape" />
          <text y="-3" text-anchor="middle" class="flow-node__metric">${formatNum(node.inflow)}</text>
          <text y="12" text-anchor="middle" class="flow-node__sub">${modeText}</text>
          <text y="45" text-anchor="middle" class="flow-node__caption">${escapeHtml(node.label)}</text>
        </g>
      `);
    } else {
      const overloadedClass = node.overloaded ? 'flow-node--over' : '';
      nodeSvgParts.push(`
        <g class="flow-node flow-node--junction ${overloadedClass}" transform="translate(${node.x}, ${node.y})">
          <circle r="27" class="flow-node__shape" />
          <text y="2" text-anchor="middle" class="flow-node__metric">${formatNum(node.inflow)}</text>
          <text y="15" text-anchor="middle" class="flow-node__sub">${escapeHtml(unit)}</text>
          <text y="43" text-anchor="middle" class="flow-node__caption">${escapeHtml(node.label)}</text>
        </g>
      `);
    }
  }

  container.innerHTML = `
    <p class="puzzle-intro">${escapeHtml(scenario.description)}</p>

    <div class="${bannerClass}" role="status">
      <strong>${escapeHtml(statusText)}</strong>
      <div class="flow-metrics">
        <span class="pill ${state.satisfiedSinks === state.totalSinks ? 'pill--success' : ''}">
          Targets: ${state.satisfiedSinks} / ${state.totalSinks}
        </span>
        <span class="pill ${overloadCount > 0 ? 'flow-pill--danger' : ''}">
          Overloads: ${overloadCount}
        </span>
        <span class="pill">
          Moves: ${state.moves}${state.maxMoves ? ` (Par ${state.maxMoves})` : ''}
        </span>
      </div>
    </div>

    <div class="flow-stage">
      <div class="flow-svg-wrap">
        <svg
          class="flow-svg"
          viewBox="0 0 760 440"
          role="img"
          aria-label="${escapeHtml(scenario.title)} interactive flow network diagram"
        >
          <defs>
            <marker id="flow-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
            </marker>
            <marker id="flow-arrow-danger" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--danger)" />
            </marker>
            <marker id="flow-arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--text-muted)" />
            </marker>
          </defs>

          <g class="flow-layer-edges">
            ${edgeSvgParts.join('')}
          </g>
          <g class="flow-layer-nodes">
            ${nodeSvgParts.join('')}
          </g>
        </svg>
      </div>

      <div class="flow-legend" aria-label="Network legend">
        <span class="flow-legend__item"><i class="flow-dot flow-dot--active"></i> Active flow (click line to toggle)</span>
        <span class="flow-legend__item"><i class="flow-dot flow-dot--satisfied"></i> Target met</span>
        <span class="flow-legend__item"><i class="flow-dot flow-dot--under"></i> Needs more flow</span>
        <span class="flow-legend__item"><i class="flow-dot flow-dot--danger"></i> Overloaded / Flooded</span>
      </div>

      <div class="game-toolbar">
        <button type="button" class="btn btn--secondary btn--sm" data-undo ${state.history.length === 0 ? 'disabled' : ''}>
          Undo
        </button>
        <button type="button" class="btn btn--secondary btn--sm" data-reset-switches ${state.moves === 0 ? 'disabled' : ''}>
          Reset Switches
        </button>
        <button type="button" class="btn btn--ghost btn--sm" data-hint>
          ${state.showHint ? 'Hide Hint' : 'Need a Hint?'}
        </button>
      </div>

      ${state.showHint ? `<div class="hint-box"><strong>Engineering Hint:</strong> ${escapeHtml(scenario.hintText)}</div>` : ''}
    </div>
  `;

  if (isPlaying) {
    for (const edgeEl of container.querySelectorAll('[data-toggle-edge]')) {
      const edgeId = edgeEl.getAttribute('data-toggle-edge');
      const trigger = () => dispatch({ type: 'TOGGLE_EDGE', edgeId });
      edgeEl.addEventListener('click', trigger);
      edgeEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          trigger();
        }
      });
    }

    for (const valveEl of container.querySelectorAll('[data-cycle-valve]')) {
      const nodeId = valveEl.getAttribute('data-cycle-valve');
      const trigger = () => dispatch({ type: 'CYCLE_VALVE', nodeId });
      valveEl.addEventListener('click', trigger);
      valveEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          trigger();
        }
      });
    }
  }

  container.querySelector('[data-undo]')?.addEventListener('click', () => {
    dispatch({ type: 'UNDO' });
  });

  container.querySelector('[data-reset-switches]')?.addEventListener('click', () => {
    dispatch({ type: 'RESET_SWITCHES' });
  });

  container.querySelector('[data-hint]')?.addEventListener('click', () => {
    dispatch({ type: 'TOGGLE_HINT' });
  });
}
