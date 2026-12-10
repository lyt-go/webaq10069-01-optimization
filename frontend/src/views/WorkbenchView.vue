<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export-csv" type="button" @click="exportRows">
          导出CSV清单
        </button>
        <button class="btn" data-testid="export-json" type="button" @click="exportJSON">
          导出JSON
        </button>
        <button class="btn" data-testid="batch-confirm" type="button" @click="batchConfirmAll" :disabled="batchPending === 0">
          批量确认({{ batchPending }})
        </button>
        <button class="btn ghost" data-testid="batch-rollback" type="button" @click="batchRollbackAll" :disabled="confirmedCount === 0">
          批量撤回({{ confirmedCount }})
        </button>
      </div>
    </header>

    <details class="cross-module-panel" v-if="crossModuleData.length">
      <summary>跨模块关联数据</summary>
      <ul class="cross-list">
        <li v-for="item in crossModuleData" :key="item.label">
          <strong>{{ item.label }}</strong>：{{ item.value }}
        </li>
      </ul>
    </details>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
      <label class="filter-item jump-item">
        <span>定位到编号</span>
        <input v-model="jumpId" data-testid="jump-input" placeholder="导入边编号" />
      </label>
      <button class="btn ghost" data-testid="jump-button" type="button" @click="jumpToId">定位</button>
    </form>

    <section v-if="isImports" class="work-panel survey-handoff-panel" data-testid="survey-handoff-panel">
      <div class="panel-head">
        <h3>查勘清单交付</h3>
        <button class="btn primary" data-testid="survey-handoff" type="button" :disabled="selectedIds.size === 0" @click="handoffSelected">
          交查勘清单（{{ selectedIds.size }}）
        </button>
      </div>
      <p class="panel-hint">
        勾选要交给拆分策略办理的导入边，清单会保存交付时的发布版本、源模块、目标模块与导入方式。
        后续其他标签撤回或改写原边，都不会替换这份查勘快照。
        <RouterLink to="/split" class="inline-link">去拆分策略办理</RouterLink>
      </p>
      <ul v-if="surveyList.length" class="survey-list" data-testid="survey-list">
        <li v-for="survey in surveyList" :key="survey.id" :data-testid="`survey-item-${survey.id}`">
          <span class="tag" :class="survey.status === '待办理' ? 'tag-wait' : 'tag-done'">{{ survey.status }}</span>
          查勘 #{{ survey.id }} · 导入边 #{{ survey.edgeId }} ·
          {{ survey.snapshot.源模块 }} → {{ survey.snapshot.目标模块 }} ·
          {{ survey.snapshot.导入方式 }} · 发布版本 {{ survey.snapshot.发布版本 }}
          <span class="muted-inline">（交付时原边状态「{{ survey.edgeStatusAtHandoff }}」；{{ surveyEdgeState(survey) }}）</span>
        </li>
      </ul>
      <p v-else class="panel-hint">还没有交付的查勘记录。</p>
    </section>

    <section v-if="isSplit" class="work-panel strategy-panel" data-testid="strategy-panel">
      <div class="panel-head">
        <h3>查勘清单办理</h3>
        <select v-model="strategyPick" data-testid="strategy-select" class="strategy-select">
          <option :value="null">选择要办理的拆分策略</option>
          <option v-for="row in strategyRows" :key="String(row.id)" :value="Number(row.id)">
            #{{ row.id }} {{ row['策略名称'] }}（{{ row.status }} · {{ row['生效版本'] }}）
          </option>
        </select>
      </div>
      <p class="panel-hint">
        选择一条待办理的查勘作为依据，再确认策略。办理结果只采用查勘快照，不会用同源同目标的新登记边顶替原边。
      </p>
      <ul v-if="pendingSurveys.length" class="survey-list">
        <li v-for="survey in pendingSurveys" :key="survey.id" :data-testid="`pending-survey-${survey.id}`">
          <label class="survey-pick">
            <input
              type="radio"
              name="survey-pick"
              :value="survey.id"
              :checked="selectedSurveyId === survey.id"
              :data-testid="`survey-select-${survey.id}`"
              @change="selectedSurveyId = survey.id"
            />
            查勘 #{{ survey.id }} · 导入边 #{{ survey.edgeId }}
          </label>
          <div class="survey-basis">
            发布版本 {{ survey.snapshot.发布版本 }} · 源模块 {{ survey.snapshot.源模块 }} ·
            目标模块 {{ survey.snapshot.目标模块 }} · 导入方式 {{ survey.snapshot.导入方式 }}
            <span class="muted-inline">{{ surveyEdgeState(survey) }}</span>
          </div>
        </li>
      </ul>
      <p v-else class="panel-hint">暂无可办理的查勘，策略确认后会标记为「待补查勘」。</p>
      <div class="panel-actions">
        <button class="btn primary" data-testid="confirm-with-survey" type="button" :disabled="!strategyPick || !selectedSurveyId || !pendingSurveys.some((survey) => survey.id === selectedSurveyId)" @click="confirmWithSurvey">
          采用所选查勘并确认策略
        </button>
        <button class="btn ghost" data-testid="confirm-without-survey" type="button" :disabled="!strategyPick" @click="confirmWithoutSurvey">
          确认策略（待补查勘）
        </button>
      </div>
    </section>

    <section v-if="isSplit" class="work-panel outcome-panel" data-testid="outcome-panel">
      <div class="panel-head">
        <h3>策略办理结果</h3>
        <span class="muted-inline">已采用的依据会连同发布版本一起留档，重开页面仍可核对。</span>
      </div>
      <ul v-if="outcomes.length" class="outcome-list">
        <li
          v-for="outcome in outcomes"
          :key="outcome.strategyId"
          :data-testid="`outcome-${outcome.strategyId}`"
          :class="['outcome-item', { 'outcome-focus': focusStrategyId === outcome.strategyId }]"
        >
          <div class="outcome-head">
            <strong>策略 #{{ outcome.strategyId }} {{ outcome.strategyName }}</strong>
            <span class="tag" :class="outcome.basisState === '已采用' ? 'tag-done' : 'tag-wait'">{{ outcome.basisState }}</span>
            <span class="muted-inline">策略发布版本 {{ outcome.strategyVersion }} · 确认于 {{ formatTime(outcome.confirmedAt) }}</span>
          </div>
          <dl v-if="outcome.basis" class="outcome-detail" data-testid="outcome-detail">
            <div><dt>采用依据</dt><dd>查勘 #{{ outcome.surveyId }}（导入边 #{{ outcome.edgeId }}）</dd></div>
            <div><dt>发布版本</dt><dd>{{ outcome.basis.发布版本 }}</dd></div>
            <div><dt>源模块</dt><dd>{{ outcome.basis.源模块 }}</dd></div>
            <div><dt>目标模块</dt><dd>{{ outcome.basis.目标模块 }}</dd></div>
            <div><dt>导入方式</dt><dd>{{ outcome.basis.导入方式 }}</dd></div>
            <div><dt>确认时原边</dt><dd>{{ outcome.edgeStateAtConfirm }}</dd></div>
          </dl>
          <p v-else class="panel-hint">还待补查勘：确认策略时没有可采用的查勘快照。</p>
        </li>
      </ul>
      <p v-else class="panel-hint">还没有策略办理结果。</p>
    </section>

    <div class="table-scroll" ref="scrollRef" data-testid="table-scroll" tabindex="0" aria-label="导入图谱命中结果" @scroll="onScroll">
      <table class="data-table virtual-table" aria-rowcount="{{ total }}">
        <thead ref="theadRef">
          <tr>
            <th v-if="isImports" class="select-cell">
              <input type="checkbox" :checked="windowAllSelected" :indeterminate="windowSomeSelected && !windowAllSelected" data-testid="select-window" @change="toggleWindowSelection" />
            </th>
            <th v-for="column in meta.fields" :key="column">{{ column }}</th>
            <th>当前状态</th>
            <th>可执行动作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="topSpacer > 0" class="spacer-row" :style="{ height: `${topSpacer}px` }">
            <td :colspan="colCount"></td>
          </tr>
          <tr v-for="row in visibleRows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
            <td v-if="isImports" class="select-cell">
              <input
                type="checkbox"
                :checked="selectedIds.has(Number(row.id))"
                :data-testid="`select-row-${row.id}`"
                @change="toggleSelection(Number(row.id))"
              />
            </td>
            <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
            <td>{{ row.status }}</td>
            <td class="row-actions">
              <button
                v-for="action in meta.actions"
                :key="action"
                class="link"
                type="button"
                :data-testid="`action-${row.id}-${action}`"
                @click="runAction(action, row)"
              >
                {{ action }}
              </button>
              <button
                v-if="isSplit"
                class="link outcome-link"
                type="button"
                :data-testid="`outcome-link-${row.id}`"
                @click="focusOutcome(Number(row.id))"
              >
                办理结果
              </button>
            </td>
          </tr>
          <tr v-if="bottomSpacer > 0" class="spacer-row" :style="{ height: `${bottomSpacer}px` }">
            <td :colspan="colCount"></td>
          </tr>
          <tr v-if="total === 0">
            <td :colspan="colCount" class="empty-state">
              暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <footer class="page-foot">
      <span>
        共 {{ total }} 条{{ meta.name }}记录
        <span v-if="total" data-testid="window-info" class="muted-inline">
          · 当前显示第 {{ windowStart + 1 }}–{{ windowEnd }} 条
        </span>
      </span>
      <span v-if="anchorInfo" data-testid="anchor-info" class="muted-inline">阅读锚点：{{ anchorInfo }}</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'

