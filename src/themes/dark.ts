// Default dark theme: pure Zinc deep black page, raised dark cards, crisp white primary.
export default {
  meta: {
    name: '极简黑白',
    author: 'Ethan',
    label: 'dark',
    extend: '',
  },
  colors: {
    'primary-color': '#fafafa',
    'primary-color-end': '#fafafa',
    'second-color': '#a1a1aa',
    'third-color': '#8b8b94',
    'button-text-color': '#09090b',

    'danger-color': '#ef4444',
    'succeed-color': '#fafafa',

    'icon-nav-bar-right': '#a1a1aa',
    'unimportant-icon-color': '#ffffff4d',

    'status-bar-background-color': '#09090b',
    'background-color': '#09090b',
    'nav-bar-color': '#09090bde',
    'tab-bar-color': '#121215e6',
    'popup-color': '#18181b',
    'divider-color': '#ffffff14',
    'card-color': '#121215',
    'dialog-color': '#18181b',
    'switch-close-background-color': '#27272a',
    'switch-active-background-color': '#fafafa',
    'compare-item-background-color': '#1c1c20',
    'picker-mask-near-color': '#18181b66',
    'picker-mask-far-color': '#18181b',

    'primary-text-color': '#fafafa',
    'second-text-color': '#d4d4d8',
    'comment-text-color': '#a1a1aa',
    'lowest-text-color': '#8b8b94',

    'img-brightness': '100',
    'nav-bar-blur': '20px',
    'tab-bar-blur': '16px',
    'sticky-title-blur': '20px',

    // Design tokens used by design-system.scss.
    'accent-soft': '#ffffff17',
    'accent-text': '#fafafa',
    'surface-2': '#1c1c20',
    'surface-3': '#27272a',
    'stroke': '#ffffff14',
    'stroke-strong': '#ffffff26',
    'focus-ring': '#fafafa2e',
    'card-shadow': '0 1px 2px #00000066',
    'float-shadow': '0 20px 44px #000000a6, 0 2px 8px #00000066',
    'flow-fill': '#ffffff0a',
    'flow-fill-high': '#ffffff14',
    'flow-edge': '#ffffff1f',
    'flow-edge-high': '#ffffff42',
    // Kept for components that still read legacy glass token names.
    'glass-stroke': '#ffffff14',
    'glass-highlight': 'transparent',
    'glass-fill': '#1c1c20',
    'glass-sheen': 'transparent',

    'compare-tag-text-color': '#d4d4d8',
    'compare-tag-background-color': '#27272a',
  },
};
