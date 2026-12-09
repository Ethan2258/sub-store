// Default light theme: warm ivory page, white cards, clay accent.
export default {
  meta: {
    name: '暖灰',
    author: 'Ethan',
    label: 'light',
    extend: '',
  },
  colors: {
    'primary-color': '#b5553a',
    'primary-color-end': '#b5553a',
    'second-color': '#5e5d59',
    'third-color': '#87867f',
    'button-text-color': '#ffffff',

    'danger-color': '#b5553a',
    'succeed-color': '#1f1e1d',

    'icon-nav-bar-right': '#5e5d59',
    'unimportant-icon-color': '#1f1e1d38',

    'status-bar-background-color': '#f4f3ee',
    'background-color': '#f4f3ee',
    'nav-bar-color': '#f4f3eed9',
    'tab-bar-color': '#fbfaf7b3',
    'popup-color': '#ffffff',
    'divider-color': '#1f1e1d14',
    'card-color': '#ffffff',
    'dialog-color': '#ffffff',
    'switch-close-background-color': '#e2e0d8',
    'switch-active-background-color': '#b5553a',
    'compare-item-background-color': '#edebe4',
    'picker-mask-near-color': '#ffffff66',
    'picker-mask-far-color': '#ffffff',

    'primary-text-color': '#1f1e1d',
    'second-text-color': '#2f2e2b',
    'comment-text-color': '#5e5d59',
    'lowest-text-color': '#75746e',

    'img-brightness': '0',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#b5553a14',
    'accent-text': '#a14b31',
    'surface-2': '#edebe4',
    'surface-3': '#e2e0d8',
    'stroke': '#1f1e1d12',
    'stroke-strong': '#1f1e1d1f',
    'focus-ring': '#b5553a40',
    'card-shadow': '0 1px 2px #1f1e1d0a',
    'float-shadow': '0 12px 32px #1f1e1d1f, 0 2px 6px #1f1e1d0f',
    'flow-fill': '#b5553a0a',
    'flow-fill-high': '#b5553a14',
    'flow-edge': '#b5553a33',
    // Kept for components that still read the old glass names.
    'glass-stroke': '#1f1e1d12',
    'glass-highlight': 'transparent',
    'glass-fill': '#edebe4',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#2f2e2b',
    'compare-tag-background-color': '#edebe4',
  },
};