import {
  createEntry,
  downloadEntries,
  downloadAllJSON,
  listEntries,
  moduleMeta,
  runAction as applyAction,
  batchConfirm,
  batchRollback,
} from '@/api/local-service'
import { domainFor } from '@/domain'
import { listRows, storageKey } from '@/data/local-store'
import {
  adoptSurveyForStrategy,
  listOutcomes,
  listSurveys,
  onSurveyChange,
  outcomeForStrategy,
  recordOutcomeWithoutSurvey,
  surveyEdgeState as surveyEdgeStateOf,
  handoffToSurvey,
  type StrategyOutcome,
  type SurveyRecord,
} from '@/data/survey-store'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const isImports = meta.key === 'imports'
const isSplit = meta.key === 'split'
const isSurveyModule = isImports || isSplit
const colCount = meta.fields.length + 2 + (isImports ? 1 : 0)

const rows = shallowRef<EntryRow[]>([])
const total = ref(0)
const statusCounts = ref<Record<string, number>>({})
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: statusCounts.value[meta.statuses[1]] ?? 0 },
  {
    label: meta.metrics[2],
    value: statusCounts.value[meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1]] ?? 0,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({ status, count: statusCounts.value[status] ?? 0 })),
)
const confirmedCount = computed(() => statusCounts.value['已确认'] ?? 0)
const batchPending = computed(() => statusCounts.value['待确认'] ?? 0)
const strategyRows = computed(() => listRows('split'))

