// Default light theme: pure Zinc monochrome, crisp white cards, near-black primary.
export default {
  meta: {
    name: '极简黑白',
    author: 'Ethan',
    label: 'light',
    extend: '',
  },
  colors: {
    'primary-color': '#18181b',
    'primary-color-end': '#18181b',
    'second-color': '#52525b',
    'third-color': '#71717a',
    'button-text-color': '#fafafa',

    'danger-color': '#dc2626',
    'succeed-color': '#18181b',

    'icon-nav-bar-right': '#52525b',
    'unimportant-icon-color': '#09090b38',

    'status-bar-background-color': '#f4f4f5',
    'background-color': '#f4f4f5',
    'nav-bar-color': '#f4f4f5de',
    'tab-bar-color': '#ffffffeb',
    'popup-color': '#ffffff',
    'divider-color': '#09090b12',
    'card-color': '#ffffff',
    'dialog-color': '#ffffff',
    'switch-close-background-color': '#e4e4e7',
    'switch-active-background-color': '#18181b',
    'compare-item-background-color': '#f4f4f5',
    'picker-mask-near-color': '#ffffff66',
    'picker-mask-far-color': '#ffffff',

    'primary-text-color': '#09090b',
    'second-text-color': '#27272a',
    'comment-text-color': '#52525b',
    'lowest-text-color': '#71717a',

    'img-brightness': '0',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#18181b12',
    'accent-text': '#09090b',
    'surface-2': '#f4f4f5',
    'surface-3': '#e4e4e7',
    'stroke': '#09090b12',
    'stroke-strong': '#09090b24',
    'focus-ring': '#18181b26',
    'card-shadow': '0 1px 2px #09090b0a',
    'float-shadow': '0 16px 36px #09090b17, 0 2px 6px #09090b0a',
    'flow-fill': '#18181b0a',
    'flow-fill-high': '#18181b14',
    'flow-edge': '#18181b1f',
    'flow-edge-high': '#18181b3d',
    // Kept for components that still read legacy glass token names.
    'glass-stroke': '#09090b12',
    'glass-highlight': 'transparent',
    'glass-fill': '#f4f4f5',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#27272a',
    'compare-tag-background-color': '#f4f4f5',
  },
};
