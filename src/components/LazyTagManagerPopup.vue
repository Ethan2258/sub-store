<template>
  <!-- Mount hidden first so NutUI runs its normal opening transition.
       Keep it alive through the closing animation, then release its watchers. -->
  <TagManagerPopup
    v-if="visible || mounted"
    :visible="mounted && visible"
    @vue:mounted="mounted = true"
    @update:visible="emit('update:visible', $event)"
    @closed="mounted = false"
  />
</template>

<script lang="ts" setup>
import { defineAsyncComponent, ref } from "vue";

const TagManagerPopup = defineAsyncComponent(() => import("./TagManagerPopup.vue"));
defineProps<{ visible: boolean }>();
const emit = defineEmits(["update:visible"]);
const mounted = ref(false);
</script>
