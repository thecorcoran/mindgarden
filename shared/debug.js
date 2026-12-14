/**
 * Hidden Debug Drawer enabled exclusively when ?debug=1 is present in the URL.
 * Displays live JSON state, seed input, step/reset controls, force win/loss
 * buttons, and a "Copy Bug Snapshot" button copying {engine, scenario, seed, state}.
 */

/**
 * Checks whether ?debug=1 is enabled in the current URL.
 * @param {string} [search]
 * @returns {boolean}
 */
export function isDebugEnabled(search = typeof window !== 'undefined' ? window.location.search : '') {
  const params = new URLSearchParams(search);
  return params.get('debug') === '1';
}

/**
 * Copies text to clipboard with a graceful textarea fallback.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

/**
 * Mounts and manages the Debug Drawer in play.html.
 * @param {{
 *   mountEl: HTMLElement,
 *   engineId: string,
 *   scenarioId: string,
 *   getSeed: () => string,
 *   getState: () => unknown,
 *   onApplySeed: (newSeed: string) => void,
 *   onStep: () => void,
 *   onReset: () => void,
 *   onForceOutcome: (status: 'won' | 'lost') => void
 * }} config
 */
export function mountDebugDrawer(config) {
  const {
    mountEl,
    engineId,
    scenarioId,
    getSeed,
    getState,
    onApplySeed,
    onStep,
    onReset,
    onForceOutcome
  } = config;

  mountEl.hidden = false;
  mountEl.classList.add('debug-drawer');
  mountEl.innerHTML = `
    <div class="debug-drawer__header">
      <div class="debug-drawer__title">
        <span class="debug-badge">DEBUG</span>
        <strong>${engineId} / ${scenarioId}</strong>
      </div>
      <button type="button" class="btn btn--ghost btn--sm" data-debug-toggle aria-expanded="true">
        Collapse
      </button>
    </div>

    <div class="debug-drawer__body" data-debug-body>
      <div class="debug-controls">
        <form class="debug-seed-form" data-debug-seed-form>
          <label for="debug-seed-input" class="debug-label">Seed</label>
          <input id="debug-seed-input" class="debug-input" type="text" value="" autocomplete="off" />
          <button type="submit" class="btn btn--secondary btn--sm">Apply Seed</button>
        </form>

        <div class="debug-actions">
          <button type="button" class="btn btn--secondary btn--sm" data-debug-step>Step</button>
          <button type="button" class="btn btn--secondary btn--sm" data-debug-reset>Reset</button>
          <button type="button" class="btn btn--success btn--sm" data-debug-win>Force Win</button>
          <button type="button" class="btn btn--danger btn--sm" data-debug-loss>Force Loss</button>
          <button type="button" class="btn btn--primary btn--sm" data-debug-copy>Copy Bug Snapshot</button>
        </div>
        <div class="debug-feedback" data-debug-feedback aria-live="polite"></div>
      </div>

      <div class="debug-state-wrap">
        <div class="debug-label">Live State JSON</div>
        <pre class="debug-json" data-debug-json></pre>
      </div>
    </div>
  `;

  const toggleBtn = mountEl.querySelector('[data-debug-toggle]');
  const bodyEl = mountEl.querySelector('[data-debug-body]');
  const seedForm = mountEl.querySelector('[data-debug-seed-form]');
  const seedInput = mountEl.querySelector('#debug-seed-input');
  const stepBtn = mountEl.querySelector('[data-debug-step]');
  const resetBtn = mountEl.querySelector('[data-debug-reset]');
  const winBtn = mountEl.querySelector('[data-debug-win]');
  const lossBtn = mountEl.querySelector('[data-debug-loss]');
  const copyBtn = mountEl.querySelector('[data-debug-copy]');
  const feedbackEl = mountEl.querySelector('[data-debug-feedback]');
  const jsonEl = mountEl.querySelector('[data-debug-json]');

  function showFeedback(message) {
    feedbackEl.textContent = message;
  }

  function update() {
    if (document.activeElement !== seedInput) {
      seedInput.value = String(getSeed());
    }
    jsonEl.textContent = JSON.stringify(getState(), null, 2);
  }

  toggleBtn.addEventListener('click', () => {
    const collapsed = bodyEl.hidden;
    bodyEl.hidden = !collapsed;
    toggleBtn.textContent = collapsed ? 'Collapse' : 'Expand';
    toggleBtn.setAttribute('aria-expanded', String(collapsed));
  });

  seedForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextSeed = seedInput.value.trim() || '1';
    onApplySeed(nextSeed);
    showFeedback(`Applied seed "${nextSeed}".`);
    update();
  });

  stepBtn.addEventListener('click', () => {
    onStep();
    showFeedback('Executed 1 deterministic step.');
    update();
  });

  resetBtn.addEventListener('click', () => {
    onReset();
    showFeedback('Reset state with current seed.');
    update();
  });

  winBtn.addEventListener('click', () => {
    onForceOutcome('won');
    showFeedback('Forced outcome: won.');
    update();
  });

  lossBtn.addEventListener('click', () => {
    onForceOutcome('lost');
    showFeedback('Forced outcome: lost.');
    update();
  });

  copyBtn.addEventListener('click', async () => {
    const snapshot = {
      engine: engineId,
      scenario: scenarioId,
      seed: getSeed(),
      state: getState()
    };
    const copied = await copyToClipboard(JSON.stringify(snapshot, null, 2));
    showFeedback(copied ? 'Bug snapshot copied to clipboard.' : 'Clipboard blocked; snapshot logged to console.');
    if (!copied) {
      console.log('Bug Snapshot:', snapshot);
    }
  });

  update();

  return { update };
}
