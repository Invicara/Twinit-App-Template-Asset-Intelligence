/**
 * Builds Nivo / WidgetChartRenderer `_chartData` for ticket **status** grouped bars (To Do / In Progress / Completed / Cancelled).
 *
 * **To Do / In Progress / Cancelled:** daily snapshot — each ticket counts on every local calendar day it
 * existed with that status (active: `created` → today; archived: `created` → `deleted`).
 *
 * **Completed:** **not** a lifespan aggregate — each ticket counts **once**, on the local day of its
 * `completed` ISO timestamp (when it was set to Completed). Historic archived rows use the same field.
 * For **Last 30 days** / **Last 3 months**, Completed still uses **only the same rolling 7 calendar days**
 * as **Last 7 days** (older completion days in the wider x-axis show 0 Completed); open statuses use the full range.
 *
 * **Persistence / orchestrator:** For large projects, pre-aggregate daily rows in a Named User Collection
 * (`ticket_daily_stats`) updated by a nightly orchestrator; this module can later read that collection
 * instead of scanning all tickets client-side. See `rollupTicketDayFromTickets` export shape.
 */

/** @typedef {'week' | 'month' | 'quarter'} TicketChartRangeId */

/** Display order matches ticket form statuses (CreateTicketDialog). */
export const TICKET_STATUS_ORDER = /** @type {const} */ ([
  'To Do',
  'In Progress',
  'Completed',
  'Cancelled',
])

export const TICKET_STATUS_BAR_COLORS = {
  'To Do': '#5C6BC0',
  'In Progress': '#0288D1',
  Completed: '#388E3C',
  Cancelled: '#C62828',
}

/** Legend text per series (data keys stay `TICKET_STATUS_ORDER`; Completed shows daily semantics). */
export const TICKET_STATUS_CHART_LEGEND_LABEL = /** @type {const} */ ({
  'To Do': 'To Do',
  'In Progress': 'In Progress',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
})

/** @deprecated Use `TICKET_STATUS_BAR_COLORS` — kept for any legacy imports. */
export const TICKET_BAR_COLORS = {
  Major: TICKET_STATUS_BAR_COLORS.Cancelled,
  Medium: TICKET_STATUS_BAR_COLORS['In Progress'],
  Low: TICKET_STATUS_BAR_COLORS.Completed,
}

/** UI labels + window length + x-axis subsampling step (days between shown ticks). */
export const TICKET_CHART_RANGES = /** @type {const} */ ({
  week: {
    id: 'week',
    menuLabel: 'Last 7 days',
    dayCount: 7,
    step: 1,
    subtitle: 'Open statuses by day; Completed = tickets completed that day',
  },
  month: {
    id: 'month',
    menuLabel: 'Last 30 days',
    dayCount: 30,
    step: 3,
    subtitle: 'Open statuses by day; Completed = tickets completed that day',
  },
  quarter: {
    id: 'quarter',
    menuLabel: 'Last 3 months',
    dayCount: 90,
    step: 5,
    subtitle: 'Open statuses by day; Completed = tickets completed that day',
  },
})

/**
 * @param {Date} d
 * @returns {string} YYYY-MM-DD local
 */
export function localDayKey(d) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * @param {string} isoLike
 * @returns {string} YYYY-MM-DD local for that instant, or '' if invalid
 */
export function localDayKeyFromCreated(isoLike) {
  if (isoLike == null || !String(isoLike).trim()) return ''
  const d = new Date(isoLike)
  if (Number.isNaN(d.getTime())) return ''
  return localDayKey(d)
}

/**
 * Maps stored ticket status to an internal bucket key for chart aggregation.
 * @param {string | undefined} raw
 * @returns {'toDo' | 'inProgress' | 'completed' | 'cancelled'}
 */
export function normalizeTicketStatusBucket(raw) {
  const s = raw != null ? String(raw).trim() : ''
  if (s === 'To Do') return 'toDo'
  if (s === 'In Progress') return 'inProgress'
  if (s === 'Completed') return 'completed'
  if (s === 'Cancelled') return 'cancelled'
  return null
}

