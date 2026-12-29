// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

import { nextTick } from 'vue';
import type { RouteLocationNormalized, Router } from 'vue-router';

// Tabs fade the live content. Detail pages slide in and out with the View
// Transitions API, keeping the navigation bars in place (see motion.scss).
// Browsers without the API, and users who ask for reduced motion, get the
// instant change they had before.

export type PageTransitionDirection = 'fade' | 'forward' | 'back';

type ViewTransitionLike = { ready?: Promise<void>; finished: Promise<void> };
type StartViewTransition = (update: () => Promise<void>) => ViewTransitionLike;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let running = 0;
let tabFade: Animation | undefined;

/** True while a page transition animates, so other entrance effects can wait. */
export const isPageTransitionRunning = () => running > 0 || tabFade?.playState === 'running';

const isTabRoute = (route: RouteLocationNormalized) => route.meta?.needTabBar === true;

const getHistoryPosition = (): number | undefined => {
  const position = window.history.state?.position;
  return typeof position === 'number' ? position : undefined;
};

const getDirection = (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  pop: PopInfo | null,
  currentPosition: number | undefined,
): PageTransitionDirection => {
  if (isTabRoute(to) && isTabRoute(from)) return 'fade';

  if (pop && pop.position !== undefined && currentPosition !== undefined) {
    return pop.position < currentPosition ? 'back' : 'forward';
  }

  const toDepth = isTabRoute(to) ? 0 : 1;
  const fromDepth = isTabRoute(from) ? 0 : 1;
  return toDepth < fromDepth ? 'back' : 'forward';
};

type PopInfo = {
  position?: number;
  // The browser already animated this navigation (e.g. iOS swipe back).
  hasUAVisualTransition: boolean;
};

export const installPageTransitions = (router: Router) => {
  const startViewTransition = (document as Document & {
    startViewTransition?: StartViewTransition;
  }).startViewTransition?.bind(document);
  if (!startViewTransition) return;

  const root = document.documentElement;
  let pendingPop: PopInfo | null = null;
  let currentPosition = getHistoryPosition();
  let pendingUpdate: { to: RouteLocationNormalized; finish: () => void } | undefined;
  let pendingTab: RouteLocationNormalized | undefined;

  // Registered in the capture phase so it runs before vue-router reacts to the
  // same event and starts the navigation.
  window.addEventListener(
    'popstate',
    (event) => {
      pendingPop = {
        position: typeof event.state?.position === 'number' ? event.state.position : undefined,
        hasUAVisualTransition: (event as PopStateEvent & { hasUAVisualTransition?: boolean })
          .hasUAVisualTransition === true,
      };
    },
    true,
  );

  router.beforeResolve((to, from) => {
    const pop = pendingPop;
    pendingPop = null;
    // A new navigation may supersede one still waiting for its first snapshot.
    pendingUpdate?.finish();
    pendingTab = undefined;
    tabFade?.cancel();
    tabFade = undefined;

    if (
      reducedMotion.matches
      || document.visibilityState === 'hidden'
      || from.matched.length === 0
      || to.path === from.path
      || pop?.hasUAVisualTransition
    ) {
      return true;
    }

    const direction = getDirection(to, from, pop, currentPosition);
    if (direction === 'fade') {
      pendingTab = to;
      return true;
    }

    return new Promise<boolean>((resolve) => {
      let endCapture: (() => void) | undefined;
      const finish = () => {
        if (pendingUpdate?.finish !== finish) return;
        pendingUpdate = undefined;
        window.clearTimeout(timeout);
        if (endCapture) endCapture();
        else resolve(true);
      };
      pendingUpdate = { to, finish };
      // Allow navigation even when the browser never invokes the update.
      let timeout = window.setTimeout(finish, 500);

      const settle = () => {
        running -= 1;
        if (running === 0) delete root.dataset.pageTransition;
      };

      root.dataset.pageTransition = direction;
      running += 1;

      try {
        const transition = startViewTransition(
          () => new Promise<void>((done) => {
            // The navigation already went ahead without waiting (see below).
            if (pendingUpdate?.finish !== finish) {
              done();
              return;
            }
            endCapture = done;
            window.clearTimeout(timeout);
            // Never keep the page frozen if the navigation does not complete.
            timeout = window.setTimeout(finish, 1500);
            resolve(true);
          }),
        );
        // Superseded transitions reject ready even though navigation succeeds.
        transition.ready?.catch(() => {});
        transition.finished.then(settle, settle);
      } catch {
        settle();
        finish();
      }
    });
  });

  router.afterEach(async (to, _, failure) => {
    pendingPop = null;
    currentPosition = getHistoryPosition() ?? currentPosition;
    if (pendingTab === to) {
      pendingTab = undefined;
      // The layout survives tab switches. Fade it without a full-page snapshot
      // that would swallow subsequent taps and scrolling until the fade ends.
      if (!failure) {
        tabFade = document.querySelector('.app-layout-wrapper')?.animate?.(
          [{ opacity: 0.45 }, { opacity: 1 }],
          { duration: 180, easing: 'ease-out' },
        );
      }
      return;
    }
    const update = pendingUpdate;
    if (update?.to !== to) return;

    // The router's own afterEach restores the scroll position after the next
    // tick; let that run first so the new page is captured where it will stay.
    await nextTick();
    update.finish();
  });

  router.onError((_, to) => {
    if (pendingUpdate?.to === to) pendingUpdate.finish();
  });
};
