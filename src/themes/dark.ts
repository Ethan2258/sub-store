// Default dark theme: warm charcoal page, raised cards, clay accent.
export default {
  meta: {
    name: '暖灰',
    author: 'Ethan',
    label: 'dark',
    extend: '',
  },
  colors: {
    'primary-color': '#d97757',
    'primary-color-end': '#d97757',
    'second-color': '#b8b5ac',
    'third-color': '#8c8a83',
    'button-text-color': '#1a1918',

    'danger-color': '#d97757',
    'succeed-color': '#f2f1ec',

    'icon-nav-bar-right': '#d8d5cc',
    'unimportant-icon-color': '#ffffff4d',

    'status-bar-background-color': '#1a1918',
    'background-color': '#1a1918',
    'nav-bar-color': '#1a1918d9',
    'tab-bar-color': '#23222080',
    'popup-color': '#262523',
    'divider-color': '#ffffff12',
    'card-color': '#232220',
    'dialog-color': '#262523',
    'switch-close-background-color': '#3a3936',
    'switch-active-background-color': '#d97757',
    'compare-item-background-color': '#2c2b28',
    'picker-mask-near-color': '#26252366',
    'picker-mask-far-color': '#262523',

    'primary-text-color': '#f2f1ec',
    'second-text-color': '#dedbd2',
    'comment-text-color': '#b8b5ac',
    'lowest-text-color': '#9c9a92',

    'img-brightness': '100',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#d977571f',
    'accent-text': '#e08a6d',
    'surface-2': '#2c2b28',
    'surface-3': '#3a3936',
    'stroke': '#ffffff0f',
    'stroke-strong': '#ffffff1f',
    'focus-ring': '#d9775759',
    'card-shadow': 'none',
    'float-shadow': '0 16px 40px #00000080, 0 2px 8px #0000004d',
    'flow-fill': '#d977570f',
    'flow-fill-high': '#d977571a',
    'flow-edge': '#d9775740',
    // Kept for components that still read the old glass names.
    'glass-stroke': '#ffffff0f',
    'glass-highlight': 'transparent',
    'glass-fill': '#2c2b28',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#dedbd2',
    'compare-tag-background-color': '#3a3936',
  },
};
