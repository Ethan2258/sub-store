<template>
  <div ref="row" :class="{ 'has-remark': !!item.remark }">
    <slot v-if="ready" />
    <div v-else class="card-placeholder" tabindex="0" @focus="focusCard">
      {{ item.displayName || item["display-name"] || item.name || item.id }}
    </div>
  </div>
</template>

<script lang="ts">
// Keep Sortable's direct children and indices intact. Only the expensive
// controls inside each row wait until they approach the viewport. Mount once
// so moving away never destroys an open swipe menu, dialog or keyboard focus.
const pending = new WeakMap<Element, () => void>();
const observer = typeof IntersectionObserver === "undefined" ? null
  : new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) pending.get(entry.target)?.();
    }
  }, { rootMargin: "480px 0px" });
</script>

<script lang="ts" setup>
import { useSystemStore } from "@/store/system";
import { nextTick, onBeforeUnmount, onBeforeUpdate, onMounted, ref } from "vue";

const props = defineProps<{
  index: number;
  dual: boolean;
  item: { name?: string; displayName?: string; "display-name"?: string; remark?: string; id?: string };
}>();

// Always render a full screen synchronously, including after a filter change.
// The store already tracks resize. Reading innerHeight while Vue is patching
// a filtered list would force a layout between successive row insertions.
const system = useSystemStore();
const eager = () => props.index < Math.ceil(system.screenHeight / 70) * (props.dual ? 2 : 1);
const row = ref<HTMLElement>();
const ready = ref(!observer || eager());

const stop = () => {
  if (row.value && pending.delete(row.value)) observer?.unobserve(row.value);
};
const reveal = () => {
  stop();
  ready.value = true;
};
const focusCard = async () => {
  reveal();
  await nextTick();
  row.value?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]")?.focus();
};

if (!ready.value) {
  onMounted(() => {
    pending.set(row.value, reveal);
    observer.observe(row.value);
  });
  onBeforeUpdate(() => {
    if (!ready.value && eager()) reveal();
  });
  onBeforeUnmount(stop);
}
</script>

<style scoped>
.card-placeholder {
  display: flex;
  align-items: center;
  padding: 0 16px;
  height: calc(var(--card-body-size) + 30px);
  background: var(--card-color);
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
}
</style>
