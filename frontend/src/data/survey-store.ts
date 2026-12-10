import { listRows } from './local-store'
import type { EntryRow } from './types'

// 查勘清单：把导入图谱里选中的导入边交给拆分策略办理。
// 清单只保存「交付那一刻」的边快照，后续别的标签撤回/改写导入边都不会改变它，
// 拆分策略的办理结果也只认这份快照，不会拿同源同目标的新边顶替。
export type SurveySnapshot = {
  发布版本: string
  源模块: string
  目标模块: string
  导入方式: string
}

export type SurveyRecord = {
  id: number
  edgeId: number
  snapshot: SurveySnapshot
  /** 交付时原边的状态，便于回看查勘是否建立在一条当时有效的边上 */
  edgeStatusAtHandoff: string
  status: '待办理' | '已采用' | '已过期'
  strategyId?: number
  createdAt: string
  adoptedAt?: string
}

export type StrategyOutcome = {
  strategyId: number
  strategyName: string
  /** 确认策略时策略自身的发布版本 */
  strategyVersion: string
  surveyId: number | null
  /** 确认策略时实际采用的依据；为 null 表示还待补的查勘 */
  basis: SurveySnapshot | null
  basisState: '已采用' | '待补查勘'
  edgeId: number | null
  /** 确认时原边的即时状态（已撤回/已改写等），仅作留痕；依据仍然用交付快照 */
  edgeStateAtConfirm: string
  confirmedAt: string
}

const SURVEY_KEY = 'chunk-station:surveys'
const OUTCOME_KEY = 'chunk-station:strategy-outcomes'

type Listener = () => void
const listeners = new Set<Listener>()
let listening = false

function notify(): void {
  for (const listener of listeners) listener()
}

function ensureStorageListener(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key === SURVEY_KEY || event.key === OUTCOME_KEY) {
      surveysCache = null
      outcomesCache = null
      notify()
    }
  })
}

export function onSurveyChange(listener: Listener): () => void {
  ensureStorageListener()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback
  const raw = window.localStorage.getItem(key)
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw) as T
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function write<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(key, JSON.stringify(value))
}

let surveysCache: SurveyRecord[] | null = null
let outcomesCache: StrategyOutcome[] | null = null

export function listSurveys(): SurveyRecord[] {
  if (surveysCache === null) surveysCache = read<SurveyRecord[]>(SURVEY_KEY, [])
  return surveysCache
}

export function listOutcomes(): StrategyOutcome[] {
  if (outcomesCache === null) outcomesCache = read<StrategyOutcome[]>(OUTCOME_KEY, [])
  return outcomesCache
}

function snapshotOf(row: EntryRow): SurveySnapshot {
  return {
    发布版本: String(row['生效版本'] ?? ''),
    源模块: String(row['源模块'] ?? ''),
    目标模块: String(row['目标模块'] ?? ''),
    导入方式: String(row['导入方式'] ?? ''),
  }
}

/** 把选中的导入边交付到查勘清单；同一原边已在清单里则不重复登记。 */
export function handoffToSurvey(rows: EntryRow[]): { created: number; existing: number } {
  const surveys = [...listSurveys()]
  let created = 0
  let existing = 0
  for (const row of rows) {
    const edgeId = Number(row.id)
    if (surveys.some((survey) => survey.edgeId === edgeId && survey.status === '待办理')) {
      existing += 1
      continue
    }
    const nextId = Math.max(0, ...surveys.map((survey) => survey.id)) + 1
    surveys.push({
      id: nextId,
      edgeId,
      snapshot: snapshotOf(row),
      edgeStatusAtHandoff: String(row.status ?? ''),
      status: '待办理',
      createdAt: new Date().toISOString(),
    })
    created += 1
  }
  surveysCache = surveys
  write(SURVEY_KEY, surveys)
  notify()
  return { created, existing }
}

