<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useColorMode } from '@vueuse/core'
import { NConfigProvider } from 'naive-ui/es/config-provider'
import type { GlobalTheme } from 'naive-ui/es/config-provider'
import { NGlobalStyle } from 'naive-ui/es/global-style'

import BuilderShell from './BuilderShell.vue'

const colorMode = useColorMode({
  selector: 'html',
  attribute: 'class',
  storageKey: 'naiven-color-mode',
  initialValue: 'auto',
  modes: {
    light: 'light',
    dark: 'dark',
  },
})
const isDark = computed(() => colorMode.value === 'dark')

// The dark theme is loaded on demand so the light bundle stays small.
const darkTheme = shallowRef<GlobalTheme | null>(null)
let darkThemePromise: Promise<void> | undefined
const naiveTheme = computed(() => (isDark.value ? darkTheme.value : null))

function ensureDarkTheme(): Promise<void> {
  if (darkTheme.value) {
    return Promise.resolve()
  }

  return (darkThemePromise ??= import('naive-ui/es/themes/dark')
    .then((module) => {
      darkTheme.value = module.darkTheme
    })
    .catch((error: unknown) => {
      darkThemePromise = undefined
      throw error
    }))
}

function toggleTheme(): void {
  colorMode.value = isDark.value ? 'light' : 'dark'
}

watch(
  isDark,
  (dark) => {
    if (dark) {
      void ensureDarkTheme().catch(() => undefined)
    }
  },
  { immediate: true },
)
</script>

<template>
  <NConfigProvider :theme="naiveTheme">
    <NGlobalStyle />
    <BuilderShell :is-dark="isDark" @toggle-theme="toggleTheme" />
  </NConfigProvider>
</template>
