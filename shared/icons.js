/**
 * Lightweight 24x24 inline SVG icons and default accent colors per engine.
 * All icons use `currentColor` so they adapt cleanly to light and dark modes.
 */

const ENGINE_ICONS = {
  'number-balance': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 4v16" />
    <path d="M8 20h8" />
    <path d="M4 7h16" />
    <path d="M6 7l-2.5 5.5a3 3 0 0 0 5 0L6 7z" />
    <path d="M18 7l-2.5 5.5a3 3 0 0 0 5 0L18 7z" />
  </svg>`,

  'starlight-grid': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="3.5" width="4.5" height="4.5" rx="1" fill="currentColor" fill-opacity="0.25" />
    <rect x="9.75" y="3.5" width="4.5" height="4.5" rx="1" />
    <rect x="16" y="3.5" width="4.5" height="4.5" rx="1" fill="currentColor" fill-opacity="0.25" />
    <rect x="3.5" y="9.75" width="4.5" height="4.5" rx="1" />
    <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1" fill="currentColor" fill-opacity="0.45" />
    <rect x="16" y="9.75" width="4.5" height="4.5" rx="1" />
    <rect x="3.5" y="16" width="4.5" height="4.5" rx="1" fill="currentColor" fill-opacity="0.25" />
    <rect x="9.75" y="16" width="4.5" height="4.5" rx="1" />
    <rect x="16" y="16" width="4.5" height="4.5" rx="1" fill="currentColor" fill-opacity="0.25" />
  </svg>`,

  'card-policy': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="7" y="3.5" width="13" height="15" rx="2.2" />
    <path d="M4.5 7.5H4a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 4 20.5h9.5A1.5 1.5 0 0 0 15 19v-.5" />
    <path d="M10.5 8.5h6" />
    <path d="M10.5 12h4" />
  </svg>`,

  'flow-network': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="5" cy="12" r="2.5" fill="currentColor" fill-opacity="0.25" />
    <circle cx="12" cy="6" r="2.25" />
    <circle cx="12" cy="18" r="2.25" />
    <circle cx="19" cy="12" r="2.5" fill="currentColor" fill-opacity="0.25" />
    <path d="M7.2 10.6L10.1 7.6" />
    <path d="M7.2 13.4L10.1 16.4" />
    <path d="M13.9 7.6L16.8 10.6" />
    <path d="M13.9 16.4L16.8 13.4" />
  </svg>`,

  'logic-grid': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
    <path d="M3.5 9.5h17" />
    <path d="M3.5 15h17" />
    <path d="M9.5 3.5v17" />
    <path d="M15 3.5v17" />
    <path d="M5.5 6.5l1 1 1.8-2" />
    <path d="M11.3 12.2l1 1 1.8-2" />
    <path d="M16.8 17.7l1 1 1.8-2" />
  </svg>`,

  'grid-tactics': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
    <path d="M3.5 12h17" stroke-opacity="0.35" />
    <path d="M12 3.5v17" stroke-opacity="0.35" />
    <polygon points="12 6.5 14.2 12 12 17.5 9.8 12 12 6.5" fill="currentColor" fill-opacity="0.25" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
  </svg>`,

  'investigation-desk': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 4.5h9.5l3 3v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19.5V6A1.5 1.5 0 0 1 5 4.5z" />
    <path d="M7 9h6" />
    <path d="M7 12.5h3.5" />
    <circle cx="14.5" cy="14.5" r="3" fill="currentColor" fill-opacity="0.2" />
    <path d="M16.8 16.8L20 20" />
  </svg>`,

  'sequence-lab': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 16c2.5 0 3.2-8 6-8s3.5 8 6 8 3.2-6 6-6" />
    <circle cx="9" cy="8" r="2" fill="currentColor" fill-opacity="0.25" />
    <circle cx="15" cy="16" r="2" fill="currentColor" fill-opacity="0.25" />
    <circle cx="21" cy="10" r="1.8" fill="currentColor" />
  </svg>`,

  'probability-lab': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 20h16" />
    <rect x="5" y="12" width="3.5" height="8" rx="0.8" fill="currentColor" fill-opacity="0.2" />
    <rect x="10.25" y="5.5" width="3.5" height="14.5" rx="0.8" fill="currentColor" fill-opacity="0.35" />
    <rect x="15.5" y="9.5" width="3.5" height="10.5" rx="0.8" fill="currentColor" fill-opacity="0.2" />
  </svg>`,

  'story-quest': `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 6.5c-2-1.8-5.5-2-8-1.5v13c2.5-.5 6-.3 8 1.5" fill="currentColor" fill-opacity="0.14" />
    <path d="M12 6.5c2-1.8 5.5-2 8-1.5v13c-2.5-.5-6-.3-8 1.5" fill="currentColor" fill-opacity="0.24" />
    <path d="M12 6.5v13" />
  </svg>`
};

const FALLBACK_ICON = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5 12 3" />
  <circle cx="12" cy="12" r="2.5" fill="currentColor" fill-opacity="0.3" />
</svg>`;

const DEFAULT_ENGINE_ACCENTS = {
  'number-balance': '#2563eb',
  'starlight-grid': '#d97706',
  'card-policy': '#0f766e',
  'flow-network': '#0284c7',
  'logic-grid': '#7c3aed',
  'grid-tactics': '#ea580c',
  'investigation-desk': '#b45309',
  'sequence-lab': '#0891b2',
  'probability-lab': '#0d9488',
  'story-quest': '#15803d'
};

/**
 * Returns a crisp 24x24 inline SVG string for the given engineId.
 * @param {string} engineId
 * @returns {string}
 */
export function getEngineIcon(engineId) {
  return ENGINE_ICONS[engineId] || FALLBACK_ICON;
}

/**
 * Returns a valid CSS hex accent color for the engine, honoring an optional override.
 * @param {string} engineId
 * @param {string} [overrideColor]
 * @returns {string}
 */
export function getEngineAccent(engineId, overrideColor) {
  if (typeof overrideColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(overrideColor.trim())) {
    return overrideColor.trim();
  }
  return DEFAULT_ENGINE_ACCENTS[engineId] || '#6366f1';
}