// ===== 虚拟窗口：只渲染浏览器里真正能看到的行 =====
const ROW_HEIGHT = 40
const BUFFER_ROWS = 6
const scrollRef = ref<HTMLElement | null>(null)
const theadRef = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(520)
const headerHeight = ref(40)
const anchorId = ref<number | null>(null)
// 定位查询指定的边：切到别的检索范围后，用户主动定位的那条边应优先恢复。
const searchId = ref<number | null>(null)
const anchorDelta = ref(0)
const anchorLabel = ref('')
const anchorOriginIndex = ref(0)

function measureViewport() {
  const el = scrollRef.value
  if (el) viewportHeight.value = el.clientHeight
  const head = theadRef.value
  if (head) headerHeight.value = head.offsetHeight || 41
}

const contentTop = computed(() => Math.max(0, scrollTop.value - headerHeight.value))
const windowStart = computed(() => Math.max(0, Math.floor(contentTop.value / ROW_HEIGHT)))
const windowCount = computed(() => Math.ceil(viewportHeight.value / ROW_HEIGHT) + BUFFER_ROWS * 2)
const windowEnd = computed(() => Math.min(total.value, windowStart.value + windowCount.value))
const visibleStart = computed(() => Math.max(0, Math.min(windowStart.value, Math.max(0, total.value - windowCount.value))))
const visibleEnd = computed(() => Math.min(total.value, visibleStart.value + windowCount.value))
const visibleRows = computed(() => rows.value.slice(visibleStart.value, visibleEnd.value))
const topSpacer = computed(() => visibleStart.value * ROW_HEIGHT)
const bottomSpacer = computed(() => Math.max(0, (total.value - visibleEnd.value) * ROW_HEIGHT))
const anchorInfo = computed(() => anchorLabel.value)

