import { ref, watch } from "vue";
import type { WatchSource } from "vue";

export const useTagBarHeight = (sources: WatchSource<unknown>[]) => {
  const tagBarRef = ref<HTMLElement | null>(null);
  const tagBarHeight = ref(0);

  // Subscribe once per element. A wrapped tag row, a resize and a language
  // change all use the same measurement, without a deep watch on every tag.
  watch(tagBarRef, (element, _, onCleanup) => {
    if (!element) {
      tagBarHeight.value = 0;
      return;
    }
    const measure = () => { tagBarHeight.value = element.offsetHeight; };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    } else {
      const stop = watch(sources, measure, { flush: "post" });
      window.addEventListener("resize", measure);
      onCleanup(() => {
        stop();
        window.removeEventListener("resize", measure);
      });
    }
  }, { flush: "post" });

  return { tagBarRef, tagBarHeight };
};
