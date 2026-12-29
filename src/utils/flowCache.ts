// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

// Last known traffic per subscription, so the list can show it right away and
// refresh it in the background. Never persist URLs, node content or metadata.
import { watch } from 'vue';

import type { useSubsStore } from '@/store/subs';
import { getFlowsUrlList } from '@/utils/getFlowsUrlList';

const STORAGE_KEY = 'subFlowCache:v2';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
type CachedFlow = { at: number; data: Pick<Flow, 'status' | 'data'> };

const snapshot = (flow: MyAxiosRes | undefined, at: number): CachedFlow | null => {
  if (flow?.status !== 'success' || !flow.data?.usage) return null;
  const { total, expires, remainingDays, usage: { upload, download } } = flow.data;
  if (![upload, download, total].every(Number.isFinite)) return null;
  return {
    at,
    data: {
      status: 'success',
      data: {
        total,
        usage: { upload, download },
        expires: Number.isFinite(expires) ? expires : undefined,
        remainingDays: Number.isFinite(remainingDays) ? remainingDays : undefined,
      },
    },
  };
};

const readCache = () => {
  // Names such as "constructor" are valid subscription names.
  const cache: Record<string, CachedFlow> = Object.create(null);
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const now = Date.now();
    for (const name of Object.keys(parsed)) {
      const entry = parsed[name];
      if (!Number.isFinite(entry?.at) || now - entry.at > MAX_AGE) continue;
      const cached = snapshot(entry.data, entry.at);
      if (cached) cache[name] = cached;
    }
  } catch {
    // Storage may be unavailable or contain invalid JSON.
  }
  return cache;
};

// A small, synchronous FNV-1a cache namespace keeps backend paths out of
// storage. Include it when queuing changes, since the user may switch
// backends before the next flush.
const backendPrefix = (host: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < host.length; i++) hash = Math.imul(hash ^ host.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16) + ':';
};
let prefix = '';
const pending = new Map<string, CachedFlow | null>();
let timer: ReturnType<typeof setTimeout> | undefined;

const flush = () => {
  clearTimeout(timer);
  timer = undefined;
  if (!pending.size) return;
  // Merge with the latest on-disk version in case another tab wrote entries.
  const cache = readCache();
  for (const [name, entry] of pending) {
    if (entry) cache[name] = entry;
    else delete cache[name];
  }
  pending.clear();
  try {
    // Clearing all frontend data triggers a reload (and pagehide).
    // Don't recreate the cache with traffic that was still in the queue.
    if (localStorage.length === 0) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Storage may be full or disabled; the cache is only a convenience.
  }
};

// Record only the changed subscription. One timer per burst avoids a deep
// traversal and a synchronous localStorage round trip for every response.
export const cacheFlow = (name: string, flow?: MyAxiosRes) => {
  pending.set(prefix + name, snapshot(flow, Date.now()));
  timer ??= setTimeout(flush, 300);
};

let installed = false;
export const installFlowCache = (store: ReturnType<typeof useSubsStore>, backend: string) => {
  prefix = backendPrefix(backend);
  if (installed) return;
  installed = true;
  try {
    // Old entries have no backend identity and cannot be migrated safely.
    localStorage.removeItem('subFlowCache:v1');
  } catch {
    // Private browsing may disable storage.
  }
  window.addEventListener('pagehide', flush);

  // Entries are marked cached, so fetchFlows still counts them as missing.
  watch(
    () => store.subs,
    (subs) => {
      if (!subs.length) return;
      const cache = readCache();
      getFlowsUrlList(subs).forEach(([url, name, noFlow, hideExpire, showRemaining]) => {
        const key = prefix + name;
        const entry = pending.has(key) ? pending.get(key) : cache[key];
        if (noFlow || url in store.flows || !entry) return;
        (store.flows as Record<string, any>)[url] = { ...entry.data, hideExpire, showRemaining, cached: true };
      });
    },
    { flush: 'sync' },
  );
};