let suppressAnchorCapture = false
function onScroll() {
  const el = scrollRef.value
  if (!el) return
  scrollTop.value = el.scrollTop
  // 滚动时同步锚点，切换检索范围后按最新阅读位置保住这一条边。
  if (!suppressAnchorCapture) captureAnchor()
}

function captureAnchor() {
  const list = rows.value
  if (!list.length) return
  const index = Math.max(0, Math.min(list.length - 1, Math.floor(contentTop.value / ROW_HEIGHT)))
  const row = list[index]
  anchorId.value = Number(row.id)
  anchorDelta.value = Math.max(0, scrollTop.value - headerHeight.value) - index * ROW_HEIGHT
  anchorOriginIndex.value = index
  anchorLabel.value = `导入边 #${row.id}（原第 ${index + 1} 条）`
}

function restoreAnchor() {
  const list = rows.value
  let target = 0
  if (searchId.value !== null && !list.some((row) => Number(row.id) === searchId.value)) {
    searchId.value = null
  }
  if (anchorId.value !== null && list.length) {
    const index = searchId.value !== null ? list.findIndex((row) => Number(row.id) === searchId.value) : list.findIndex((row) => Number(row.id) === anchorId.value)
    if (index >= 0) {
      if (searchId.value !== null) anchorId.value = searchId.value
      searchId.value = null
      target = headerHeight.value + index * ROW_HEIGHT + anchorDelta.value
      anchorLabel.value = `导入边 #${anchorId.value}（现第 ${index + 1} 条，原第 ${anchorOriginIndex.value + 1} 条）`
    } else {
      // 原先定位的边不在新命中结果里：保留它的编号，回到更宽的范围还能重新定位。
      anchorLabel.value = `导入边 #${anchorId.value} 不在当前命中结果里，改从第 1 条显示`
      anchorDelta.value = 0
    }
  }
  if (anchorId.value !== null && list.length && !list.some((row) => Number(row.id) === anchorId.value)) {
    target = 0
    anchorDelta.value = 0
  }
  const el = scrollRef.value
  const max = el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0
  target = Math.max(0, Math.min(target, max))
  scrollTop.value = target
  suppressAnchorCapture = true
  void nextTick(() => {
    const box = scrollRef.value
    if (!box) return
    box.scrollTop = target
    scrollTop.value = box.scrollTop
    requestAnimationFrame(() => requestAnimationFrame(() => { suppressAnchorCapture = false }))
  })
}

function jumpToId() {
  const id = Number(jumpId.value.trim())
  if (!id) return
  const index = rows.value.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    errorMessage.value = `当前命中结果里没有编号为 ${id} 的${meta.entity}`
    return
  }
  errorMessage.value = ''
  const el = scrollRef.value
  if (el) el.scrollTop = headerHeight.value + index * ROW_HEIGHT
  scrollTop.value = headerHeight.value + index * ROW_HEIGHT
  anchorId.value = id
  searchId.value = id
  anchorDelta.value = 0
  anchorOriginIndex.value = index
  anchorLabel.value = `导入边 #${id}（第 ${index + 1} 条）`
}

// ===== 查勘清单 =====
const selectedIds = ref(new Set<number>())
const jumpId = ref('')
const surveyList = ref<SurveyRecord[]>([])
const pendingSurveys = computed(() => surveyList.value.filter((survey) => survey.status === '待办理'))
const selectedSurveyId = ref<number | null>(null)
const strategyPick = ref<number | null>(null)
const outcomes = ref<StrategyOutcome[]>([])
const focusStrategyId = ref<number | null>(null)
const dataVersion = ref(0)