/**
 * @param {string | undefined} priority
 * @returns {'major' | 'medium' | 'low' | null}
 */
export function normalizeTicketPriority(priority) {
  const s = priority != null ? String(priority).trim().toLowerCase() : ''
  if (s === 'major' || s === 'high') return 'major'
  if (s === 'medium') return 'medium'
  if (s === 'low') return 'low'
  return null
}

const BUCKET_KEYS = /** @type {const} */ (['toDo', 'inProgress', 'completed', 'cancelled'])

function emptyDayBuckets() {
  return { toDo: 0, inProgress: 0, completed: 0, cancelled: 0 }
}

/**
 * Shape suitable for persisting one row per project day (orchestrator / NUC related item).
 * @param {string} dayKey YYYY-MM-DD local
 * @param {{ toDo: number, inProgress: number, completed: number, cancelled: number }} counts
 */
export function rollupTicketDayFromTickets(dayKey, counts) {
  return {
    day: dayKey,
    toDo: counts.toDo,
    inProgress: counts.inProgress,
    completed: counts.completed,
    cancelled: counts.cancelled,
  }
}

/**
 * @template T
 * @param {T[]} rows
 * @param {number} step
 * @returns {T[]}
 */
export function subsampleRowsEveryNth(rows, step) {
  if (!Array.isArray(rows) || rows.length === 0) return []
  const n = Number(step)
  if (!Number.isFinite(n) || n <= 1) return [...rows]
  const out = []
  for (let i = 0; i < rows.length; i += n) {
    out.push(rows[i])
  }
  const last = rows[rows.length - 1]
  const lastOut = out[out.length - 1]
  if (last && lastOut && last.dayKey !== lastOut.dayKey) {
    out.push(last)
  }
  return out
}

/**
 * @param {string} dayKey
 */
function formatAxisDayLabel(dayKey) {
  const [y, m, d] = dayKey.split('-').map((x) => Number(x))
  if (!y || !m || !d) return dayKey
  const dt = new Date(y, m - 1, d)
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/**
 * Oldest → newest local calendar days, ending today (`numDays` inclusive).
 * @param {number} numDays length of window (e.g. 7 → last 7 calendar days including today)
 */
export function getRollingDayKeys(numDays) {
  const end = new Date()
  const keys = []
  for (let i = numDays - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)
    keys.push(localDayKey(d))
  }
  return keys
}

/**
 * Inclusive local-day span [startKey, endKey]; `dayKeys` must be sorted oldest→newest YYYY-MM-DD strings.
 * @param {string[]} dayKeys
 * @param {Map<string, { toDo: number, inProgress: number, completed: number, cancelled: number }>} counts
 * @param {string} startKey
 * @param {string} endKey
 * @param {'toDo' | 'inProgress' | 'completed' | 'cancelled'} bucket
 */
function addStatusAcrossDaySpan(dayKeys, counts, startKey, endKey, bucket) {
  if (!bucket || startKey > endKey) return
  for (const dayKey of dayKeys) {
    if (dayKey < startKey || dayKey > endKey) continue
    const b = counts.get(dayKey)
    if (b) b[bucket] += 1
  }
}

/**
 * Adds one count to `bucket` on `dayKey` if that day is inside the chart window.
 * @param {Map<string, { toDo: number, inProgress: number, completed: number, cancelled: number }>} counts
 * @param {string} dayKey
 * @param {'toDo' | 'inProgress' | 'completed' | 'cancelled'} bucket
 */
function addBucketSingleDay(counts, dayKey, bucket) {
  if (!bucket || !dayKey || !counts.has(dayKey)) return
  const b = counts.get(dayKey)
  if (b) b[bucket] += 1
}

/**
 * @param {object[]} ticketRows rows from `getTickets()` / mapTicketItemToRow
 * @param {TicketChartRangeId} rangeId
 * @param {Array<{ status?: string, completed?: string, created?: string, deleted?: string }>} [archivedRows] from `getTicketRecordRows()`
 * @returns {object | null} `_chartData` for WidgetChartRenderer
 */
