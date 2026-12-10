import type { EntryRow } from './types'

// 导入图谱的生产样例：3600 条导入边，其中 1800 条按源模块可检索到。
// 前 500 条来自 feature-1，501-1400 来自 feature-2（900 条），1401-1800 来自 feature-3。
// 因此按「feature」检索命中 1800 条，收窄到「feature-2」后命中 900 条，
// 原先位于第 1001 条的边在收窄结果里正好是第 501 条。
const IMPORT_TYPES = ['静态导入', '动态导入', '条件导入', '懒加载'] as const
const STATUSES = ['已确认', '待确认', '草稿', '已撤回'] as const
const OWNERS = ['张三', '李四', '王五', '赵六'] as const
const VERSIONS = ['2.1.0', '2.2.0', '2.3.0', '2.4.0-beta1', '2.5.0-alpha'] as const
const OTHER_SOURCES = [
  '/src/views/Dashboard.vue',
  '/src/components/DataTable.vue',
  '/src/stores/cart.ts',
  '/src/utils/request.ts',
] as const

function pad4(value: number): string {
  return String(value).padStart(4, '0')
}

function sourceFor(id: number): string {
  if (id <= 500) return '/src/feature-1.ts'
  if (id <= 1400) return '/src/feature-2.ts'
  if (id <= 1800) return '/src/feature-3.ts'
  return OTHER_SOURCES[(id - 1801) % OTHER_SOURCES.length]
}

export function generateImportRows(): EntryRow[] {
  const rows: EntryRow[] = []
  for (let id = 1; id <= 3600; id += 1) {
    // 1001 / 1002 两条固定边：工程师在查勘清单里选中的是动态导入的那一条。
    const isSurveyEdge = id === 1001
    const isSiblingEdge = id === 1002
    const target = isSurveyEdge || isSiblingEdge
      ? '/src/base.ts'
      : `/src/gen/target-${id}.ts`
    rows.push({
      id,
      status: isSurveyEdge || isSiblingEdge ? '已确认' : STATUSES[id % STATUSES.length],
      pending: false,
      abnormal: false,
      源模块: sourceFor(id),
      目标模块: target,
      导入方式: isSurveyEdge
        ? '动态导入'
        : isSiblingEdge
          ? '静态导入'
          : IMPORT_TYPES[id % IMPORT_TYPES.length],
      登记编号: `IMPO-${pad4(id)}`,
      负责人: OWNERS[id % OWNERS.length],
      生效版本: isSurveyEdge ? '2.3.0' : isSiblingEdge ? '2.2.0' : VERSIONS[id % VERSIONS.length],
      附注: isSurveyEdge
        ? '动态加载基础模块，等待拆分策略确认'
        : isSiblingEdge
          ? '基础模块静态依赖，与动态导入边同源同目标'
          : `样例导入边 ${id}`,
    })
  }
  return rows
}
