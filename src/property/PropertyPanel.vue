<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronForwardOutline } from '@vicons/ionicons5'
import { NAlert } from 'naive-ui/es/alert'
import { NButton } from 'naive-ui/es/button'
import { NDescriptions, NDescriptionsItem } from 'naive-ui/es/descriptions'
import { NEmpty } from 'naive-ui/es/empty'
import { NForm, NFormItem } from 'naive-ui/es/form'
import { NIcon } from 'naive-ui/es/icon'
import { NInput } from 'naive-ui/es/input'
import { NInputNumber } from 'naive-ui/es/input-number'
import { NScrollbar } from 'naive-ui/es/scrollbar'
import { NSelect } from 'naive-ui/es/select'
import { NSlider } from 'naive-ui/es/slider'
import { NSpin } from 'naive-ui/es/spin'
import { NSwitch } from 'naive-ui/es/switch'

import { componentRegistry } from '../core/registry'
import { getPropertyEditor } from '../core/plugin'
import { isSchemaValue } from '../core/schema'
import {
  isComponentSchemaNode,
  isTextSchemaNode,
  type ComponentSchemaNode,
  type PropertySchema,
  type SchemaValue,
} from '../core/types'
import { useBuilderStore } from '../stores/builder'
import CustomPropertyEditor from './CustomPropertyEditor.vue'

const emit = defineEmits<{
  close: []
}>()

const store = useBuilderStore()
const inferredPropsSchema = ref<readonly PropertySchema[]>([])
const jsonDrafts = ref<Record<string, string>>({})
const jsonErrors = ref<Record<string, string | undefined>>({})
const isLoadingProps = ref(false)
const loadError = ref<string | null>(null)
let loadToken = 0

const textNode = computed(() => {
  const node = store.selectedNode.value

  return node && isTextSchemaNode(node) ? node : undefined
})
const componentNode = computed(() => {
  const node = store.selectedNode.value

  return node && isComponentSchemaNode(node) ? node : undefined
})
const metadata = computed(() =>
  componentNode.value ? componentRegistry.getComponent(componentNode.value.type) : undefined,
)
const selectedNode = computed(() => store.selectedNode.value)
const selectedLabel = computed(() => {
  if (textNode.value) {
    return 'Text'
  }

  return metadata.value?.label ?? componentNode.value?.type ?? 'Nothing selected'
})
const activePropsSchema = computed<readonly PropertySchema[]>(() => {
  if (metadata.value?.propsSchema.length) {
    return metadata.value.propsSchema
  }

  return inferredPropsSchema.value
})
const propsSourceLabel = computed(() =>
  metadata.value?.propsSchema.length ? 'metadata' : 'runtime props',
)
const selectedScale = computed(() => {
  const transform = selectedNode.value?.style?.transform

  if (typeof transform !== 'string') {
    return 1
  }

  const match = transform.match(/scale\(([\d.]+)\)/)
  const scale = match ? Number(match[1]) : 1

  return Number.isFinite(scale) ? scale : 1
})

watch(
  () => componentNode.value?.type,
  async () => {
    const token = ++loadToken
    inferredPropsSchema.value = []
    loadError.value = null

    if (!metadata.value || metadata.value.propsSchema.length || !metadata.value.loadPropsSchema) {
      return
    }

    isLoadingProps.value = true

    try {
      const schema = await metadata.value.loadPropsSchema()

      if (token === loadToken) {
        inferredPropsSchema.value = schema
      }
    } catch (error) {
      if (token === loadToken) {
        loadError.value = error instanceof Error ? error.message : 'Failed to load props.'
      }
    } finally {
      if (token === loadToken) {
        isLoadingProps.value = false
      }
    }
  },
  { immediate: true },
)

watch(
  () => componentNode.value?.id,
  () => {
    jsonDrafts.value = {}
    jsonErrors.value = {}
  },
)

function fallbackValue(type: PropertySchema['type']): SchemaValue {
  if (type === 'boolean') {
    return false
  }

  if (type === 'number') {
    return 0
  }

  if (type === 'json') {
    return null
  }

  return ''
}

function toSchemaValue(value: unknown, fallback: SchemaValue): SchemaValue {
  if (value === undefined) {
    return fallback
  }

  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value
  }

  if (Array.isArray(value) || typeof value === 'object') {
    try {
      return JSON.parse(JSON.stringify(value)) as SchemaValue
    } catch {
      return fallback
    }
  }

  return fallback
}

function getPropValue(field: PropertySchema): SchemaValue {
  const node = componentNode.value
  const value = node?.props[field.name] ?? field.defaultValue

  return toSchemaValue(value, fallbackValue(field.type))
}

