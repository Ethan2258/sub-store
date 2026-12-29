<template>
  <div ref="row" :class="{ 'has-remark': !!item.remark }" @click.capture="keepActiveCard">
    <slot v-if="ready" />
    <div
      v-else
      class="card-placeholder"
      :style="{ height: measuredDual === dual ? measuredHeight : undefined }"
      tabindex="0"
      @focus="focusCard"
    >
      {{ item.displayName || item["display-name"] || item.name || item.id }}
    </div>
  </div>
</template>

<script lang="ts">
// Sortable needs every row and index, but only nearby controls need to
// stay mounted. The larger exit margin prevents churn on short reversals.
const handlers = new WeakMap<Element, { show: () => void; hide: (height: number) => void }>();
const near = typeof IntersectionObserver === "undefined" ? null
  : new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) handlers.get(entry.target)?.show();
    }
  }, { rootMargin: "480px 0px" });
const far = !near ? null : new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) handlers.get(entry.target)?.hide(entry.boundingClientRect.height);
  }
}, { rootMargin: "1600px 0px" });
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
const ready = ref(!near || eager());
let measuredHeight: string | undefined;
let measuredDual: boolean | undefined;

const reveal = () => {
  if (ready.value || !row.value) return;
  near.unobserve(row.value);
  ready.value = true;
  far.observe(row.value);
};

const hide = (height: number) => {
  const el = row.value;
  if (!el || !ready.value || eager() || !height) return;
  if (el.contains(document.activeElement) || el.matches(".chosensub, .sortable-ghost")
    || el.querySelector("[data-swipe-open], .is-touching")) return;
  // IntersectionObserver already measured the row. Preserve the exact
  // height (including fractional pixels) without reading layout on scroll.
  measuredHeight = `${height}px`;
  measuredDual = props.dual;
  far.unobserve(el);
  ready.value = false;
  near.observe(el);
};

// A click can start an asynchronous preview or toggle a local menu.
// Keep those controls alive even if a dialog changes the scroll position.
const keepActiveCard = (event: MouseEvent) => {
  if (ready.value && (event.target as Element).closest(".sub-item-swipe")) {
    far?.unobserve(row.value);
  }
};

const focusCard = async () => {
  reveal();
  await nextTick();
  row.value?.querySelector<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]")?.focus();
};

if (!ready.value) {
  onMounted(() => {
    handlers.set(row.value, { show: reveal, hide });
    near.observe(row.value);
  });
  onBeforeUpdate(() => {
    if (!ready.value && eager()) reveal();
  });
  onBeforeUnmount(() => {
    handlers.delete(row.value);
    near.unobserve(row.value);
    far.unobserve(row.value);
  });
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
