import { onBeforeUnmount, shallowRef } from "vue";

interface Swipe {
  $el: HTMLElement;
  open: (direction: "left" | "right") => void;
  close: () => void;
}

// :active can disappear as soon as the finger starts moving. Keep the
// transform transition off until touchend, when NutUI snaps to a side.
const trackTouch = (event: TouchEvent) => {
  (event.currentTarget as HTMLElement).classList.toggle("is-touching", event.type === "touchstart");
};

// NutUI emits open/close for both gestures and the desktop button. Update
// immediately so a second tap can't race a timer from the previous action.
export function useListSwipe(preview: () => void) {
  const swipe = shallowRef<Swipe>();
  const moreAction = shallowRef<HTMLElement>();
  let open = false;
  let ignoreClickUntil = 0;

  const closeSwipe = () => swipe.value?.close();
  const onOutsideClick = (event: MouseEvent) => {
    if (!swipe.value?.$el.contains(event.target as Node)) closeSwipe();
  };
  const stopListening = () => document.removeEventListener("click", onOutsideClick, true);
  onBeforeUnmount(stopListening);

  const setSwipeOpen = (value: boolean) => {
    open = value;
    // Ignore the synthetic click some touch browsers send after a swipe.
    ignoreClickUntil = performance.now() + 200;
    if (moreAction.value) moreAction.value.style.transform = value ? "rotate(180deg)" : "";
    if (value) document.addEventListener("click", onOutsideClick, true);
    else stopListening();
  };

  const swipeEvents = {
    // Only consume horizontal drags. Otherwise Chromium can interpret a
    // fast swipe as a fling and swallow the next tap to dismiss the menu.
    touchMovePreventDefault: true,
    onTouchstartPassive: trackTouch,
    onTouchendPassive: trackTouch,
    onTouchcancelPassive: trackTouch,
    onOpen: () => setSwipeOpen(true),
    onClose: () => setSwipeOpen(false),
  };

  const toggleSwipe = (actionsOnLeft: boolean) => {
    if (open) closeSwipe();
    else swipe.value?.open(actionsOnLeft ? "right" : "left");
  };

  const handleContentClick = (event: MouseEvent) => {
    event.stopPropagation();
    if (performance.now() < ignoreClickUntil) return;
    if (open) closeSwipe();
    else preview();
  };

  return { swipe, moreAction, swipeEvents, toggleSwipe, closeSwipe, handleContentClick };
}
