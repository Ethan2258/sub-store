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

type FlowTable = Record<string, CachedFlow>;
let memo: { raw: string; table: FlowTable; expires: number } | undefined;

// Large refreshes span many flushes. Reuse validated entries unless storage
// changed (including another tab) or the oldest entry reached its TTL.
const readCache = () => {
  const table: FlowTable = Object.create(null);
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || '{}';
    const now = Date.now();
    if (memo?.raw === raw && now < memo.expires) return memo.table;
    const parsed = JSON.parse(raw);
    let expires = Infinity;
    for (const name of Object.keys(parsed)) {
      const entry = parsed[name];
      if (!Number.isFinite(entry?.at) || now - entry.at >= MAX_AGE) continue;
      const cached = snapshot(entry.data, entry.at);
      if (!cached) continue;
      table[name] = cached;
      expires = Math.min(expires, cached.at + MAX_AGE);
    }
    memo = { raw, table, expires };
  } catch {
    memo = undefined;
  }
  return table;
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
  let changed = false;
  let expires = memo?.expires ?? Infinity;
  for (const [name, entry] of pending) {
    if (entry) {
      if (cache[name]?.at > entry.at) continue;
      cache[name] = entry;
      expires = Math.min(expires, entry.at + MAX_AGE);
    } else if (name in cache) {
      delete cache[name];
    } else continue;
    changed = true;
  }
  pending.clear();
  if (!changed) return;
  // Only reuse the modified table when the write succeeded.
  memo = undefined;
  try {
    // A pagehide after "clear all frontend data" must not recreate the cache.
    if (localStorage.length === 0) return;
    const raw = JSON.stringify(cache);
    localStorage.setItem(STORAGE_KEY, raw);
    memo = { raw, table: cache, expires };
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