/** 经办人确认策略：把所选查勘的边快照作为实际采用的依据登记下来。 */
export function adoptSurveyForStrategy(
  surveyId: number,
  strategy: EntryRow,
): StrategyOutcome {
  const surveys = [...listSurveys()]
  const survey = surveys.find((item) => item.id === surveyId && item.status === '待办理')
  if (!survey) {
    throw new Error('所选查勘不在待办理清单里')
  }
  // 交付后原边被改写：这条查勘已对不上经办人核对过的原边，不能再被采用。
  const live = listRows('imports')
  const edge = live.find((row) => Number(row.id) === survey.edgeId)
  const stillSame = edge
    && String(edge['源模块'] ?? '') === survey.snapshot.源模块
    && String(edge['目标模块'] ?? '') === survey.snapshot.目标模块
    && String(edge['导入方式'] ?? '') === survey.snapshot.导入方式
    && String(edge['生效版本'] ?? '') === survey.snapshot.发布版本
  // 原边被撤回不会让查勘失效：清单保存的是交接时的边快照，经办人核对的就是它。
  // 真正的风险是原边被改写成另一条边——那时快照对不上，必须作废。
  if (!stillSame) {
    survey.status = '已过期'
    surveysCache = surveys
    write(SURVEY_KEY, surveys)
    notify()
    throw new Error('原边在交付后已被改写，查勘已过期，需重新查勘')
  }
  const outcome: StrategyOutcome = {
    strategyId: Number(strategy.id),
    strategyName: String(strategy['策略名称'] ?? ''),
    strategyVersion: String(strategy['生效版本'] ?? ''),
    surveyId: survey.id,
    basis: { ...survey.snapshot },
    basisState: '已采用',
    edgeId: survey.edgeId,
    edgeStateAtConfirm: `原边当前状态「${String(edge.status ?? '')}」`,
    confirmedAt: new Date().toISOString(),
  }
  // 快照原样登记，晚到的同源同目标新边不会被当成经办人核对过的原边。
  survey.status = '已采用'
  survey.strategyId = outcome.strategyId
  survey.adoptedAt = outcome.confirmedAt
  surveysCache = surveys
  write(SURVEY_KEY, surveys)

  const outcomes = [...listOutcomes().filter((item) => item.strategyId !== outcome.strategyId), outcome]
  outcomesCache = outcomes
  write(OUTCOME_KEY, outcomes)
  notify()
  return outcome
}

/** 没有可采用的查勘时，策略仍可确认，但办理结果要标出「待补查勘」。 */
export function recordOutcomeWithoutSurvey(strategy: EntryRow): StrategyOutcome {
  const outcome: StrategyOutcome = {
    strategyId: Number(strategy.id),
    strategyName: String(strategy['策略名称'] ?? ''),
    strategyVersion: String(strategy['生效版本'] ?? ''),
    surveyId: null,
    basis: null,
    basisState: '待补查勘',
    edgeId: null,
    edgeStateAtConfirm: '无可采用的原边',
    confirmedAt: new Date().toISOString(),
  }
  const outcomes = [...listOutcomes().filter((item) => item.strategyId !== outcome.strategyId), outcome]
  outcomesCache = outcomes
  write(OUTCOME_KEY, outcomes)
  notify()
  return outcome
}

export function outcomeForStrategy(strategyId: number): StrategyOutcome | undefined {
  return listOutcomes().find((item) => item.strategyId === strategyId)
}

/** 原边事后被撤回/改写的状态，只用于提示，不覆盖快照。 */
export function surveyEdgeState(survey: SurveyRecord, importsRows: EntryRow[]): string {
  const edge = importsRows.find((row) => Number(row.id) === survey.edgeId)
  if (!edge) return '原边已不存在'
  const same =
    String(edge['源模块'] ?? '') === survey.snapshot.源模块 &&
    String(edge['目标模块'] ?? '') === survey.snapshot.目标模块 &&
    String(edge['导入方式'] ?? '') === survey.snapshot.导入方式
  if (!same) return '原边已改写'
  return `原边当前状态「${String(edge.status ?? '')}」`
}
