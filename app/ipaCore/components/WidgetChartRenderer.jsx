import React, { useMemo, useRef, useState, useEffect, useCallback } from 'react'
import { ResponsiveLine } from '@nivo/line'
import { ResponsiveBar } from '@nivo/bar'
import { ResponsivePie } from '@nivo/pie'
import { ResponsiveRadar } from '@nivo/radar'
import { ResponsiveHeatMap } from '@nivo/heatmap'
import { ResponsiveScatterPlot } from '@nivo/scatterplot'
import { ResponsiveFunnel } from '@nivo/funnel'
import { Box, Typography } from '@mui/material'
import { ensureConfidenceBounds } from '../pageComponents/AiaDashboard/widgetChartService'
import { normalizeChartData, getChartNumericPointCount } from '../pageComponents/AiaDashboard/chartDataValidation'

const CHART_THEME = {
  axis: {
    ticks: { text: { fontSize: 11, fill: '#555' } },
    legend: { text: { fontSize: 13, fontWeight: 600, fill: '#333' } },
  },
  grid: { line: { stroke: '#eee', strokeWidth: 1 } },
  crosshair: { line: { stroke: '#C71784', strokeWidth: 1 } },
  tooltip: {
    container: {
      background: '#fff',
      fontSize: 12,
      borderRadius: 6,
      boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
      padding: '8px 12px',
    },
  },
  labels: { text: { fontSize: 11, fontWeight: 500 } },
}

const formatAxisNumber = (value) => {
  if (typeof value !== 'number') return value
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  if (Number.isInteger(value)) return value
  return value.toFixed(1)
}

