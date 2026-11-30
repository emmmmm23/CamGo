<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import LandingPage from './App.vue';
import CameraPage from './components/CameraPage.vue';

const hash = ref(window.location.hash);
const isCamera = computed(() => hash.value.split('?')[0] === '#camera');
const initialFilter = computed(() => new URLSearchParams(hash.value.split('?')[1]).get('filter') || 'original');
function updateRoute() { hash.value = window.location.hash; }
window.addEventListener('hashchange', updateRoute);
watch(isCamera, value => {
  document.title = value ? 'Your photo booth — Capturo' : 'Capturo — A little retro. A lot of you.';
  window.scrollTo(0, 0);
}, { immediate: true });
onBeforeUnmount(() => window.removeEventListener('hashchange', updateRoute));
</script>

<template>
  <CameraPage v-if="isCamera" :initial-filter="initialFilter" />
  <LandingPage v-else />
</template>