const windowAllSelected = computed(() =>
  visibleRows.value.length > 0 &&
  visibleRows.value.every((row) => selectedIds.value.has(Number(row.id))),
)
const windowSomeSelected = computed(() =>
  visibleRows.value.some((row) => selectedIds.value.has(Number(row.id))),
)

function toggleSelection(id: number) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function toggleWindowSelection(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  const next = new Set(selectedIds.value)
  for (const row of visibleRows.value) {
    const id = Number(row.id)
    if (checked) next.add(id)
    else next.delete(id)
  }
  selectedIds.value = next
}

function refreshSurveys() {
  surveyList.value = listSurveys()
  outcomes.value = listOutcomes()
  if (selectedSurveyId.value !== null && !pendingSurveys.value.some((survey) => survey.id === selectedSurveyId.value)) {
    selectedSurveyId.value = null
  }
}

function surveyEdgeState(survey: SurveyRecord): string {
  void dataVersion.value
  return surveyEdgeStateOf(survey, listRows('imports'))
}

function handoffSelected() {
  if (!selectedIds.value.size) return
  const edges = listRows('imports').filter((row) => selectedIds.value.has(Number(row.id)))
  const result = handoffToSurvey(edges)
  refreshSurveys()
  errorMessage.value =
    result.existing > 0
      ? `已交查勘清单：新增${result.created}条，${result.existing}条已在清单中`
      : `已交查勘清单：${result.created}条导入边`
  selectedIds.value = new Set()
}

function confirmStrategy(row: EntryRow) {
  errorMessage.value = ''
  const target = applyAction('split', Number(row.id), '确认策略')
  if (!target.ok) {
    errorMessage.value = target.message
    return
  }
  // 只采用经办人明确勾选的那条查勘，绝不自动挑一条顶替。
  const survey = pendingSurveys.value.find((item) => item.id === selectedSurveyId.value)
  if (survey) {
    try {
      adoptSurveyForStrategy(survey.id, row)
      errorMessage.value = `策略已确认，采用查勘 #${survey.id} 的边快照`
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '查勘采用失败'
    }
  } else {
    recordOutcomeWithoutSurvey(row)
    errorMessage.value = `策略已确认，办理结果标记为待补查勘`
  }
  refreshSurveys()
  focusStrategyId.value = Number(row.id)
  reload()
}

function confirmWithSurvey() {
  const row = strategyRows.value.find((item) => Number(item.id) === strategyPick.value)
  if (!row) {
    errorMessage.value = '请先选择要办理的拆分策略'
    return
  }
  confirmStrategy(row)
}

function confirmWithoutSurvey() {
  const row = strategyRows.value.find((item) => Number(item.id) === strategyPick.value)
  if (!row) {
    errorMessage.value = '请先选择要办理的拆分策略'
    return
  }
  selectedSurveyId.value = null
  confirmStrategy(row)
}

function focusOutcome(strategyId: number) {
  focusStrategyId.value = strategyId
  const outcome = outcomeForStrategy(strategyId)
  errorMessage.value = outcome
    ? `策略 #${strategyId} 的办理结果：${outcome.basisState}`
    : `策略 #${strategyId} 还没有办理结果`
}

