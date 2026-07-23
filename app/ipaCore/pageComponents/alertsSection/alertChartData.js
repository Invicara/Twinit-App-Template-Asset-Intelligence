const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

export const ALERT_CHART_VARIANTS = {
  DURATION_BY_DAY: 'durationByDay',
  TOP_EQUIPMENT: 'topEquipment',
  TOP_DAYS: 'topDays',
}

export const parseTimeframeToRangeMs = (selectedTimeOption) => {
  const option = String(selectedTimeOption || '').toLowerCase().trim()
  const match = option.match(/last\s+(\d+)\s+(hour|day|month)s?/)

  if (!match) return 7 * DAY_MS

  const amount = Number(match[1])
  const unit = match[2]

  if (unit === 'hour') return amount * HOUR_MS
  if (unit === 'day') return amount * DAY_MS
  return amount * 30 * DAY_MS
}

export const getAlertTitle = (alert) => (
  alert?.meta?.dis
  || alert?.meta?.ruleRef?.dis
  || alert?.name
  || alert?._id
  || 'Unknown alert'
)

export const getEquipmentName = (alert) => (
  alert?.meta?.targetRef?.dis
  || 'Unknown equipment'
)

const toDateLabel = (ms) => (
  new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(ms))
)

export const getAlertIntervals = (alerts = []) => {
  const rows = []

  alerts.forEach((alert) => {
    const alertTitle = getAlertTitle(alert)
    const equipmentName = getEquipmentName(alert)
    const sparkEntries = alert?.sparks && typeof alert.sparks === 'object'
      ? Object.values(alert.sparks)
      : []

    if (sparkEntries.length > 0) {
      sparkEntries.forEach((spark) => {
        const start = spark?.ts?.val ? new Date(spark.ts.val) : null
        const durationHours = Number(spark?.dur?.val ?? alert?.totalDurationHours ?? 0)
        if (!start || Number.isNaN(start.getTime()) || !Number.isFinite(durationHours) || durationHours <= 0) return

        const startMs = start.getTime()
        rows.push({
          startMs,
          endMs: startMs + (durationHours * HOUR_MS),
          durationHours,
          alertTitle,
          equipmentName,
        })
      })
      return
    }

    if (alert?.sparkDate && Number.isFinite(Number(alert?.totalDurationHours))) {
      const start = new Date(`${alert.sparkDate}T00:00:00`)
      const durationHours = Number(alert.totalDurationHours)
      if (!Number.isNaN(start.getTime()) && durationHours > 0) {
        const startMs = start.getTime()
        rows.push({
          startMs,
          endMs: startMs + (durationHours * HOUR_MS),
          durationHours,
          alertTitle,
          equipmentName,
        })
      }
    }
  })

  return rows
}

export const getTimeRange = (intervals, selectedTimeOption) => {
  if (!intervals.length) return null
  const latestEndMs = Math.max(...intervals.map((item) => item.endMs))
  const rangeEndMs = Math.max(Date.now(), latestEndMs)
  const rangeStartMs = rangeEndMs - parseTimeframeToRangeMs(selectedTimeOption)
  return { rangeStartMs, rangeEndMs }
}

const filterIntervalsByRange = (intervals, rangeStartMs, rangeEndMs) => (
  intervals.filter((item) => item.endMs > rangeStartMs && item.startMs < rangeEndMs)
)

const aggregateDurationByDay = (intervals) => {
  const byDay = new Map()
  intervals.forEach((item) => {
    const day = new Date(item.startMs)
    day.setHours(0, 0, 0, 0)
    const key = day.getTime()
    byDay.set(key, (byDay.get(key) || 0) + item.durationHours)
  })

  return Array.from(byDay.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayMs, duration]) => ({
      label: toDateLabel(dayMs),
      value: Number(duration.toFixed(2)),
    }))
}

const aggregateTopEquipment = (intervals, limit = 8) => {
  const counts = new Map()
  intervals.forEach((item) => {
    counts.set(item.equipmentName, (counts.get(item.equipmentName) || 0) + 1)
  })

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, value]) => ({ label, value }))
}

const aggregateTopDays = (intervals, limit = 8) => {
  const counts = new Map()
  intervals.forEach((item) => {
    const day = new Date(item.startMs)
    day.setHours(0, 0, 0, 0)
    const key = day.getTime()
    counts.set(key, (counts.get(key) || 0) + 1)
  })

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([dayMs, value]) => ({ label: toDateLabel(dayMs), value }))
}

export const buildAlertChartData = (
  alerts = [],
  selectedTimeOption,
  variant = ALERT_CHART_VARIANTS.DURATION_BY_DAY
) => {
  const intervals = getAlertIntervals(alerts)
  if (!intervals.length) return []

  const range = getTimeRange(intervals, selectedTimeOption)
  if (!range) return []

  const inRange = filterIntervalsByRange(intervals, range.rangeStartMs, range.rangeEndMs)
  if (!inRange.length) return []

  if (variant === ALERT_CHART_VARIANTS.TOP_EQUIPMENT) return aggregateTopEquipment(inRange)
  if (variant === ALERT_CHART_VARIANTS.TOP_DAYS) return aggregateTopDays(inRange)
  return aggregateDurationByDay(inRange)
}

