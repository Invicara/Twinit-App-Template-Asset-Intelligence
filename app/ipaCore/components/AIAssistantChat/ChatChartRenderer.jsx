/*
 * ChatChartRenderer.jsx
 *
 * Parses _chartData JSON embedded in AI _llmResponse text and renders
 * Nivo charts inline within chat message bubbles via the shared WidgetChartRenderer.
 * Also exports extractChartData / removeChartJson utilities used by AIAssistantChat.
 *
 */

import React, { useMemo } from 'react'
import { Box, Typography } from '@mui/material'
import WidgetChartRenderer from '../WidgetChartRenderer'

const findMatchingBrace = (str, start) => {
  let depth = 0
  let inString = false
  let escape = false
  for (let i = start; i < str.length; i++) {
    const ch = str[i]
    if (escape) { escape = false; continue }
    if (ch === '\\' && inString) { escape = true; continue }
    if (ch === '"' && !escape) { inString = !inString; continue }
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) return i }
  }
  return -1
}

const stripCodeFences = (text) =>
  text.replace(/```(?:\w*)\s*([\s\S]*?)```/g, '$1')

const extractChartData = (text) => {
  if (!text) return null
  if (typeof text === 'object' && text._chartData) return text._chartData
  if (typeof text !== 'string') return null

  const unfenced = stripCodeFences(text)
  const sources = [unfenced, text]

  for (const src of sources) {
    const marker = '"_chartData"'
    let searchFrom = 0
    while (true) {
      const markerIdx = src.indexOf(marker, searchFrom)
      if (markerIdx === -1) break
      searchFrom = markerIdx + 1

      let outerStart = -1
      for (let i = markerIdx - 1; i >= 0; i--) {
        if (src[i] === '{') { outerStart = i; break }
      }
      if (outerStart === -1) continue

      const outerEnd = findMatchingBrace(src, outerStart)
      if (outerEnd === -1) continue

      const candidate = src.substring(outerStart, outerEnd + 1)
      try {
        const parsed = JSON.parse(candidate)
        if (parsed._chartData && typeof parsed._chartData === 'object') {
          return parsed._chartData
        }
      } catch { /* try next occurrence */ }
    }
  }

  return null
}

const removeChartJson = (text) => {
  if (!text || typeof text !== 'string') return text

  let result = text

  const fencePattern = /```(?:\w*)\s*\{[^`]*"_chartData"[^`]*\}[\s\S]*?```/g
  let fenceMatch
  while ((fenceMatch = fencePattern.exec(result)) !== null) {
    const inner = fenceMatch[0].replace(/```(?:\w*)\s*/, '').replace(/\s*```$/, '')
    try {
      const parsed = JSON.parse(inner)
      if (parsed._chartData) {
        result = result.substring(0, fenceMatch.index) + result.substring(fenceMatch.index + fenceMatch[0].length)
        fencePattern.lastIndex = fenceMatch.index
        continue
      }
    } catch { /* not valid fenced JSON, skip */ }
  }

  const marker = '"_chartData"'
  let searchFrom = 0
  while (true) {
    const markerIdx = result.indexOf(marker, searchFrom)
    if (markerIdx === -1) break

    let outerStart = -1
    for (let i = markerIdx - 1; i >= 0; i--) {
      if (result[i] === '{') { outerStart = i; break }
    }
    if (outerStart === -1) { searchFrom = markerIdx + 1; continue }

    const outerEnd = findMatchingBrace(result, outerStart)
    if (outerEnd === -1) { searchFrom = markerIdx + 1; continue }

    const candidate = result.substring(outerStart, outerEnd + 1)
    try {
      const parsed = JSON.parse(candidate)
      if (parsed._chartData) {
        result = result.substring(0, outerStart) + result.substring(outerEnd + 1)
        searchFrom = outerStart
        continue
      }
    } catch { /* not valid JSON at this position */ }
    searchFrom = markerIdx + 1
  }

  return result.trim()
}

const ChatChartRenderer = ({ content }) => {
  const chartData = useMemo(() => {
    if (typeof content === 'object' && content._chartData) return content._chartData
    return extractChartData(content)
  }, [content])

  if (!chartData) return null

  return (
    <Box className="ai-chat__chart-container">
      {chartData.title && (
        <Typography className="ai-chat__chart-title">
          {chartData.title}
        </Typography>
      )}
      <WidgetChartRenderer chartData={chartData} height={240} showTitle={false} />
    </Box>
  )
}

export { extractChartData, removeChartJson }
export default ChatChartRenderer
