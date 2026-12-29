// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

// Last known traffic per subscription, so the list can show it right away and
// refresh it in the background. Keyed by subscription name and holding only
// the usage figures: no URLs (they carry tokens) and no node content.
//
// It watches the subscriptions store from outside instead of living in it, to
// keep src/store/subs.ts close to upstream.
import { toRaw, watch } from 'vue';

import type { useSubsStore } from '@/store/subs';
import { getFlowsUrlList } from '@/utils/getFlowsUrlList';

const STORAGE_KEY = 'subFlowCache:v1';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
type CachedFlow = { at: number; data: any };

const readCache = (): Record<string, CachedFlow> => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeCache = (cache: Record<string, CachedFlow>) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Storage may be full or disabled; the cache is only a convenience.
  }
};

let installed = false;

export const installFlowCache = (store: ReturnType<typeof useSubsStore>) => {
  if (installed) return;
  installed = true;
  const saved = new Map<string, unknown>();

  // A new list arrived: show the last known traffic until fresh numbers do.
  // Entries are marked `cached`, so fetchFlows still counts them as missing.
  watch(
    () => store.subs,
    (subs) => {
      const cache = readCache();
      const now = Date.now();
      getFlowsUrlList(subs).forEach(([url, name, noFlow, hideExpire, showRemaining]) => {
        const entry = cache[name];
        if (noFlow || url in store.flows || !entry || now - entry.at > MAX_AGE) return;
        (store.flows as Record<string, any>)[url] = { ...entry.data, hideExpire, showRemaining, cached: true };
      });
    },
    { flush: 'sync' },
  );

  // Fresh numbers arrived: remember them, and forget what no longer has any.
  watch(
    () => store.flows,
    (flows) => {
      let cache: Record<string, CachedFlow> | undefined;
      getFlowsUrlList(store.subs).forEach(([url, name]) => {
        const flow = toRaw((flows as Record<string, any>)[url]);
        if (!flow || flow.cached || saved.get(name) === flow) return;
        saved.set(name, flow);
        cache ??= readCache();
        if (flow.status === 'success' && flow.data?.usage) {
          cache[name] = { at: Date.now(), data: { status: flow.status, data: flow.data } };
        } else {
          delete cache[name];
        }
      });
      if (cache) writeCache(cache);
    },
    { deep: true },
  );
};