function formatTime(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

// 跨模块关联数据展示
const crossModuleData = computed(() => {
  dataVersion.value
  const items: { label: string; value: string }[] = []
  try {
    if (meta.key === 'module') {
      const importRows = listRows('imports')
      const refCount = importRows.filter(r =>
        String(r['源模块'] ?? '') === rows.value[0]?.['模块路径'] ||
        String(r['目标模块'] ?? '') === rows.value[0]?.['模块路径']
      ).length
      items.push({ label: '导入关系数', value: String(importRows.length) })
      items.push({ label: '首模块引用关联数', value: String(refCount) })
    }
    if (meta.key === 'size') {
      const domain = domainFor('size') as { totalVolumeSaved: (rows: EntryRow[]) => number }
      const saved = domain.totalVolumeSaved(rows.value)
      items.push({ label: '总体积节省', value: `${saved}KB` })
    }
    if (meta.key === 'cycled') {
      const moduleRows = listRows('module')
      items.push({ label: '已登记模块数', value: String(moduleRows.length) })
    }
    if (meta.key === 'runtime') {
      const deadRows = listRows('dead')
      items.push({ label: '已标记死码数', value: String(deadRows.length) })
    }
    if (meta.key === 'imports') {
      const moduleRows = listRows('module')
      items.push({ label: '模块登记数', value: String(moduleRows.length) })
    }
    if (meta.key === 'compare2') {
      const sizeRows = listRows('size')
      items.push({ label: '体积统计数', value: String(sizeRows.length) })
    }
    if (meta.key === 'brotli') {
      const sizeRows = listRows('size')
      items.push({ label: '体积统计数', value: String(sizeRows.length) })
    }
  } catch { /* ignore cross-module lookup errors */ }
  return items
})

function resetFilters() {
  filters.value = {}
  void reload()
}

function exportRows() {
  errorMessage.value = ''
  try {
    downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function exportJSON() {
  errorMessage.value = ''
  try {
    downloadAllJSON()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'JSON导出失败'
  }
}

function batchConfirmAll() {
  errorMessage.value = ''
  try {
    const result = batchConfirm(meta.key)
    if (!result.errors.length) {
      errorMessage.value = `批量确认完成：处理${result.processed}条`
    } else {
      errorMessage.value = `批量确认：成功${result.processed}条，失败${result.failed}条 - ${result.errors[0]}`
    }
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批量确认失败'
  }
}

function batchRollbackAll() {
  errorMessage.value = ''
  try {
    const result = batchRollback(meta.key)
    if (!result.errors.length) {
      errorMessage.value = `批量撤回完成：处理${result.processed}条`
    } else {
      errorMessage.value = `批量撤回：成功${result.processed}条，失败${result.failed}条`
    }
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批量撤回失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

function runAction(action: string, row: EntryRow) {
  if (isSplit && action === '确认策略') {
    confirmStrategy(row)
    return
  }
  errorMessage.value = ''
  try {
    const result = applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

// 查询是同步的：过滤 + 只换当前窗口的行，提交当帧就能渲染出第二帧要看的表。
function reload() {
  captureAnchor()
  try {
    const payload = listEntries(meta.key, filters.value)
    const items = payload.items
    const counts: Record<string, number> = {}
    for (const row of items) {
      const status = String(row.status)
      counts[status] = (counts[status] ?? 0) + 1
    }
    rows.value = items
    total.value = items.length
    statusCounts.value = counts
    dataVersion.value += 1
    // 勾选项只保留仍然命中的边
    if (isImports) {
      const next = new Set<number>()
      for (const id of selectedIds.value) {
        if (items.some((row) => Number(row.id) === id)) next.add(id)
      }
      selectedIds.value = next
    }
    restoreAnchor()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

function handleStorage(event: StorageEvent) {
  if (event.key === null || event.key === storageKey()) {
    reload()
    refreshSurveys()
  }
}

let unsubscribeSurveys: (() => void) | null = null

function initSurveyState() {
  refreshSurveys()
  if (isSurveyModule) {
    unsubscribeSurveys = onSurveyChange(refreshSurveys)
  }
  if (isSplit && strategyPick.value === null) {
    const pendingSplit = listRows('split').find((row) => row.status === '待确认')
    strategyPick.value = pendingSplit ? Number(pendingSplit.id) : (listRows('split')[0] ? Number(listRows('split')[0].id) : null)
  }
}

onMounted(() => {
  measureViewport()
  initSurveyState()
  reload()
  window.addEventListener('resize', measureViewport)
  window.addEventListener('storage', handleStorage)
  void nextTick(measureViewport)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measureViewport)
  window.removeEventListener('storage', handleStorage)
  unsubscribeSurveys?.()
  unsubscribeSurveys = null
})
</script>
