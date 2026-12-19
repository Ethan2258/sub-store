// Default dark theme: deep graphite page, raised slate cards, indigo accent.
export default {
  meta: {
    name: '现代中性',
    author: 'Ethan',
    label: 'dark',
    extend: '',
  },
  colors: {
    'primary-color': '#585ce5',
    'primary-color-end': '#585ce5',
    'second-color': '#94a3b8',
    'third-color': '#7c8aa0',
    'button-text-color': '#ffffff',

    'danger-color': '#ef4444',
    'succeed-color': '#f1f5f9',

    'icon-nav-bar-right': '#94a3b8',
    'unimportant-icon-color': '#ffffff4d',

    'status-bar-background-color': '#0b0d11',
    'background-color': '#0b0d11',
    'nav-bar-color': '#0b0d11d6',
    'tab-bar-color': '#14171ed6',
    'popup-color': '#181c24',
    'divider-color': '#ffffff12',
    'card-color': '#13161d',
    'dialog-color': '#181c24',
    'switch-close-background-color': '#272e3b',
    'switch-active-background-color': '#585ce5',
    'compare-item-background-color': '#1c212b',
    'picker-mask-near-color': '#181c2466',
    'picker-mask-far-color': '#181c24',

    'primary-text-color': '#f1f5f9',
    'second-text-color': '#cbd5e1',
    'comment-text-color': '#94a3b8',
    'lowest-text-color': '#7c8aa0',

    'img-brightness': '100',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#6366f124',
    'accent-text': '#a5b4fc',
    'surface-2': '#1c212b',
    'surface-3': '#272e3b',
    'stroke': '#ffffff12',
    'stroke-strong': '#ffffff1f',
    'focus-ring': '#6366f14d',
    'card-shadow': '0 1px 2px #00000059',
    'float-shadow': '0 20px 44px #00000099, 0 2px 8px #00000066',
    'flow-fill': '#6366f11a',
    'flow-fill-high': '#ef444424',
    'flow-edge': '#6366f145',
    'flow-edge-high': '#ef444452',
    // Kept for components that still read legacy glass token names.
    'glass-stroke': '#ffffff12',
    'glass-highlight': 'transparent',
    'glass-fill': '#1c212b',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#cbd5e1',
    'compare-tag-background-color': '#272e3b',
  },
};
