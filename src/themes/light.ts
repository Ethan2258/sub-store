// Default light theme: cool neutral slate page, crisp white cards, indigo accent.
export default {
  meta: {
    name: '现代中性',
    author: 'Ethan',
    label: 'light',
    extend: '',
  },
  colors: {
    'primary-color': '#4f46e5',
    'primary-color-end': '#4f46e5',
    'second-color': '#475569',
    'third-color': '#64748b',
    'button-text-color': '#ffffff',

    'danger-color': '#dc2626',
    'succeed-color': '#0f172a',

    'icon-nav-bar-right': '#475569',
    'unimportant-icon-color': '#0f172a38',

    'status-bar-background-color': '#f8fafc',
    'background-color': '#f8fafc',
    'nav-bar-color': '#f8fafcdb',
    'tab-bar-color': '#ffffffe0',
    'popup-color': '#ffffff',
    'divider-color': '#0f172a12',
    'card-color': '#ffffff',
    'dialog-color': '#ffffff',
    'switch-close-background-color': '#e2e8f0',
    'switch-active-background-color': '#4f46e5',
    'compare-item-background-color': '#f1f5f9',
    'picker-mask-near-color': '#ffffff66',
    'picker-mask-far-color': '#ffffff',

    'primary-text-color': '#0f172a',
    'second-text-color': '#334155',
    'comment-text-color': '#475569',
    'lowest-text-color': '#64748b',

    'img-brightness': '0',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#4f46e514',
    'accent-text': '#4338ca',
    'surface-2': '#f1f5f9',
    'surface-3': '#e2e8f0',
    'stroke': '#0f172a12',
    'stroke-strong': '#0f172a1f',
    'focus-ring': '#4f46e533',
    'card-shadow': '0 1px 2px #0f172a0a, 0 1px 1px #0f172a05',
    'float-shadow': '0 16px 36px #0f172a1a, 0 2px 6px #0f172a0d',
    'flow-fill': '#4f46e50f',
    'flow-fill-high': '#ef444417',
    'flow-edge': '#4f46e52e',
    'flow-edge-high': '#ef444440',
    // Kept for components that still read legacy glass token names.
    'glass-stroke': '#0f172a12',
    'glass-highlight': 'transparent',
    'glass-fill': '#f1f5f9',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#334155',
    'compare-tag-background-color': '#f1f5f9',
  },
};
