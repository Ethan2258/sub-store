import type { ObjectDirective } from 'vue';

// Track the actual viewport, not the wider preload margin of DeferredListItem.
// Never put a subscription URL in the DOM or measure layout on scroll.
const keys = new WeakMap<Element, string>();
const visible = new Map<Element, string>();
const observer = typeof IntersectionObserver === 'undefined' ? null :
  new IntersectionObserver(entries => {
    for (const entry of entries) {
      const key = keys.get(entry.target);
      if (entry.isIntersecting && key) visible.set(entry.target, key);
      else visible.delete(entry.target);
    }
  });

function setKey(el: Element, key: string | undefined) {
  if (!observer || key === keys.get(el)) return;
  if (key) {
    keys.set(el, key);
    if (visible.has(el)) visible.set(el, key);
    else observer.observe(el);
  } else {
    keys.delete(el);
    visible.delete(el);
    observer.unobserve(el);
  }
}

export const vFlowPriority: ObjectDirective<HTMLElement, string | undefined> = {
  mounted: (el, { value }) => setKey(el, value),
  updated: (el, { value }) => setKey(el, value),
  beforeUnmount: el => setKey(el, undefined),
};

// Read visibility when a slot frees up. A jump, search or filter can bring
// items to the front without cancelling requests that are already in flight.
export const createFlowPicker = <T>(waiting: Map<string, T>) => {
  // Reuse the iterator rather than rescanning removed entries each time.
  const order = waiting.keys();
  return (): T | undefined => {
    if (!waiting.size) return;
    for (const key of visible.values()) {
      if (!waiting.has(key)) continue;
      const request = waiting.get(key);
      waiting.delete(key);
      return request;
    }
    const key = order.next().value;
    const request = waiting.get(key);
    waiting.delete(key);
    return request;
  };
};
