// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 ZHENG YI HENG

import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import { useSettingsStore } from '@/store/settings';
import { useSubsStore } from '@/store/subs';

// Used share of a subscription's traffic: a fill behind the card and a
// percentage after the traffic line, unless 订阅进度样式 is hidden. `line` is
// what the card shows for the traffic; it is a plain string while loading and
// for local subscriptions, which have no meter.
export const useFlowMeter = (getSub: () => Sub | undefined, getLine: () => unknown) => {
  const { flows } = storeToRefs(useSubsStore());
  const { appearanceSetting } = storeToRefs(useSettingsStore());

  const flowMeter = computed(() => {
    const sub = getSub();
    if (appearanceSetting.value.subProgressStyle !== 'background') return null;
    if (!sub || typeof getLine() !== 'object') return null;

    const flow = (flows.value[sub.url] || flows.value[sub.name]) as Flow | undefined;
    const { total, usage } = flow?.data ?? {};
    if (flow?.status !== 'success' || !usage || !(total > 0)) return null;

    const used = (usage.upload + usage.download) / total;
    if (!Number.isFinite(used)) return null;
    const percent = Math.min(Math.max(used, 0), 1) * 100;
    const label = percent > 0 && percent < 0.1
      ? '<0.1%'
      : `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
    return { percent, label };
  });

  const flowPercent = computed(() => (flowMeter.value ? ` · ${flowMeter.value.label}` : ''));

  return { flowMeter, flowPercent };
};
