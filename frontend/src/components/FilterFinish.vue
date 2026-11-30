<script setup>
import { computed, ref, watchEffect } from 'vue';
import { drawPhotoFinish, photoFilters, filterEffects } from '../photoFilters.js';

const props = defineProps({ filter: String, width: { type: Number, default: 1280 }, height: { type: Number, default: 960 }, seed: { type: Number, default: 1 } });
const canvas = ref(null);
const hasFinish = computed(() => !!photoFilters.find(filter => filter.id === props.filter)?.finish);
const blendMode = computed(() => photoFilters.find(filter => filter.id === props.filter)?.finish?.blend || 'normal');
watchEffect(() => {
  if (!canvas.value) return;
  canvas.value.width = props.width;
  canvas.value.height = props.height;
  const context = canvas.value.getContext('2d');
  if (context) drawPhotoFinish(context, 0, 0, props.width, props.height, filterEffects[props.filter], props.seed);
}, { flush: 'post' });
</script>

<template><canvas v-if="hasFinish" ref="canvas" class="filter-finish" :style="{ mixBlendMode: blendMode }" aria-hidden="true"></canvas></template>

<style scoped>
.filter-finish{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}
</style>
