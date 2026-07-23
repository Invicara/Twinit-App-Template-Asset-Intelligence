import React, { useMemo } from 'react'
import { Box } from '@mui/material'
import { ResponsiveBar } from '@nivo/bar'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const styles = {
  emptyState: {
    mt: 6,
    mb: 0,
    color: '#5D5D5D',
  },
  chartWrap: {
    height: '100%',
    minHeight: 0,
    flex: 1,
    mt: 3,
  },
}

const formatDayLabel = (date) => (
  new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    day: 'numeric',
  }).format(date)
)

const formatDateTime = (ms) => (
  new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms))
)

const parseTimeframeToRangeMs = (selectedTimeOption) => {
  const option = String(selectedTimeOption || '').toLowerCase().trim()
  const match = option.match(/last\s+(\d+)\s+(hour|day|month)s?/)

  if (!match) return 7 * DAY_MS

  const amount = Number(match[1])
  const unit = match[2]

  if (unit === 'hour') return amount * HOUR_MS
  if (unit === 'day') return amount * DAY_MS
  return amount * 30 * DAY_MS
}

const useWeeklyXAxisTicks = (selectedTimeOption) => (
  parseTimeframeToRangeMs(selectedTimeOption) > (30 * DAY_MS)
)

const getAlertTitle = (alert) => (
  alert?.meta?.dis
  || alert?.meta?.ruleRef?.dis
  || alert?.name
  || alert?._id
  || 'Unknown alert'
)

const getAlertIntervals = (alerts) => {
  const intervals = []

  alerts.forEach((alert) => {
    const alertTitle = getAlertTitle(alert)
    const sparkEntries = alert?.sparks && typeof alert.sparks === 'object'
      ? Object.values(alert.sparks)
      : []

    if (sparkEntries.length > 0) {
      sparkEntries.forEach((spark) => {
        const start = spark?.ts?.val ? new Date(spark.ts.val) : null
        const durationHours = Number(spark?.dur?.val ?? alert?.totalDurationHours ?? 0)
        if (!start || Number.isNaN(start.getTime()) || !Number.isFinite(durationHours) || durationHours <= 0) return

        intervals.push({
          startMs: start.getTime(),
          endMs: start.getTime() + (durationHours * HOUR_MS),
          title: alertTitle,
          alertId: alert?._id || `${alertTitle}-${start.getTime()}`,
        })
      })
      return
    }

    if (alert?.sparkDate && Number.isFinite(Number(alert?.totalDurationHours))) {
      const start = new Date(`${alert.sparkDate}T00:00:00`)
      const durationHours = Number(alert.totalDurationHours)
      if (!Number.isNaN(start.getTime()) && durationHours > 0) {
        intervals.push({
          startMs: start.getTime(),
          endMs: start.getTime() + (durationHours * HOUR_MS),
          title: alertTitle,
          alertId: alert?._id || `${alertTitle}-${start.getTime()}`,
        })
      }
    }
  })

  return intervals
}

const splitIntervalIntoDays = (interval, rangeStartMs, rangeEndMs) => {
  const clippedStart = Math.max(interval.startMs, rangeStartMs)
  const clippedEnd = Math.min(interval.endMs, rangeEndMs)
  if (clippedEnd <= clippedStart) return []

  const parts = []
  let cursor = clippedStart

  while (cursor < clippedEnd) {
    const currentDayStart = new Date(cursor)
    currentDayStart.setHours(0, 0, 0, 0)
    const dayStartMs = currentDayStart.getTime()
    const dayEndMs = dayStartMs + DAY_MS
    const partEnd = Math.min(dayEndMs, clippedEnd)

    parts.push({
      dayStartMs,
      hours: (partEnd - cursor) / HOUR_MS,
      title: interval.title,
      alertId: interval.alertId,
      segmentStartMs: cursor,
      segmentEndMs: partEnd,
    })

    cursor = partEnd
  }

  return parts
}