export function buildTicketStatusBarChartData(ticketRows, rangeId, archivedRows) {
  const cfg = TICKET_CHART_RANGES[rangeId] || TICKET_CHART_RANGES.quarter
  const dayKeys = getRollingDayKeys(cfg.dayCount)
  const todayKey = localDayKey(new Date())
  /** Month/quarter charts: Completed counts match Last 7 days only (no extra historical completions). */
  const restrictCompletedToRollingWeek = cfg.id === 'month' || cfg.id === 'quarter'
  const rollingWeekDayKeys = new Set(getRollingDayKeys(7))

  const counts = new Map()
  for (const k of dayKeys) {
    counts.set(k, emptyDayBuckets())
  }

  if (Array.isArray(ticketRows)) {
    for (const row of ticketRows) {
      const bucket = normalizeTicketStatusBucket(row?.status)
      if (!bucket) continue
      const cKey = localDayKeyFromCreated(row?.created)
      if (!cKey) continue

      if (bucket === 'completed') {
        const doneDay = localDayKeyFromCreated(row?.completed)
        if (
          doneDay &&
          (!restrictCompletedToRollingWeek || rollingWeekDayKeys.has(doneDay))
        ) {
          addBucketSingleDay(counts, doneDay, 'completed')
        }
        continue
      }

      const endActive = cKey > todayKey ? cKey : todayKey
      addStatusAcrossDaySpan(dayKeys, counts, cKey, endActive, bucket)
    }
  }

  if (Array.isArray(archivedRows)) {
    for (const row of archivedRows) {
      const bucket = normalizeTicketStatusBucket(row?.status)
      if (!bucket) continue
      const cKey = localDayKeyFromCreated(row?.created)
      const dKey = localDayKeyFromCreated(row?.deleted)
      if (!cKey || !dKey) continue
      const startKey = cKey <= dKey ? cKey : dKey
      const endKey = cKey <= dKey ? dKey : cKey

      if (bucket === 'completed') {
        const doneDay = localDayKeyFromCreated(row?.completed)
        if (
          doneDay &&
          (!restrictCompletedToRollingWeek || rollingWeekDayKeys.has(doneDay))
        ) {
          addBucketSingleDay(counts, doneDay, 'completed')
        }
        continue
      }

      addStatusAcrossDaySpan(dayKeys, counts, startKey, endKey, bucket)
    }
  }

  const labelForBucket = {
    toDo: 'To Do',
    inProgress: 'In Progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
  }

  const rows = dayKeys.map((dayKey) => {
    const b = counts.get(dayKey)
    const base = {
      dayKey,
      label: formatAxisDayLabel(dayKey),
    }
    for (const bk of BUCKET_KEYS) {
      base[labelForBucket[bk]] = b[bk]
    }
    return base
  })

  const sampled = subsampleRowsEveryNth(rows, cfg.step)

  const datasetsAll = TICKET_STATUS_ORDER.map((statusLabel) => ({
    label: TICKET_STATUS_CHART_LEGEND_LABEL[statusLabel],
    data: sampled.map((r) => r[statusLabel]),
    backgroundColor: TICKET_STATUS_BAR_COLORS[statusLabel],
  }))

  // Avoid "phantom" empty category slots in grouped bars when a status has no tickets in the window.
  // Nivo grouped bars reserve space per key, so we drop all-zero datasets entirely.
  const datasets = datasetsAll.filter((ds) => Array.isArray(ds.data) && ds.data.some((v) => Number(v) > 0))

  return {
    type: 'bar',
    hideBarLabels: true,
    hideYAxis: true,
    hideGridY: true,
    barInnerPadding: 4,
    barGroupPadding: 0.32,
    title: '',
    subtitle: '',
    labels: sampled.map((r) => r.label),
    datasets,
    xLabel: '',
    yLabel: '',
    barColors: TICKET_STATUS_BAR_COLORS,
    groupMode: 'grouped',
    barTooltipVariant: 'ticketStatus',
    barTooltipDayKeys: sampled.map((r) => r.dayKey),
    /** Extra horizontal room for long status names in the row legend. */
    legendItemsSpacing: 42,
    legendItemWidth: 124,
    legendBottomMargin: 96,
  }
}
