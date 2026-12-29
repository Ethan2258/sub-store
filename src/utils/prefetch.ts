// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

// Tabs other than subscriptions load on demand (router/index.ts) so the first
// page downloads less. Fetch them once the app has started and is idle, so the
// first switch to another tab is still instant. Skipped when the browser is
// asked to save data; the tabs then load when opened.
const tabPages = [
  () => import('@/views/File.vue'),
  () => import('@/views/Sync.vue'),
  () => import('@/views/My.vue'),
];

const START_DELAY_MS = 1500;

export const prefetchTabPages = () => {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;

  // Spread module evaluation across idle periods. A direct navigation still
  // imports its page immediately, even if a previous prefetch failed.
  const schedule = (index: number) => {
    if (index >= tabPages.length || document.hidden || connection?.saveData
      || ['slow-2g', '2g'].includes(connection?.effectiveType)) return;

    const load = async () => {
      if (document.hidden) return;
      await tabPages[index]().catch(() => {});
      schedule(index + 1);
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(load, { timeout: 3000 });
    } else {
      window.setTimeout(load, 100);
    }
  };
  window.setTimeout(() => schedule(0), START_DELAY_MS);
};