const formatAxisCurrency = (value) => {
  if (typeof value !== 'number') return value
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `€${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `€${(value / 1_000).toFixed(1)}k`
  return `€${value.toFixed(2)}`
}

const isCurrencyAxis = (yLabel) => {
  if (!yLabel) return false
  const lower = yLabel.toLowerCase()
  return lower.includes('€') || lower.includes('eur') || lower.includes('cost')
}

const PREDICTION_SERIES_PATTERNS = ['predicted', 'upper bound', 'lower bound']
const isPredictionSeries = (label) => {
  const lower = (label || '').toLowerCase()
  return PREDICTION_SERIES_PATTERNS.some(p => lower.includes(p))
}

const PREDICTION_COLORS = {
  historical: '#C71784',
  predicted: '#E91E9C',
  upperBound: 'rgba(199, 23, 132, 0.35)',
  lowerBound: 'rgba(199, 23, 132, 0.35)',
  confidenceFill: 'rgba(199, 23, 132, 0.08)',
}

const COLORS = ['#C71784', '#2196F3', '#4CAF50', '#FF9800', '#9C27B0', '#00BCD4', '#F44336', '#8BC34A', '#3F51B5', '#CDDC39']

/** `Tue 11 May 2025` — ticket status bar chart tooltip header. */
function formatTicketStatusBarTooltipDate(dayKey) {
  if (dayKey == null || !String(dayKey).trim()) return ''
  const parts = String(dayKey).trim().split('-').map((x) => Number(x))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return String(dayKey)
  const [y, m, d] = parts
  const dt = new Date(y, m - 1, d)
  if (Number.isNaN(dt.getTime())) return String(dayKey)
  const weekday = dt.toLocaleDateString('en-GB', { weekday: 'short' })
  const month = dt.toLocaleDateString('en-GB', { month: 'long' })
  return `${weekday} ${d} ${month} ${y}`
}

function TicketStatusBarTooltip({ id, value, color, dayKey }) {
  const category = id != null ? String(id).trim() : ''
  const count = value != null && Number.isFinite(Number(value)) ? Number(value) : value
  return (
    <div style={CHART_THEME.tooltip.container}>
      <div style={{ fontWeight: 700, fontSize: 13, color: '#1D1D1D', marginBottom: 8, lineHeight: 1.3 }}>
        {formatTicketStatusBarTooltipDate(dayKey)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            backgroundColor: color,
            flexShrink: 0,
          }}
        />
        <span style={{ fontSize: 13, color: '#757575', whiteSpace: 'nowrap' }}>{category}</span>
        <span style={{ fontSize: 13, color: '#1D1D1D' }}>{count}</span>
      </div>
    </div>
  )
}

/** Zone colors for rule-band line segments (blue = low, purple = medium, red = high). */
const ZONE_LINE_COLORS = {
  low: '#2196F3',
  medium: '#C71784',
  high: '#F44336',
}

const formatTimestamp = (ts) => {
  const d = new Date(ts)
  if (isNaN(d.getTime())) return ts
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Renderer always normalizes via the shared validator so legacy widgets with
// stringified numeric values still render as connected lines.
const normalizeChartArrays = normalizeChartData

const ChartFallback = ({ message = 'Chart data could not be rendered.' }) => (
  <Box sx={{ p: 2, textAlign: 'center', border: '1px dashed #ccc', borderRadius: 2, my: 1 }}>
    <Typography sx={{ fontSize: 13, color: '#999' }}>
      {message}
    </Typography>
  </Box>
)

// Detect null/missing y values inside the Nivo-shaped series. monotoneX curves
// distort sharply when interpolating through null gaps, so we drop to linear.
const hasNullGaps = (nivoData) => {
  if (!Array.isArray(nivoData)) return false
  for (const s of nivoData) {
    if (!Array.isArray(s?.data)) continue
    for (const p of s.data) {
      const y = p?.y
      if (y === null || y === undefined) return true
    }
  }
  return false
}

const PredictionBoundaryLayer = ({ xScale, innerHeight, predictionStartX }) => {
  if (predictionStartX == null) return null
  const x = xScale(predictionStartX)
  if (x == null || isNaN(x)) return null
  return (
    <g>
      <line x1={x} x2={x} y1={0} y2={innerHeight} stroke="#C71784" strokeWidth={1} strokeDasharray="4 3" opacity={0.5} />
      <text x={x + 4} y={12} fontSize={9} fill="#C71784" fontWeight={600} opacity={0.7}>Forecast</text>
    </g>
  )
}

const ConfidenceBandLayer = ({ series, xScale, yScale }) => {
  const upperSeries = series.find(s => s.id.toLowerCase().includes('upper bound'))
  const lowerSeries = series.find(s => s.id.toLowerCase().includes('lower bound'))
  if (!upperSeries || !lowerSeries) return null

  const upperPoints = upperSeries.data.filter(d => d.data.y !== null && d.data.y !== undefined)
  const lowerPoints = lowerSeries.data.filter(d => d.data.y !== null && d.data.y !== undefined)
  if (upperPoints.length < 2 || lowerPoints.length < 2) return null

  const pathParts = []
  upperPoints.forEach((d, i) => {
    const x = xScale(d.data.x)
    const y = yScale(d.data.y)
    pathParts.push(i === 0 ? `M${x},${y}` : `L${x},${y}`)
  })
  for (let i = lowerPoints.length - 1; i >= 0; i--) {
    const d = lowerPoints[i]
    pathParts.push(`L${xScale(d.data.x)},${yScale(d.data.y)}`)
  }
  pathParts.push('Z')

  return <path d={pathParts.join(' ')} fill={PREDICTION_COLORS.confidenceFill} />
}

const DashedLinesLayer = ({ series, lineGenerator, xScale, yScale }) => {
  return series.map(s => {
    const isPrediction = isPredictionSeries(s.id)
    const isBound = s.id.toLowerCase().includes('bound')
    const validPoints = s.data.filter(d => d.data.y !== null && d.data.y !== undefined)
    if (validPoints.length < 2) return null

    const lineData = validPoints.map(d => ({ x: xScale(d.data.x), y: yScale(d.data.y) }))
    const pathD = lineData.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')

    let stroke = s.color
    if (s.id.toLowerCase().includes('historical')) stroke = PREDICTION_COLORS.historical
    else if (isBound) stroke = PREDICTION_COLORS.upperBound
    else if (isPrediction) stroke = PREDICTION_COLORS.predicted

    return (
      <path
        key={s.id}
        d={pathD}
        fill="none"
        stroke={stroke}
        strokeWidth={isBound ? 1 : 2}
        strokeDasharray={isPrediction || isBound ? '6 4' : undefined}
      />
    )
  })
}

const LineChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => {
    // Normalize BEFORE ensureConfidenceBounds. Legacy or partially-coerced
    // saved widgets sometimes carry Predicted values as numeric strings
    // ("125.4") — ensureConfidenceBounds derives Upper/Lower from
    // `typeof v === 'number'` and would synthesise all-null bound arrays in
    // that case, which renders as a missing confidence band. Coercing first
    // makes the band consistent across freshly-generated and legacy widgets.
    const normalized = normalizeChartArrays(raw)
    return ensureConfidenceBounds(normalized, 0.15)
  }, [raw])
  const zb = chartData.zoneBand
  const hasZone =
    zb &&
    typeof zb.low === 'number' &&
    typeof zb.high === 'number' &&
    Number.isFinite(zb.low) &&
    Number.isFinite(zb.high) &&
    zb.low < zb.high &&
    (chartData.datasets?.length ?? 0) >= 1
  const isPredictionChart = useMemo(() => {
    if (chartData?.isPrediction === true) return true
    const ds = chartData?.datasets
    if (!Array.isArray(ds)) return false
    const hasHistorical = ds.some(d => /historical/i.test(d?.label || ''))
    const hasPredicted = ds.some(d => /predicted/i.test(d?.label || ''))
    return hasHistorical && hasPredicted
  }, [chartData])
  const useCurrency = isCurrencyAxis(chartData?.yLabel)
  const axisFormat = useCurrency ? formatAxisCurrency : formatAxisNumber

  const nivoData = useMemo(() => {
    if (!chartData.datasets?.length || !chartData.labels?.length) return []

    if (hasZone) {
      const ds = chartData.datasets[0]
      const labels = chartData.labels
      const data = ds.data || []
      const lowB = zb.low
      const highB = zb.high
      const zoneForMid = (y0, y1) => {
        const mid = (y0 + y1) / 2
        if (mid < lowB) return 'low'
        if (mid > highB) return 'high'
        return 'medium'
      }
      const zoneForPoint = (y) => {
        if (y < lowB) return 'low'
        if (y > highB) return 'high'
        return 'medium'
      }
      const segments = []
      for (let i = 0; i < data.length - 1; i++) {
        const y0 = data[i]
        const y1 = data[i + 1]
        if (typeof y0 !== 'number' || typeof y1 !== 'number' || !Number.isFinite(y0) || !Number.isFinite(y1)) {
          continue
        }
        const z = zoneForMid(y0, y1)
        segments.push({
          id: `${z}-${i}`,
          color: ZONE_LINE_COLORS[z],
          data: [
            { x: formatTimestamp(labels[i]), y: y0 },
            { x: formatTimestamp(labels[i + 1]), y: y1 },
          ],
        })
      }
      if (segments.length) return segments
      if (data.length === 1 && typeof data[0] === 'number' && Number.isFinite(data[0])) {
        const z = zoneForPoint(data[0])
        return [
          {
            id: `${z}-0`,
            color: ZONE_LINE_COLORS[z],
            data: [{ x: formatTimestamp(labels[0]), y: data[0] }],
          },
        ]
      }
      // Zone band present but no drawable segments — fall back to single-series styling below.
    }

    return chartData.datasets
      .filter(ds => Array.isArray(ds.data) && ds.data.some(v => typeof v === 'number'))
      .map((ds, i) => ({
        id: ds.label || `Series ${i + 1}`,
        color: COLORS[i % COLORS.length],
        data: ds.data.map((val, j) => ({
          x: formatTimestamp(chartData.labels[j]),
          y: typeof val === 'number' ? val : null,
        })),
      }))
  }, [chartData, hasZone, zb])

  const predictionStartX = useMemo(() => {
    if (!isPredictionChart) return null
    const labels = chartData.labels || []
    const idx = chartData.predictionStartIndex
    if (typeof idx === 'number' && idx >= 0 && idx < labels.length) {
      return formatTimestamp(labels[idx])
    }
    // Fallback when `predictionStartIndex` is absent: use the first index
    // where the Predicted dataset has a non-null value (the agent contract
    // is: historical positions = null, prediction positions = numbers).
    const predicted = chartData.datasets?.find(d => /predicted/i.test(d?.label || ''))
    if (predicted?.data) {
      const firstPredIdx = predicted.data.findIndex(v => typeof v === 'number')
      if (firstPredIdx >= 0 && firstPredIdx < labels.length) {
        return formatTimestamp(labels[firstPredIdx])
      }
    }
    return null
  }, [isPredictionChart, chartData])

  const predictionLegendFilter = useMemo(() => {
    if (!isPredictionChart) return undefined
    return nivoData
      .filter(s => !s.id.toLowerCase().includes('bound'))
      .map(s => s.id)
  }, [isPredictionChart, nivoData])

  if (!nivoData.length) {
    return <ChartFallback message="Chart has no datasets to plot." />
  }

  // Line charts need at least 2 finite numeric points in a single series to
  // draw a connected line. Below that we surface a data-aware reason instead
  // of an empty grid that the user will read as a rendering bug.
  const maxNumericPoints = getChartNumericPointCount(chartData)
  if (maxNumericPoints < 2) {
    return (
      <ChartFallback
        message={`Only ${maxNumericPoints} numeric point${maxNumericPoints === 1 ? '' : 's'} available; line charts need at least 2.`}
      />
    )
  }

  const lineCurve = hasNullGaps(nivoData) ? 'linear' : 'monotoneX'

  const segmented =
    hasZone &&
    nivoData.length > 0 &&
    nivoData.every((s) => typeof s.color === 'string' && String(s.id).match(/^(low|medium|high)-/))

  const predictionLayers = [
    'grid', 'markers', 'axes', 'areas', 'crosshair',
    (props) => <ConfidenceBandLayer {...props} />,
    (props) => <DashedLinesLayer {...props} />,
    (props) => <PredictionBoundaryLayer {...props} predictionStartX={predictionStartX} />,
    'points', 'slices', 'mesh', 'legends',
  ]

  if (segmented) {
    const lineColors = (serie) => serie.color
    const manySeg = nivoData.length > 1

    const xTickValues = (() => {
      const labels = chartData.labels
      if (Array.isArray(labels) && labels.length > 20) {
        const step = Math.ceil(labels.length / 10)
        return labels.filter((_, i) => i % step === 0).map((l) => formatTimestamp(l))
      }
      if (!Array.isArray(labels) || !labels.length) {
        const len = nivoData[0]?.data?.length ?? 0
        if (len > 20) {
          const step = Math.ceil(len / 10)
          return nivoData[0].data.filter((_, i) => i % step === 0).map((d) => d.x)
        }
      }
      return undefined
    })()

    const valueLabel = chartData.datasets?.[0]?.label || chartData.yLabel || 'Value'
    const segmentedSliceTooltip = ({ slice }) => {
      const pts = slice?.points
      if (!pts?.length) return null
      const seenY = new Set()
      const uniq = []
      for (const p of pts) {
        const y = p?.data?.y
        if (typeof y !== 'number' || !Number.isFinite(y)) continue
        const k = `${y}`
        if (seenY.has(k)) continue
        seenY.add(k)
        uniq.push(p)
      }
      const primary = uniq[0] ?? pts[0]
      const xShow = primary?.data?.xFormatted ?? primary?.data?.x ?? ''
      const yShow =
        primary?.data?.yFormatted != null
          ? String(primary.data.yFormatted)
          : axisFormat(primary?.data?.y)
      return (
        <div style={CHART_THEME.tooltip.container}>
          <div style={{ fontSize: 11, color: '#666', marginBottom: 4 }}>{xShow}</div>
          <div style={{ fontWeight: 600, color: '#333' }}>
            {valueLabel}: {yShow}
          </div>
        </div>
      )
    }

    return (
      <Box sx={{ height, width: '100%', display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ flex: '1 1 auto', minHeight: 0, width: '100%' }}>
          <ResponsiveLine
            data={nivoData}
            theme={CHART_THEME}
            colors={lineColors}
            margin={{ top: 10, right: 20, bottom: 78, left: useCurrency ? 70 : 60 }}
            xScale={{ type: 'point' }}
            yScale={{ type: 'linear', min: 'auto', max: 'auto', stacked: false }}
            axisBottom={{
              tickSize: 4, tickPadding: 5, tickRotation: -45,
              legend: chartData.xLabel || '', legendOffset: 62, legendPosition: 'middle',
              tickValues: xTickValues,
            }}
            axisLeft={{
              tickSize: 4, tickPadding: 5, format: axisFormat,
              legend: chartData.yLabel || '', legendOffset: useCurrency ? -60 : -50, legendPosition: 'middle',
            }}
            pointSize={manySeg || nivoData[0]?.data?.length > 50 ? 0 : 4}
            pointColor={{ theme: 'background' }}
            pointBorderWidth={2}
            pointBorderColor={{ from: 'serieColor' }}
            enableSlices="x"
            sliceTooltip={segmentedSliceTooltip}
            curve={lineCurve}
            legends={[]}
          />
        </Box>
        {hasZone && (
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 1.5,
              flexShrink: 0,
              pt: 0.75,
              pl: useCurrency ? '70px' : '60px',
              pr: 1,
            }}
          >
            {[
              { key: 'low', label: `Low (below ${zb.low})`, color: ZONE_LINE_COLORS.low },
              { key: 'medium', label: `Medium (${zb.low}–${zb.high})`, color: ZONE_LINE_COLORS.medium },
              { key: 'high', label: `High (above ${zb.high})`, color: ZONE_LINE_COLORS.high },
            ].map((row) => (
              <Box key={row.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <Box
                  component="span"
                  sx={{
                    width: 14,
                    height: 3,
                    borderRadius: 0.5,
                    bgcolor: row.color,
                    flexShrink: 0,
                  }}
                />
                <Typography component="span" sx={{ fontSize: 12, color: '#555' }}>
                  {row.label}
                </Typography>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    )
  }

  if (isPredictionChart) {
    return (
      <Box sx={{ height, width: '100%' }}>
        <ResponsiveLine
          data={nivoData}
          theme={CHART_THEME}
          colors={nivoData.map(s => {
            if (s.id.toLowerCase().includes('historical')) return PREDICTION_COLORS.historical
            if (s.id.toLowerCase().includes('bound')) return PREDICTION_COLORS.upperBound
            return PREDICTION_COLORS.predicted
          })}
          margin={{ top: 10, right: 20, bottom: 60, left: useCurrency ? 70 : 60 }}
          xScale={{ type: 'point' }}
          yScale={{ type: 'linear', min: 'auto', max: 'auto', stacked: false }}
          axisBottom={{
            tickSize: 4, tickPadding: 5, tickRotation: -45,
            legend: chartData.xLabel || '', legendOffset: 50, legendPosition: 'middle',
            tickValues: nivoData[0]?.data?.length > 20
              ? nivoData[0].data.filter((_, i) => i % Math.ceil(nivoData[0].data.length / 10) === 0).map(d => d.x)
              : undefined,
          }}
          axisLeft={{
            tickSize: 4, tickPadding: 5, format: axisFormat,
            legend: chartData.yLabel || '', legendOffset: useCurrency ? -60 : -50, legendPosition: 'middle',
          }}
          pointSize={0}
          pointColor={{ theme: 'background' }}
          pointBorderWidth={2}
          pointBorderColor={{ from: 'serieColor' }}
          useMesh
          enableSlices="x"
          curve={lineCurve}
          layers={predictionLayers}
          enablePoints={false}
          legends={nivoData.length > 1 ? [{
            anchor: 'top-right', direction: 'column', translateX: 0, translateY: 0,
            itemWidth: 100, itemHeight: 16, symbolSize: 8, symbolShape: 'circle', itemTextColor: '#666',
            data: predictionLegendFilter
              ? nivoData.filter(s => predictionLegendFilter.includes(s.id)).map((s) => ({
                id: s.id, label: s.id, color: s.id.toLowerCase().includes('historical') ? PREDICTION_COLORS.historical : PREDICTION_COLORS.predicted,
              }))
              : undefined,
          }] : []}
        />
      </Box>
    )
  }

  // Generic (non-prediction) line charts should ALWAYS render as a connected
  // line through every numeric data point. Some saved widgets persist sparse
  // arrays (e.g. agent emitted a value every 3rd day with nulls between),
  // which made Nivo break the line and render isolated dots only. Filtering
  // nulls per series guarantees a continuous line regardless of how dense the
  // saved payload is. Prediction charts above intentionally rely on nulls to
  // delineate Historical vs Predicted segments and keep using the unfiltered
  // nivoData / custom DashedLinesLayer.
  const denseNivoData = nivoData.map(s => ({
    ...s,
    data: Array.isArray(s.data)
      ? s.data.filter(p => p && p.y !== null && p.y !== undefined)
      : [],
  }))

  // Diagnostic: print the renderer pipeline as JSON so every nested array is
  // fully visible without the user having to expand each `[{…}]` placeholder
  // in DevTools. Compare nivo dataLen / denseNivo dataLen against raw
  // numericCount to see where data points are being shed.
  try {
    const summary = {
      title: chartData?.title,
      isPredictionChart,
      hasZone,
      raw: {
        labelsLen: raw?.labels?.length,
        datasets: (raw?.datasets || []).map(d => ({
          label: d?.label,
          dataLen: Array.isArray(d?.data) ? d.data.length : 'not-array',
          numericCount: Array.isArray(d?.data) ? d.data.filter(v => typeof v === 'number').length : 0,
          nullCount: Array.isArray(d?.data) ? d.data.filter(v => v === null || v === undefined).length : 0,
          stringCount: Array.isArray(d?.data) ? d.data.filter(v => typeof v === 'string').length : 0,
          firstFew: Array.isArray(d?.data) ? d.data.slice(0, 5) : null,
          lastFew: Array.isArray(d?.data) ? d.data.slice(-5) : null,
        })),
      },
      normalized: {
        labelsLen: chartData?.labels?.length,
        datasets: (chartData?.datasets || []).map(d => ({
          label: d?.label,
          dataLen: Array.isArray(d?.data) ? d.data.length : 'not-array',
          numericCount: Array.isArray(d?.data) ? d.data.filter(v => typeof v === 'number').length : 0,
          firstFew: Array.isArray(d?.data) ? d.data.slice(0, 5) : null,
        })),
      },
      nivoData: nivoData.map(s => ({ id: s.id, dataLen: s.data?.length })),
      denseNivoData: denseNivoData.map(s => ({ id: s.id, dataLen: s.data?.length })),
    }
    console.log('[LineChart] RENDER pipeline\n' + JSON.stringify(summary, null, 2))
  } catch (logErr) {
    console.warn('[LineChart] diagnostic log failed', logErr)
  }

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveLine
        data={denseNivoData}
        theme={CHART_THEME}
        colors={COLORS}
        margin={{ top: 10, right: 20, bottom: 60, left: useCurrency ? 70 : 60 }}
        xScale={{ type: 'point' }}
        yScale={{ type: 'linear', min: 'auto', max: 'auto', stacked: false }}
        axisBottom={{
          tickSize: 4, tickPadding: 5, tickRotation: -45,
          legend: chartData.xLabel || '', legendOffset: 50, legendPosition: 'middle',
          tickValues: denseNivoData[0]?.data?.length > 20
            ? denseNivoData[0].data.filter((_, i) => i % Math.ceil(denseNivoData[0].data.length / 10) === 0).map(d => d.x)
            : undefined,
        }}
        axisLeft={{
          tickSize: 4, tickPadding: 5, format: axisFormat,
          legend: chartData.yLabel || '', legendOffset: useCurrency ? -60 : -50, legendPosition: 'middle',
        }}
        pointSize={denseNivoData[0]?.data?.length > 50 ? 0 : 4}
        pointColor={{ theme: 'background' }}
        pointBorderWidth={2}
        pointBorderColor={{ from: 'serieColor' }}
        useMesh
        enableSlices="x"
        curve="monotoneX"
        legends={denseNivoData.length > 1 ? [{
          anchor: 'top-right', direction: 'column', translateX: 0, translateY: 0,
          itemWidth: 100, itemHeight: 16, symbolSize: 8, symbolShape: 'circle', itemTextColor: '#666',
        }] : []}
      />
    </Box>
  )
}

const BarChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => normalizeChartArrays(raw), [raw])
  const nivoData = useMemo(() => {
    if (!chartData.datasets?.length || !chartData.labels?.length) return []
    const dayKeys = Array.isArray(chartData.barTooltipDayKeys) ? chartData.barTooltipDayKeys : []
    return chartData.labels.map((label, i) => {
      const point = { label }
      if (dayKeys[i]) point.dayKey = dayKeys[i]
      chartData.datasets.forEach(ds => {
        point[ds.label || 'value'] = typeof ds.data[i] === 'number' ? ds.data[i] : 0
      })
      return point
    })
  }, [chartData])

  const keys = useMemo(
    () => chartData.datasets?.filter(ds => Array.isArray(ds.data) && ds.data.length > 0)
      .map(ds => ds.label || 'value') || [],
    [chartData]
  )

  const barColorResolver = useMemo(() => {
    const map = chartData.barColors && typeof chartData.barColors === 'object' ? chartData.barColors : null
    const dsList = chartData.datasets || []
    return (bar) => {
      const id = bar?.id
      if (map && id != null && map[id] != null) return map[id]
      const ds = dsList.find((d) => (d.label || 'value') === id)
      if (ds?.backgroundColor) return ds.backgroundColor
      const idx = Math.max(0, keys.indexOf(id))
      return COLORS[idx % COLORS.length]
    }
  }, [chartData.barColors, chartData.datasets, keys])

  const groupMode = chartData.groupMode === 'stacked' ? 'stacked' : 'grouped'
  const hideYAxis = chartData.hideYAxis === true
  const hideGridY = chartData.hideGridY === true
  const barGroupPadding = typeof chartData.barGroupPadding === 'number' ? chartData.barGroupPadding : 0.3
  const barInnerPadding =
    typeof chartData.barInnerPadding === 'number' ? chartData.barInnerPadding : 0
  const leftMargin = typeof chartData.barLeftMargin === 'number' ? chartData.barLeftMargin : hideYAxis ? 8 : 60

  if (!nivoData.length || !keys.length) return <ChartFallback message="Chart has no bars to plot." />

  const legendItemsSpacing =
    typeof chartData.legendItemsSpacing === 'number' ? chartData.legendItemsSpacing : 28
  const legendItemWidth =
    typeof chartData.legendItemWidth === 'number' ? chartData.legendItemWidth : 88
  const bottomMargin =
    keys.length > 1
      ? typeof chartData.legendBottomMargin === 'number'
        ? chartData.legendBottomMargin
        : 88
      : 60

  const ticketStatusBarTooltip =
    chartData.barTooltipVariant === 'ticketStatus'
      ? ({ id, value, color, data }) => (
          <TicketStatusBarTooltip id={id} value={value} color={color} dayKey={data?.dayKey} />
        )
      : undefined

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveBar
        data={nivoData}
        keys={keys}
        indexBy="label"
        groupMode={groupMode}
        theme={CHART_THEME}
        colors={barColorResolver}
        margin={{ top: 10, right: 20, bottom: bottomMargin, left: leftMargin }}
        padding={barGroupPadding}
        innerPadding={barInnerPadding}
        enableGridY={!hideGridY}
        axisBottom={{
          tickSize: 4, tickPadding: 5, tickRotation: -45,
          legend: chartData.xLabel || '', legendOffset: 50, legendPosition: 'middle',
        }}
        axisLeft={hideYAxis ? null : {
          tickSize: 4, tickPadding: 5, format: formatAxisNumber,
          legend: chartData.yLabel || '', legendOffset: -50, legendPosition: 'middle',
        }}
        legends={keys.length > 1 ? [{
          dataFrom: 'keys',
          anchor: 'bottom',
          direction: 'row',
          justify: false,
          translateX: 0,
          translateY: 72,
          itemsSpacing: legendItemsSpacing,
          itemWidth: legendItemWidth,
          itemHeight: 18,
          itemDirection: 'left-to-right',
          symbolSize: 10,
          symbolShape: 'circle',
        }] : []}
        enableLabel={chartData.hideBarLabels !== true}
        label={d => formatAxisNumber(d.value)}
        labelSkipWidth={16}
        labelSkipHeight={16}
        labelTextColor={{ from: 'color', modifiers: [['darker', 1.6]] }}
        tooltip={ticketStatusBarTooltip}
      />
    </Box>
  )
}

const PieChart = ({ chartData: raw, height, isDonut }) => {
  const chartData = useMemo(() => normalizeChartData(raw), [raw])
  const nivoData = useMemo(() => {
    if (!chartData.labels?.length || !chartData.datasets?.[0]?.data?.length) return []
    return chartData.labels.map((label, i) => ({
      id: label,
      label,
      value: typeof chartData.datasets[0].data[i] === 'number' ? chartData.datasets[0].data[i] : 0,
    }))
  }, [chartData])

  if (!nivoData.length) return <ChartFallback message="Chart has no slices to plot." />

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsivePie
        data={nivoData}
        theme={CHART_THEME}
        colors={COLORS}
        margin={{ top: 20, right: 80, bottom: 20, left: 80 }}
        innerRadius={isDonut ? 0.5 : 0}
        padAngle={0.7}
        cornerRadius={3}
        activeOuterRadiusOffset={8}
        arcLinkLabelsSkipAngle={12}
        arcLinkLabelsTextColor="#333"
        arcLinkLabelsThickness={2}
        arcLinkLabelsColor={{ from: 'color' }}
        arcLabelsSkipAngle={15}
        arcLabel={d => formatAxisNumber(d.value)}
      />
    </Box>
  )
}

const RadarChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => normalizeChartData(raw), [raw])
  const { data: radarData, keys } = useMemo(() => {
    if (!chartData.labels?.length || !chartData.datasets?.length) return { data: [], keys: [] }
    const d = chartData.labels.map((label, i) => {
      const point = { metric: label }
      chartData.datasets.forEach(ds => {
        point[ds.label || 'value'] = typeof ds.data[i] === 'number' ? ds.data[i] : 0
      })
      return point
    })
    const k = chartData.datasets.map(ds => ds.label || 'value')
    return { data: d, keys: k }
  }, [chartData])

  if (!radarData.length) return <ChartFallback message="Chart has no metrics to plot." />

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveRadar
        data={radarData}
        keys={keys}
        indexBy="metric"
        theme={CHART_THEME}
        colors={COLORS}
        margin={{ top: 40, right: 60, bottom: 40, left: 60 }}
        borderColor={{ from: 'color' }}
        gridLabelOffset={24}
        dotSize={6}
        dotColor={{ theme: 'background' }}
        dotBorderWidth={2}
        dotBorderColor={{ from: 'color' }}
      />
    </Box>
  )
}

const HeatmapChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => normalizeChartData(raw), [raw])
  const nivoData = useMemo(() => {
    if (!chartData.labels?.length || !chartData.datasets?.length) return []
    return chartData.datasets.map(ds => ({
      id: ds.label || 'Series',
      data: chartData.labels.map((label, i) => ({
        x: label,
        y: typeof ds.data[i] === 'number' ? ds.data[i] : null,
      })),
    }))
  }, [chartData])

  if (!nivoData.length) return <ChartFallback message="Chart has no cells to plot." />

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveHeatMap
        data={nivoData}
        theme={CHART_THEME}
        margin={{ top: 30, right: 30, bottom: 60, left: 90 }}
        axisBottom={{
          tickSize: 4, tickPadding: 5, tickRotation: -45,
          legend: chartData.xLabel || '', legendOffset: 50, legendPosition: 'middle',
        }}
        axisLeft={{
          tickSize: 4, tickPadding: 5,
          legend: chartData.yLabel || '', legendOffset: -80, legendPosition: 'middle',
        }}
        colors={{ type: 'sequential', scheme: 'purples' }}
      />
    </Box>
  )
}

const ScatterChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => normalizeChartData(raw), [raw])
  const nivoData = useMemo(() => {
    if (!chartData.datasets?.length) return []
    return chartData.datasets.map((ds, idx) => ({
      id: ds.label || `Series ${idx + 1}`,
      data: (ds.data || []).map((val, i) => ({
        x: chartData.labels?.[i] ?? i,
        y: typeof val === 'number' ? val : 0,
      })),
    }))
  }, [chartData])

  if (!nivoData.length) return <ChartFallback message="Chart has no points to plot." />

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveScatterPlot
        data={nivoData}
        theme={CHART_THEME}
        colors={COLORS}
        margin={{ top: 10, right: 20, bottom: 60, left: 60 }}
        xScale={{ type: 'linear', min: 'auto', max: 'auto' }}
        yScale={{ type: 'linear', min: 'auto', max: 'auto' }}
        axisBottom={{
          tickSize: 4, tickPadding: 5, format: formatAxisNumber,
          legend: chartData.xLabel || '', legendOffset: 50, legendPosition: 'middle',
        }}
        axisLeft={{
          tickSize: 4, tickPadding: 5, format: formatAxisNumber,
          legend: chartData.yLabel || '', legendOffset: -50, legendPosition: 'middle',
        }}
        nodeSize={8}
      />
    </Box>
  )
}

const FunnelChart = ({ chartData: raw, height }) => {
  const chartData = useMemo(() => normalizeChartData(raw), [raw])
  const nivoData = useMemo(() => {
    if (!chartData.labels?.length || !chartData.datasets?.[0]?.data?.length) return []
    return chartData.labels.map((label, i) => ({
      id: label,
      label,
      value: typeof chartData.datasets[0].data[i] === 'number' ? chartData.datasets[0].data[i] : 0,
    }))
  }, [chartData])

  if (!nivoData.length) return <ChartFallback message="Chart has no stages to plot." />

  return (
    <Box sx={{ height, width: '100%' }}>
      <ResponsiveFunnel
        data={nivoData}
        theme={CHART_THEME}
        colors={COLORS}
        margin={{ top: 10, right: 20, bottom: 10, left: 20 }}
        borderWidth={16}
        borderColor={{ from: 'color', modifiers: [['darker', 0.3]] }}
        labelColor={{ from: 'color', modifiers: [['darker', 1.5]] }}
        enableBeforeSeparators={false}
        enableAfterSeparators={false}
      />
    </Box>
  )
}

const CHART_COMPONENTS = {
  line: LineChart,
  bar: BarChart,
  pie: PieChart,
  donut: PieChart,
  radar: RadarChart,
  heatmap: HeatmapChart,
  scatter: ScatterChart,
  funnel: FunnelChart,
}

const WidgetChartRenderer = ({ chartData, height = 240, showTitle = true }) => {
  const titleRef = useRef(null)
  const [titleHeight, setTitleHeight] = useState(0)

  const measureTitle = useCallback((node) => {
    titleRef.current = node
    if (node) setTitleHeight(node.offsetHeight)
  }, [])

  useEffect(() => {
    const el = titleRef.current
    if (!el) { setTitleHeight(0); return }
    const obs = new ResizeObserver(([entry]) => {
      setTitleHeight(Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? entry.target.offsetHeight))
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [chartData?.title, chartData?.subtitle, showTitle])

  if (!chartData || typeof chartData !== 'object') return null

  const chartType = (chartData.type || 'bar').toLowerCase()
  const ChartComponent = CHART_COMPONENTS[chartType] || BarChart
  const isDonut = chartType === 'donut'
  const chartAreaHeight = Math.max(height - titleHeight, 0)

  return (
    <Box sx={{ width: '100%', height, overflow: 'hidden' }}>
      {showTitle && (chartData.title || chartData.subtitle) && (
        <Box ref={measureTitle}>
          {chartData.title && (
            <Typography sx={{ fontWeight: 600, fontSize: 14, color: '#1D1D1D', mb: 0.5 }}>
              {chartData.title}
            </Typography>
          )}
          {chartData.subtitle && (
            <Typography sx={{ fontSize: 12, color: '#757575', mb: 1 }}>
              {chartData.subtitle}
            </Typography>
          )}
        </Box>
      )}
      {chartAreaHeight > 0 && (
        <ChartComponent chartData={chartData} height={chartAreaHeight} isDonut={isDonut} />
      )}
    </Box>
  )
}

export default WidgetChartRenderer
export { CHART_THEME, COLORS, normalizeChartArrays, formatTimestamp }
export { normalizeChartData, getChartNumericPointCount }