function updateProp(node: ComponentSchemaNode, field: PropertySchema, value: SchemaValue): void {
  store.updateNodeProps(node.id, {
    [field.name]: value,
  })
}

function clampScale(value: number): number {
  return Math.min(Math.max(value, 0.25), 3)
}

function handleScaleUpdate(value: number | null): void {
  if (!selectedNode.value || value === null || Number.isNaN(value)) {
    return
  }

  store.updateNodeStyle(selectedNode.value.id, {
    transform: `scale(${clampScale(value)})`,
    transformOrigin: 'top left',
  })
}

function handleTextUpdate(value: string): void {
  if (!textNode.value) {
    return
  }

  store.updateTextNode(textNode.value.id, value)
}

function handleStringUpdate(field: PropertySchema, value: string): void {
  if (!componentNode.value) {
    return
  }

  updateProp(componentNode.value, field, value)
}

function handleNumberUpdate(field: PropertySchema, value: number | null): void {
  if (!componentNode.value || value === null || !Number.isFinite(value)) {
    return
  }

  updateProp(componentNode.value, field, value)
}

function handleBooleanUpdate(field: PropertySchema, value: boolean): void {
  if (!componentNode.value) {
    return
  }

  updateProp(componentNode.value, field, value)
}

function hasCustomEditor(field: PropertySchema): boolean {
  return Boolean(field.editor && getPropertyEditor(field.editor))
}

function handleCustomEditorUpdate(field: PropertySchema, value: SchemaValue): void {
  if (!componentNode.value) {
    return
  }

  updateProp(componentNode.value, field, value)
  jsonErrors.value = {
    ...jsonErrors.value,
    [field.name]: undefined,
  }
}

function handleCustomEditorInvalid(field: PropertySchema): void {
  jsonErrors.value = {
    ...jsonErrors.value,
    [field.name]: 'Value is not JSON-safe',
  }
}

function selectOptions(field: PropertySchema): { label: string; value: string }[] {
  return (field.options ?? []).map((option) => ({ label: option, value: option }))
}

function formatJsonValue(field: PropertySchema): string {
  if (jsonDrafts.value[field.name] !== undefined) {
    return jsonDrafts.value[field.name]
  }

  return JSON.stringify(getPropValue(field), null, 2)
}

function handleJsonUpdate(field: PropertySchema, value: string): void {
  jsonDrafts.value = {
    ...jsonDrafts.value,
    [field.name]: value,
  }
}

function commitJsonInput(field: PropertySchema): void {
  if (!componentNode.value) {
    return
  }

  const raw = jsonDrafts.value[field.name] ?? formatJsonValue(field)

  try {
    const parsed: unknown = raw.trim() ? JSON.parse(raw) : null
    // JSON.parse accepts overflowing literals like 1e999, yielding
    // Infinity, which would silently persist as null, and nesting deep
    // enough to overflow later recursion. Reject both instead.
    if (!isSchemaValue(parsed)) {
      jsonErrors.value = {
        ...jsonErrors.value,
        [field.name]: 'Value is not JSON-safe',
      }
      return
    }
    updateProp(componentNode.value, field, parsed)
    jsonErrors.value = {
      ...jsonErrors.value,
      [field.name]: undefined,
    }
  } catch {
    jsonErrors.value = {
      ...jsonErrors.value,
      [field.name]: 'Invalid JSON',
    }
  }
}
</script>

