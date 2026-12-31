<script setup lang="ts">
import { computed } from 'vue'

import { getPropertyEditor } from '../core/plugin'
import { isSchemaValue } from '../core/schema'
import type { PropertySchema, SchemaValue } from '../core/types'

/*
 * Hosts a plugin-registered custom property editor. The plugin API
 * contract (see core/plugin and docs/plugin-api.md) is that the editor
 * receives `modelValue` and `field` props and emits
 * `update:modelValue`; this wrapper is the one place that speaks that
 * contract, so the inspector cannot drift from it. Emitted values are
 * validated before they reach the page schema: an editor emitting a
 * non-JSON-safe value (Infinity, a cyclic object, a Date, ...) would
 * otherwise be silently mangled by JSON cloning on save, or throw
 * while cloning. Invalid values surface through `invalid` instead.
 */
const props = defineProps<{
  field: PropertySchema
  modelValue: SchemaValue
}>()

const emit = defineEmits<{
  'update:modelValue': [value: SchemaValue]
  invalid: [value: unknown]
}>()

const editorComponent = computed(() =>
  props.field.editor ? getPropertyEditor(props.field.editor)?.component : undefined,
)

function handleUpdate(value: unknown): void {
  if (isSchemaValue(value)) {
    emit('update:modelValue', value)
  } else {
    emit('invalid', value)
  }
}
</script>

<template>
  <component
    :is="editorComponent"
    v-if="editorComponent"
    :model-value="modelValue"
    :field="field"
    @update:model-value="handleUpdate"
  />
</template>
