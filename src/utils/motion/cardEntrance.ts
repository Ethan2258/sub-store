// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

import { isPageTransitionRunning } from './pageTransitions';

// List cards rise into place one after another when they first appear, e.g.
// when the subscriptions arrive after the app starts. Each card animates once:
// dragging, sorting or refreshing a list moves or reuses the same elements and
// does not replay it. During a page transition the whole page is already
// animating, so cards added then appear as they are.

const ROW_SELECTOR = '.draggable-item, .draggable-itemsync';
// Sortable's floating copy of the card being dragged.
const DRAG_COPY_SELECTOR = '.sortable-fallback, .sortable-drag';
const STAGGER_MS = 22;
const MAX_STAGGER_STEPS = 6;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const seen = new WeakSet<Element>();

// Rows persist while their contents may mount on scroll. Ignore these inner
// changes, including traffic and icon updates, instead of scanning them.
const collectRows = (records: MutationRecord[]) => {
  const rows: HTMLElement[] = [];
  const collect = (row: HTMLElement) => {
    if (seen.has(row)) return;
    seen.add(row);
    rows.push(row);
  };
  records.forEach((record) => {
    if (!record.addedNodes.length || (record.target instanceof Element && record.target.closest(ROW_SELECTOR))) return;
    record.addedNodes.forEach((node) => {
      if (!(node instanceof HTMLElement) || !node.isConnected) return;
      if (node.matches(ROW_SELECTOR)) collect(node);
      else if (node.firstElementChild) node.querySelectorAll<HTMLElement>(ROW_SELECTOR).forEach(collect);
    });
  });
  return rows;
};

export const installCardEntrance = (container: HTMLElement) => {
  if (typeof container.animate !== 'function' || typeof MutationObserver === 'undefined') return;

  const observer = new MutationObserver((records) => {
    const rows = collectRows(records);
    if (rows.length === 0 || reducedMotion.matches || isPageTransitionRunning()) return;

    // Finish measuring before starting any animation. A placeholder has no
    // card yet and must not force a layout read or animate on later scroll.
    const viewportHeight = window.innerHeight;
    const cards: HTMLElement[] = [];
    rows.forEach((row) => {
      const card = row.querySelector<HTMLElement>('.sub-item-wrapper');
      if (!card || row.closest(DRAG_COPY_SELECTOR)) return;
      const rect = row.getBoundingClientRect();
      if (rect.height > 0 && rect.top <= viewportHeight && rect.bottom >= 0) cards.push(card);
    });

    cards.forEach((card, step) => {
      card.animate(
        [
          { opacity: 0, transform: 'translateY(14px) scale(0.98)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 320,
          delay: Math.min(step, MAX_STAGGER_STEPS) * STAGGER_MS,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      );
    });
  });

  observer.observe(container, { childList: true, subtree: true });
};