const buildPerAlertDailyBars = (alerts, selectedTimeOption) => {
  const intervals = getAlertIntervals(alerts)
  if (!intervals.length) return null

  const latestIntervalEndMs = Math.max(...intervals.map((i) => i.endMs))
  const rangeEndMs = Math.max(Date.now(), latestIntervalEndMs)
  const rangeMs = parseTimeframeToRangeMs(selectedTimeOption)
  const rangeStartMs = rangeEndMs - rangeMs

  const allSegments = []
  intervals.forEach((interval) => {
    allSegments.push(...splitIntervalIntoDays(interval, rangeStartMs, rangeEndMs))
  })

  if (!allSegments.length) return null

  const byDay = new Map()
  allSegments.forEach((segment) => {
    if (!byDay.has(segment.dayStartMs)) byDay.set(segment.dayStartMs, [])
    byDay.get(segment.dayStartMs).push(segment)
  })

  const dayEntries = Array.from(byDay.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayStartMs, segments]) => {
      const mergedByAlert = new Map()
      segments.forEach((segment) => {
        const existing = mergedByAlert.get(segment.alertId)
        if (existing) {
          existing.hours += segment.hours
          existing.segmentStartMs = Math.min(existing.segmentStartMs, segment.segmentStartMs)
          existing.segmentEndMs = Math.max(existing.segmentEndMs, segment.segmentEndMs)
        } else {
          mergedByAlert.set(segment.alertId, { ...segment })
        }
      })

      const mergedSegments = Array.from(mergedByAlert.values())
        .sort((a, b) => b.hours - a.hours || a.segmentStartMs - b.segmentStartMs)

      return {
        dayStartMs,
        label: formatDayLabel(new Date(dayStartMs)),
        segments: mergedSegments,
      }
    })

  const maxBarsPerDay = Math.max(...dayEntries.map((d) => d.segments.length))
  const keys = Array.from({ length: maxBarsPerDay }, (_, index) => `alert${index + 1}`)

  const data = dayEntries.map((day) => {
    const row = { day: day.label }

    day.segments.forEach((segment, index) => {
      const key = keys[index]
      row[key] = Number(segment.hours.toFixed(2))
      row[`${key}Title`] = segment.title
      row[`${key}StartMs`] = segment.segmentStartMs
      row[`${key}EndMs`] = segment.segmentEndMs
    })

    return row
  })

  return { data, keys }
}

const CustomTooltip = ({ id, value, color, indexValue, data }) => {
  const key = String(id)
  const title = data?.[`${key}Title`] || 'Unknown alert'
  const startMs = data?.[`${key}StartMs`]
  const endMs = data?.[`${key}EndMs`]

  return (
    <div style={{ background: '#fff', border: '1px solid #ddd', borderRadius: 6, padding: 10, maxWidth: 360 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{String(indexValue)}</div>
      <div style={{ marginBottom: 4 }}>
        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: color, marginRight: 6 }} />
        {`Active Hours: ${Number(value || 0).toFixed(2)}`}
      </div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{title}</div>
      {Number.isFinite(startMs) && Number.isFinite(endMs) && (
        <div style={{ fontSize: 12, color: '#5D5D5D' }}>
          {`${formatDateTime(startMs)} - ${formatDateTime(endMs)}`}
        </div>
      )}
    </div>
  )
}

const AlertDurationBarChart = ({ alerts = [], selectedTimeOption }) => {
  const chart = useMemo(
    () => buildPerAlertDailyBars(alerts, selectedTimeOption),
    [alerts, selectedTimeOption]
  )

  const tickValues = useMemo(() => {
    if (!chart?.data?.length || !useWeeklyXAxisTicks(selectedTimeOption)) return undefined

    const weeklyTicks = chart.data
      .filter((_, index) => index % 7 === 0)
      .map((row) => row.day)

    const lastTick = chart.data[chart.data.length - 1]?.day
    if (lastTick && !weeklyTicks.includes(lastTick)) {
      weeklyTicks.push(lastTick)
    }

    return weeklyTicks
  }, [chart, selectedTimeOption])

  if (!chart || !chart.data.length || !chart.keys.length) {
    return (
      <Box component="p" sx={styles.emptyState}>
        No alert activity found in the selected timeframe.
      </Box>
    )
  }

  const colorPalette = [
    '#DF158C', '#0E77B7', '#FFAE51', '#5FAD56', '#7A6FF0',
    '#D84A4A', '#35A8A0', '#F06C9B', '#6A9B22', '#9D6CE3',
  ]

  return (
    <Box sx={styles.chartWrap}>
      <ResponsiveBar
        data={chart.data}
        keys={chart.keys}
        indexBy="day"
        margin={{ top: 20, right: 20, bottom: 80, left: 70 }}
        padding={0.45}
        innerPadding={2}
        colors={({ id }) => {
          const key = String(id)
          const index = Number(key.replace('alert', '')) - 1
          return colorPalette[((index % colorPalette.length) + colorPalette.length) % colorPalette.length]
        }}
        borderRadius={2}
        axisBottom={{
          tickSize: 4,
          tickPadding: 6,
          tickRotation: -25,
          tickValues,
          legend: 'Day',
          legendOffset: 56,
          legendPosition: 'middle',
        }}
        axisLeft={{
          tickSize: 4,
          tickPadding: 6,
          legend: 'Total Alert Active Hours by Day',
          legendOffset: -56,
          legendPosition: 'middle',
        }}
        tooltip={CustomTooltip}
        enableLabel={false}
        role="application"
        ariaLabel="Per-alert daily duration bar chart"
      />
    </Box>
  )
}

export default AlertDurationBarChart
