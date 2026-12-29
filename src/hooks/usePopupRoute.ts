import type { Ref } from "vue";
import { watch } from "vue";

import { useLogsOverlayStore } from "@/store/logsOverlay";
import {
  isPopupHistoryState,
  pushPopupHistoryState,
} from "@/utils/popupHistory";

export const usePopupRoute = (popupController: Ref<boolean>) => {
  // A list can contain hundreds of preview controls. Only an open preview
  // needs a history listener. Vue runs the cleanup on close and unmount.
  watch(popupController, (open, _, onCleanup) => {
    if (!open) return;
    const logsOverlayStore = useLogsOverlayStore();
    pushPopupHistoryState();

    const onPopState = (event: PopStateEvent) => {
      // Going back from an overlaid log panel still leaves us in the preview.
      if (logsOverlayStore.isOpen || isPopupHistoryState(event.state ?? {})) return;
      popupController.value = false;
    };
    window.addEventListener("popstate", onPopState);
    onCleanup(() => window.removeEventListener("popstate", onPopState));
  });
};
