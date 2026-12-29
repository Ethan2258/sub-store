// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

// Cancels requests started by a store action without passing an AbortSignal
// through the store and API functions. Those are upstream's code, and every
// extra parameter there turned into a merge conflict sooner or later.
//
//   runInRequestScope(signal, () => store.fetchSomething())
//
// Requests sent while the callback runs are tied to the signal. Work queued
// with runFrontendRequestTask keeps the scope until it runs. The scope does
// not reach past an `await` in the callback, so a request sent later is simply
// not cancellable.
import type { AxiosInstance } from 'axios';

let currentSignal: AbortSignal | undefined;
const attached = new WeakSet<AxiosInstance>();

export const runInRequestScope = <T>(signal: AbortSignal | undefined, run: () => T): T => {
  const previous = currentSignal;
  currentSignal = signal;
  try {
    return run();
  } finally {
    currentSignal = previous;
  }
};

// Lets a queued task keep the scope it was queued in.
export const bindRequestScope = <T, O extends { signal?: AbortSignal }>(
  task: () => Promise<T>,
  options: O,
): [() => Promise<T>, O] => {
  const signal = currentSignal;
  if (!signal) return [task, options];
  return [() => runInRequestScope(signal, task), { ...options, signal: options.signal ?? signal }];
};

export const attachRequestScope = (service: AxiosInstance) => {
  if (attached.has(service)) return;
  attached.add(service);
  // `synchronous` makes axios read the scope while the caller is running.
  service.interceptors.request.use(
    (config) => {
      if (!config.signal && currentSignal) config.signal = currentSignal;
      return config;
    },
    undefined,
    { synchronous: true },
  );
};
