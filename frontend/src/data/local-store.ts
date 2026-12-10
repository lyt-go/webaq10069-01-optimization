import { generateImportRows } from './imports-seed'
import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'chunk-station:entries'

// 导入图谱的样例基线是 3600 条导入边；旧存档里只有 5 条，读入时补成生产样例。
const IMPORTS_BASELINE = 3600

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function readStorage(): Record<string, EntryRow[]> {
  const fallback = { ...clone(SEED_ROWS), imports: generateImportRows() }
  if (!isBrowser()) {
    return fallback
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    const merged = { ...fallback, ...parsed } as Record<string, EntryRow[]>
    if (Array.isArray(merged.imports) && merged.imports.length < IMPORTS_BASELINE) {
      merged.imports = generateImportRows()
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
    }
    return merged
  } catch {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (isBrowser()) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = key === 'imports' ? generateImportRows() : clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}
