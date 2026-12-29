<!--
  SPDX-License-Identifier: GPL-3.0-only
  Copyright (C) 2026 ZHENG YI HENG

  The sliding capsule behind the active tab. It is one element that slides to
  the tab that becomes active and briefly stretches on the way, instead of a
  separate capsule appearing under each tab.
  Place it as the first child of <nut-tabbar> so the tab icons draw above it.
-->
<template>
  <span
    class="tabbar-capsule"
    :class="{ 'is-hidden': activeIndex < 0 }"
    :style="{
      width: `${100 / tabCount}%`,
      transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
    }"
    aria-hidden="true"
  >
    <span ref="glass" class="tabbar-capsule__glass" />
  </span>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps<{
  activeIndex: number;
  tabCount: number;
}>();

const glass = ref<HTMLElement>();
let stretchAnimation: Animation | undefined;

watch(
  () => props.activeIndex,
  (index, previous) => {
    stretchAnimation?.cancel();
    if (index < 0 || previous < 0 || !glass.value?.animate
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const amount = Math.min(0.3, 0.08 + Math.abs(index - previous) / props.tabCount * 0.65);
    stretchAnimation = glass.value.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: `scale(${1 + amount}, ${1 - amount / 3})`, offset: 0.35 },
        { transform: `scale(${1 - amount / 5}, ${1 + amount / 8})`, offset: 0.72 },
        { transform: 'scale(1, 1)' },
      ],
      { duration: 360, easing: 'ease-out' },
    );
  },
  { flush: 'post' },
);

onBeforeUnmount(() => stretchAnimation?.cancel());
</script>

<style lang="scss">
.tabbar-capsule {
  position: absolute;
  top: calc(var(--tab-padding-top) - 1px);
  left: 0;
  // Mirror the equal-width flex items. Percent translations automatically
  // follow viewport changes without reading layout on each tap or resize.
  display: flex;
  justify-content: center;
  height: 40px;
  pointer-events: none;

  transition:
    transform 360ms cubic-bezier(0.3, 1.3, 0.45, 1),
    opacity 200ms ease;

  &.is-hidden {
    opacity: 0;
    // A hidden tab has no slot. Don't animate back through the first tab.
    transition: none;
  }
}

.tabbar-capsule__glass {
  display: block;
  flex: 0 0 64px;
  height: 100%;
  box-sizing: border-box;
  border-radius: 999px;
  background: var(--surface-2, var(--glass-fill));
  border: 0;
  box-shadow: none;
}
</style>