<template>
  <aside class="panel">
    <header class="panel-header">
      <div class="panel-title-row">
        <h2 class="panel-title">Inspector</h2>
        <NButton
          quaternary
          size="small"
          aria-label="Hide inspector"
          title="Hide inspector"
          @click="emit('close')"
        >
          <template #icon>
            <NIcon aria-hidden="true"><ChevronForwardOutline /></NIcon>
          </template>
        </NButton>
      </div>
      <p class="panel-description">
        {{
          selectedNode
            ? `${selectedLabel} — edit the selected node without leaving the canvas.`
            : 'Select a node on the canvas to edit it.'
        }}
      </p>
    </header>

    <NScrollbar class="panel-scroll">
      <div class="panel-body">
        <template v-if="selectedNode">
          <NDescriptions
            class="node-meta"
            label-placement="left"
            bordered
            size="small"
            :column="1"
          >
            <NDescriptionsItem label="Type">
              <span class="mono">{{ selectedNode.type }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="ID">
              <span class="mono node-id" :title="selectedNode.id">{{ selectedNode.id }}</span>
            </NDescriptionsItem>
            <NDescriptionsItem v-if="componentNode" label="Props">
              {{ propsSourceLabel }}
            </NDescriptionsItem>
          </NDescriptions>

          <NForm label-placement="top" :show-feedback="false">
            <NFormItem label="Scale">
              <div class="scale-row">
                <NSlider
                  class="scale-slider"
                  :value="selectedScale"
                  :min="0.25"
                  :max="3"
                  :step="0.05"
                  @update:value="handleScaleUpdate"
                />
                <NInputNumber
                  class="scale-input"
                  size="small"
                  :value="selectedScale"
                  :min="0.25"
                  :max="3"
                  :step="0.05"
                  :show-button="false"
                  @update:value="handleScaleUpdate"
                />
              </div>
            </NFormItem>
          </NForm>
        </template>

        <NForm v-if="textNode" label-placement="top" :show-feedback="false">
          <NFormItem label="Content">
            <NInput
              type="textarea"
              :value="textNode.value"
              :autosize="{ minRows: 4 }"
              @update:value="handleTextUpdate"
            />
          </NFormItem>
        </NForm>

        <template v-else-if="componentNode">
          <div v-if="isLoadingProps" class="loading-row">
            <NSpin size="small" />
            <span>Loading props…</span>
          </div>

          <NAlert v-else-if="loadError" type="error" :show-icon="false">
            {{ loadError }}
          </NAlert>

          <NForm
            v-else-if="activePropsSchema.length"
            label-placement="top"
            :show-feedback="false"
          >
            <NFormItem
              v-for="field in activePropsSchema"
              :key="field.name"
              :validation-status="jsonErrors[field.name] ? 'error' : undefined"
              :feedback="jsonErrors[field.name]"
              :show-feedback="Boolean(jsonErrors[field.name])"
            >
              <template #label>
                <span class="field-label">
                  <span>{{ field.label }}</span>
                  <span class="mono field-name">{{ field.name }}</span>
                </span>
              </template>

              <NInput
                v-if="field.type === 'text'"
                :value="String(getPropValue(field))"
                @update:value="handleStringUpdate(field, $event)"
              />

              <NInputNumber
                v-else-if="field.type === 'number'"
                class="full-width"
                :value="Number(getPropValue(field))"
                @update:value="handleNumberUpdate(field, $event)"
              />

              <NSelect
                v-else-if="field.type === 'select'"
                :value="String(getPropValue(field))"
                :options="selectOptions(field)"
                @update:value="handleStringUpdate(field, $event)"
              />

              <span v-else-if="field.type === 'boolean'" class="switch-row">
                <NSwitch
                  :value="Boolean(getPropValue(field))"
                  @update:value="handleBooleanUpdate(field, $event)"
                />
                <span class="mono">{{ Boolean(getPropValue(field)) ? 'true' : 'false' }}</span>
              </span>

              <CustomPropertyEditor
                v-else-if="field.type === 'custom' && hasCustomEditor(field)"
                :field="field"
                :model-value="getPropValue(field)"
                @update:model-value="handleCustomEditorUpdate(field, $event)"
                @invalid="handleCustomEditorInvalid(field)"
              />

              <NInput
                v-else
                class="json-input"
                type="textarea"
                :value="formatJsonValue(field)"
                :autosize="{ minRows: 4 }"
                @update:value="handleJsonUpdate(field, $event)"
                @blur="commitJsonInput(field)"
              />
            </NFormItem>
          </NForm>

          <NEmpty v-else description="No editable props discovered." />
        </template>

        <NEmpty
          v-else-if="!selectedNode"
          class="panel-empty"
          description="Select a component on the canvas to inspect its properties."
        />
      </div>
    </NScrollbar>
  </aside>
</template>

<style scoped>
.panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--naiven-card);
}

.panel-header {
  padding: 20px 20px 8px;
}

.panel-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  color: var(--naiven-text-1);
}

.panel-description {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--naiven-text-3);
}

.panel-scroll {
  flex: 1;
  min-height: 0;
}

.panel-body {
  padding: 12px 20px 24px;
}

.node-meta {
  margin-bottom: 20px;
}

.mono {
  font-family: var(--naiven-font-mono);
  font-size: 12px;
}

.node-id {
  display: block;
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scale-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
}

.scale-slider {
  flex: 1;
  min-width: 0;
}

.scale-input {
  width: 76px;
  flex-shrink: 0;
}

.field-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

.field-name {
  color: var(--naiven-text-3);
}

.full-width {
  width: 100%;
}

.switch-row {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--naiven-text-2);
}

.json-input :deep(textarea) {
  font-family: var(--naiven-font-mono);
  font-size: 12px;
  line-height: 1.6;
}

.loading-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--naiven-text-3);
}

.panel-empty {
  padding: 48px 0;
}
</style>
