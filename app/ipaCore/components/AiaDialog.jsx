import React, { useState, useEffect } from "react"
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Button,
  Box,
  Typography,
  TextField,
  CircularProgress,
  Popover,
  Tabs,
  Tab,
  Chip,
  ToggleButtonGroup,
  ToggleButton,
  FormControlLabel,
  Radio,
  RadioGroup,
  FormControl,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Slider,
  Select,
  MenuItem,
  Collapse
} from "@mui/material"
import CloseIcon from '@mui/icons-material/Close'
import TuneIcon from '@mui/icons-material/Tune'
import SendIcon from '@mui/icons-material/Send'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import StorageIcon from '@mui/icons-material/Storage'
import ReactMarkdown from 'react-markdown'

import { IafAISvc, IafProj, IafSession } from '@dtplatform/platform-api'
import { ActionButton } from './ActionButtons'
import WidgetChartRenderer from './WidgetChartRenderer'
import { extractChartData, removeChartJson } from './AIAssistantChat/ChatChartRenderer'
import DataViewerModal from './AIAssistantChat/DataViewerModal'
import { saveDashboard, updateDashboard, deleteDashboard } from '../pageComponents/AiaDashboard/dashboardService'
import { saveWidget, updateWidget, deleteWidget } from '../pageComponents/AiaDashboard/widgetService'
import { requestChartFromPrompt, requestPredictionFromWidget, isElectricityChart, detectChartCategory, isTelemetryChartTeamName, CHART_TEAM_TELEMETRY, CHART_TEAM_GENERAL, CHART_TEAM_PREDICTIVE, parseStrictJsonReply } from '../pageComponents/AiaDashboard/widgetChartService'
import { validateChartData } from '../pageComponents/AiaDashboard/chartDataValidation'

const DIALOG_CONFIG = {
  'create-dashboard': {
    title: 'Create Dashboard',
    submitLabel: 'Add',
    maxWidth: 'sm'
  },
  'edit-dashboard': {
    title: 'Edit Dashboard',
    submitLabel: 'Save',
    maxWidth: 'sm'
  },
  'delete': {
    title: 'Delete',
    submitLabel: 'Delete',
    maxWidth: 'sm',
    isDanger: true
  },
  'add-widget': {
    title: 'Add Widget',
    submitLabel: 'Add',
    maxWidth: 'lg'
  },
  'edit-widget': {
    title: 'Edit Widget',
    submitLabel: 'Save',
    maxWidth: 'lg'
  },
  'widget-history': {
    title: 'Widget History',
    submitLabel: null,
    maxWidth: 'lg',
    readOnly: true
  },
  'predict-widget': {
    title: 'Predict from Widget',
    submitLabel: 'Save Prediction',
    maxWidth: 'md'
  }
}

const isWidgetDialog = (type) => type === 'add-widget' || type === 'edit-widget' || type === 'predict-widget'

// Whether a failed prediction is worth auto-retrying. Transport / agent
// hiccups — multi-turn chunk reassembly producing malformed sourceChartData,
// strict-JSON parse misses, AI Service timeouts — are non-deterministic and
// usually clear on a fresh attempt (each retry starts a new conversation).
// Permanent failures are NOT retried because a retry cannot change the
// outcome: an expired session, a source widget with no chart data, or a chart
// team that hasn't been deployed yet. Defaulting unknown errors to "retry"
// is deliberate — the dominant failure here is the intermittent multi-turn
// reconstruction error, and an extra round-trip is cheap relative to a
// false-negative that surfaces a scary error for a blip.
const isTransientPredictionError = (message) => {
  if (!message || typeof message !== 'string') return false
  const m = message.toLowerCase()
  if (m.includes('session has expired') || m.includes('sign in')) return false
  if (m.includes('no chart data to predict')) return false
  if (m.includes('run the setupaiteams script')) return false
  // Deterministic data-shape rejections from RunForecast — retrying the same
  // source series cannot change the outcome (e.g. the picked line has <3
  // numeric points). Surface immediately instead of spinning through retries.
  if (m.includes('at least 3 numeric')) return false
  return true
}

// Compact date/time string for chat history timestamps, e.g. "Apr 21, 2:04 PM".
// Returns an empty string for invalid inputs so the caller can drop it cleanly.
const formatDateTime = (d) => {
  if (!(d instanceof Date) || isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  })
}

// Compact "h m s" / "m s" / "x.x s" string for a duration in ms. Used by the
// Widget History banner so the viewer sees end-to-end run time alongside the
// other conversation metadata. Returns an empty string for non-positive or
// invalid inputs so the caller can drop it cleanly.
const formatElapsedMs = (ms) => {
  if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return ''
  if (ms < 1000) return `${Math.round(ms)} ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const totalSec = Math.round(seconds)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  if (m < 60) return s ? `${m}m ${s}s` : `${m}m`
  const h = Math.floor(m / 60)
  const remM = m % 60
  return remM ? `${h}h ${remM}m` : `${h}h`
}

// Best-effort descriptor for a single chat turn so each bubble in the Widget
// History dialog carries a "Step N · <descriptor>" label. Heuristic on the
// raw prompt / response text — no agent or tool change. Returns null when we
// have no confident classification so the caller can omit the descriptor.
const inferStepDescriptor = (role, content, { isLastAssistant } = {}) => {
  const text = typeof content === 'string' ? content.trim() : ''
  if (role === 'user') {
    if (!text) return 'Prompt'
    if (/^\[Context:\s*Prediction\]/i.test(text)) return 'Forecast request'
    if (/^\[Context:\s*Chart\]/i.test(text)) return 'Initial prompt'
    const chunkMatch = text.match(/^\[Data chunk\s+(\d+)\/(\d+)/i)
    if (chunkMatch) return `Data chunk ${chunkMatch[1]}/${chunkMatch[2]}`
    if (/^All historical data sent\.\s*Generate the prediction chart now\./i.test(text)) {
      return 'Generate forecast'
    }
    if (/^Sending payload data \(part\s+(\d+)\/(\d+)\)/i.test(text)) {
      const m = text.match(/^Sending payload data \(part\s+(\d+)\/(\d+)\)/i)
      return `Sending data ${m[1]}/${m[2]}`
    }
    if (/^Generate the prediction chart\.?$/i.test(text)) return 'Generate forecast'
    return 'Prompt'
  }
  if (isLastAssistant) return 'Final reply'
  return 'Acknowledgement'
}

// Pretty-prints whatever the AI Service returned on `_llmResponse` for the
// final assistant turn, so the Widget History "Show structured reply" expander
// can surface the actual JSON envelope the agent produced. The platform may
// hand the reply back as either a string (legacy / chat agents) or a
// pre-parsed object (strict-JSON chart agents on v5.1+); both are handled.
// Returns null when nothing useful can be rendered so the caller can hide
// the expander cleanly.
const prettyReply = (raw) => {
  if (raw == null || raw === '') return null
  if (typeof raw === 'object') {
    try { return JSON.stringify(raw, null, 2) } catch { return null }
  }
  if (typeof raw === 'string') {
    const strict = parseStrictJsonReply(raw)
    if (strict) {
      try {
        return JSON.stringify({ _chartData: strict.chartData, explanation: strict.explanation }, null, 2)
      } catch { /* fall through to raw string */ }
    }
    return raw
  }
  return null
}

// Maps RunForecast's algorithm enum to a human-readable label. Kept in sync
// with 07-chartToolsScripts.mjs runForecast.meta.algorithm values. Unknown
// values fall through verbatim so a future algorithm addition still renders.
const FORECAST_ALGORITHM_LABELS = {
  linear: 'Linear regression',
  exponential_smoothing: 'Holt exponential smoothing',
  holt_winters: 'Holt-Winters triple exponential smoothing',
  auto: 'Auto-selected',
}

// Flattens a Phase 2/3 runTrace into a list of {label, value} bullets for the
// Widget History "Execution details" expander. Keys are omitted when the
// trace doesn't carry them so legacy widgets and chart-only widgets only
// render the rows that make sense. Number formatting uses thousand separators
// for readability ("1,800 chars" vs "1800 chars"). The function is intentionally
// pure so it can be memoised by the caller if needed; today it runs once
// per dialog open which is cheap.
//
// Phase 3 fields (toolsCalled, toolMeta) are rendered only when the agent
// prompt echoed them on the response envelope. Older agents that have not
// been refreshed via 04-setupAITeams.mjs > setupAll simply don't emit these
// and the corresponding bullets stay hidden — no UI breakage.
const formatRunTraceBullets = (runTrace) => {
  if (!runTrace || typeof runTrace !== 'object') return []
  const bullets = []

  if (runTrace.path) {
    let pathText = runTrace.path === 'multi-turn' ? 'Multi-turn' : 'Single-turn'
    if (runTrace.path === 'multi-turn' && runTrace.chunkCount) {
      const delivered = runTrace.chunksDelivered ?? runTrace.chunkCount
      const limit = runTrace.chunkCharLimit || 800
      pathText += ` (${delivered}/${runTrace.chunkCount} chunks · ${limit} chars each)`
    }
    bullets.push({ label: 'Path', value: pathText })
  }

  if (Array.isArray(runTrace.toolsCalled) && runTrace.toolsCalled.length > 0) {
    bullets.push({ label: 'Tools called', value: runTrace.toolsCalled.join(' → ') })
  }

  if (runTrace.payloadJsonLength != null) {
    const limit = runTrace.singleTurnLimit
    const note = limit
      ? (runTrace.path === 'multi-turn'
          ? ` (over ${limit.toLocaleString()}-char single-turn cap)`
          : ` (under ${limit.toLocaleString()}-char single-turn cap)`)
      : ''
    bullets.push({ label: 'Payload size', value: `${runTrace.payloadJsonLength.toLocaleString()} chars${note}` })
  } else if (runTrace.messageLength != null) {
    bullets.push({ label: 'Message size', value: `${runTrace.messageLength.toLocaleString()} chars` })
  }

  if (runTrace.outputShape) {
    const shapeLabel = {
      'object (pre-parsed)': 'Pre-parsed JSON object',
      'string': 'JSON string',
      'empty': 'Empty (timed out or rejected)',
    }[runTrace.outputShape] || runTrace.outputShape
    bullets.push({ label: 'Output shape', value: shapeLabel })
  }

  if (runTrace.validation) {
    const v = runTrace.validation
    const value = v.valid
      ? 'Passed (labels and datasets aligned, all values numeric)'
      : `Failed${Array.isArray(v.errors) && v.errors.length ? `: ${v.errors.slice(0, 2).join(' · ')}` : ''}`
    bullets.push({ label: 'Validation', value })
  }

  if (typeof runTrace.usedStrictJsonRetry === 'boolean') {
    bullets.push({ label: 'Strict-JSON retry', value: runTrace.usedStrictJsonRetry ? 'Used (agent re-prompted to re-emit JSON)' : 'Not needed' })
  }

  if (runTrace.elapsedMs) {
    bullets.push({ label: 'Total time', value: formatElapsedMs(runTrace.elapsedMs) })
  }

  // Phase 3: forecast algorithm + tuning details echoed by the predictive
  // agent as _runMeta. Only renders when toolMeta.algorithm is present so
  // chart widgets and pre-Phase-3 prediction widgets don't get a stub row.
  if (runTrace.toolMeta && typeof runTrace.toolMeta === 'object' && runTrace.toolMeta.algorithm) {
    const m = runTrace.toolMeta
    const label = FORECAST_ALGORITHM_LABELS[m.algorithm] || m.algorithm
    const parts = [label]
    if (typeof m.period === 'number' && m.period > 0) parts.push(`period ${m.period}`)
    if (typeof m.residualStd === 'number' && isFinite(m.residualStd)) {
      parts.push(`residual σ ${m.residualStd.toLocaleString(undefined, { maximumFractionDigits: 2 })}`)
    }
    bullets.push({ label: 'Forecast algorithm', value: parts.join(' · ') })
  }

  if (runTrace.scenario && typeof runTrace.scenario === 'object') {
    const s = runTrace.scenario
    if (typeof s.netMultiplier === 'number') {
      const pct = (s.netMultiplier - 1) * 100
      if (s.netMultiplier === 1) {
        bullets.push({ label: 'Net multiplier', value: '1.00× (no adjustment)' })
      } else {
        const sign = pct > 0 ? '+' : ''
        bullets.push({ label: 'Net multiplier', value: `${s.netMultiplier.toFixed(2)}× (${sign}${pct.toFixed(0)}%)` })
      }
    }
    if (s.closurePeriodsText) {
      bullets.push({ label: 'Closure periods', value: s.closurePeriodsText })
    }
  }

  return bullets
}

// ── Chart Suggestions ────────────────────────────────────────────────
// TEMPLATE NOTE: These suggestions are based on the seed data from
// 01-seedBMSData.mjs and 02a-seedGeneralData.mjs. When you change the
// seed data, update these prompts to match the new collections/fields.
// Each group has a `source` tag: 'telemetry', 'general', or 'predictive'
// to match the data source selector. Prompts follow:
// [chart type] [data type] [sensor/location or grouping] [timeframe or scope]
const PROMPT_PATTERN_HINT =
  'Tip: [chart type] + [data] + [sensor/location] + [timeframe] — e.g. "Give me a line chart showing electricity usage for the Main Building meter (EM-MAIN-01) over the past 30 days"'

const CHART_SUGGESTIONS = [
  {
    group: 'Line Charts (Time-Series)',
    source: 'telemetry',
    items: [
      'Give me a line chart showing electricity usage for the Main Building meter (EM-MAIN-01) over the past 30 days',
      'Give me a line chart comparing CO2 levels for Meeting Room 1 (CO2-NW-MR1) and Meeting Room 2 (CO2-SW-MR2) over the past 14 days',
      'Give me a line chart comparing electricity usage for the North Wing (EM-NW-01) and South Wing (EM-SW-01) sub-meters over the past 14 days',
      'Give me a line chart showing temperature readings for sensor TS-NW-MR1 over the last 30 days',
      'Give me a line chart comparing temperature from sensors TS-NW-MR1, TS-SW-MR2, and TS-C-LOBBY over the past 30 days',
      'Give me a line chart showing CO2 levels in Meeting Room 1 (sensor CO2-NW-MR1) for the last 14 days',
      'Give me a line chart showing humidity readings from sensor HUM-SW-OF1 over the past 14 days',
    ],
  },
  {
    group: 'Bar Charts (Telemetry)',
    source: 'telemetry',
    items: [
      'Give me a bar chart showing BMS components grouped by component type across all systems',
      'Give me a bar chart of building spaces grouped by zone with sensor count per space',
      'Give me a bar chart of sensor types across the building with count per type',
    ],
  },
  {
    group: 'Radar / Scatter (Telemetry)',
    source: 'telemetry',
    items: [
      'Give me a radar chart comparing the 3 HVAC systems by number of components each',
      'Give me a scatter plot comparing building space area against number of sensors per space',
    ],
  },
  {
    group: 'Bar Charts (Assets / Maintenance)',
    source: 'general',
    items: [
      'Give me a bar chart of building assets grouped by category across all floors',
      'Give me a bar chart of maintenance work orders grouped by priority level for all open orders',
      'Give me a bar chart of maintenance work orders grouped by assignee for the current backlog',
    ],
  },
  {
    group: 'Pie / Donut (Assets / Maintenance)',
    source: 'general',
    items: [
      'Give me a pie chart showing the distribution of asset statuses across the building',
      'Give me a donut chart of maintenance work order priorities for all active orders',
      'Give me a pie chart of building assets broken down by category',
      'Give me a donut chart showing maintenance work order status breakdown',
    ],
  },
  {
    group: 'Funnel (Maintenance)',
    source: 'general',
    items: [
      'Give me a funnel chart of maintenance workflow stages from Open to In Progress to Scheduled to Completed',
    ],
  },
]

const DATA_LEGEND = {
  bms: {
    title: 'BMS Seed Data',
    sensors: [
      { id: 'TS-NW-MR1', type: 'Temperature', unit: 'deg C', location: 'Meeting Room 1, North Wing' },
      { id: 'CO2-NW-MR1', type: 'CO2', unit: 'ppm', location: 'Meeting Room 1, North Wing' },
      { id: 'TS-SW-MR2', type: 'Temperature', unit: 'deg C', location: 'Meeting Room 2, South Wing' },
      { id: 'CO2-SW-MR2', type: 'CO2', unit: 'ppm', location: 'Meeting Room 2, South Wing' },
      { id: 'HUM-SW-OF1', type: 'Humidity', unit: '%', location: 'Open Office Floor 1, South Wing' },
      { id: 'PS-C-01', type: 'Pressure', unit: 'PSI', location: 'Server Room, Central Core' },
      { id: 'TS-C-LOBBY', type: 'Temperature', unit: 'deg C', location: 'Lobby, Central Core' },
      { id: 'TS-C-SERVER', type: 'Temperature', unit: 'deg C', location: 'Server Room, Central Core' },
      { id: 'EM-MAIN-01', type: 'Electricity', unit: 'kWh', location: 'Plant Room, Central Core (Main Building meter)' },
      { id: 'EM-NW-01', type: 'Electricity', unit: 'kWh', location: 'Plant Room, Central Core (North Wing sub-meter)' },
      { id: 'EM-SW-01', type: 'Electricity', unit: 'kWh', location: 'Plant Room, Central Core (South Wing sub-meter)' },
    ],
    structural: [
      { label: 'HVAC Systems', count: 3, collection: 'bms_systems_coll' },
      { label: 'Components', count: 18, collection: 'bms_components_coll' },
      { label: 'Spaces', count: 9, collection: 'bms_spaces_coll' },
    ],
  },
  general: {
    title: 'General Seed Data',
    assetCategories: [
      { category: 'Audio Visual', count: 3 },
      { category: 'Safety', count: 2 },
      { category: 'Security', count: 3 },
      { category: 'Electrical', count: 5 },
      { category: 'Vertical Transport', count: 2 },
      { category: 'Lighting', count: 3 },
      { category: 'Plumbing', count: 1 },
      { category: 'IT Infrastructure', count: 2 },
      { category: 'Architecture', count: 2 },
    ],
    maintenance: {
      total: 12,
      priorities: 'Critical (2), High (2), Medium (4), Low (4)',
      statuses: 'Open (5), In Progress (2), Scheduled (3), Completed (2)',
      assignees: 'John Smith (4), Maria Garcia (2), James Lee (4), Sarah Chen (2)',
    },
  },
  predictive: {
    title: 'Predictive Data Sources',
    sensors: [
      { id: 'EM-MAIN-01', type: 'Electricity', unit: 'kWh', location: 'Main Building Meter' },
      { id: 'EM-NW-01', type: 'Electricity', unit: 'kWh', location: 'North Wing Sub-Meter' },
      { id: 'EM-SW-01', type: 'Electricity', unit: 'kWh', location: 'South Wing Sub-Meter' },
    ],
    costDefaults: {
      tariff: '€0.28/kWh (default)',
      currency: 'Euro (€) — all predictions',
    },
  },
}

const styles = {
  title: {
    backgroundColor: '#F3F3F3',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  content: {
    paddingTop: '24px !important'
  },
  textField: {
    '& .MuiOutlinedInput-root': {
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: '#DF158C',
        borderWidth: '2px'
      }
    }
  },
  label: {
    color: '#1D1D1D',
    fontWeight: 500,
    fontSize: '14px',
    marginBottom: '8px',
    display: 'block'
  },
  deleteMessage: {
    color: '#1D1D1D',
    fontWeight: 500,
    fontSize: '14px',
    lineHeight: '22px'
  },
  deleteSubMessage: {
    color: '#757575',
    fontSize: '13px',
    marginTop: 1
  },
  promptBox: {
    display: 'flex',
    flexDirection: 'column',
    height: { xs: '120px', sm: '140px', md: '160px' },
    border: '1px solid #DCDCDC',
    borderRadius: '8px',
    overflow: 'hidden'
  },
  promptInput: {
    flex: 1,
    '& .MuiOutlinedInput-root': {
      height: '100%',
      alignItems: 'flex-start',
      '& fieldset': { border: 'none' }
    },
    '& .MuiInputBase-input': {
      height: '100% !important',
      overflow: 'auto !important'
    }
  },
  promptFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 12px',
    borderTop: '1px solid #ECECEC'
  },
  promptToolbarLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px'
  },
  promptToolbarIcon: {
    color: '#757575',
    padding: '6px',
    '&:hover': { color: '#1D1D1D' }
  },
  suggestionsButton: {
    textTransform: 'none',
    fontSize: '12px',
    fontWeight: 500,
    color: '#757575',
    borderColor: '#E0E0E0',
    padding: '2px 10px',
    minWidth: 0,
    '& .MuiButton-startIcon': { marginRight: '6px' },
    '&:hover': {
      borderColor: '#DF158C',
      color: '#DF158C',
      backgroundColor: '#FDF2F8',
    },
  },
  sendButton: {
    backgroundColor: '#DF158C',
    color: '#fff',
    padding: '6px',
    '&:hover': { backgroundColor: '#c41279' },
    '&.Mui-disabled': { backgroundColor: '#E0E0E0', color: '#9E9E9E' }
  },
  previewBox: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '200px',
    maxHeight: '360px',
    border: '1px solid #DCDCDC',
    borderRadius: '8px',
    overflow: 'auto'
  },
  previewBoxEmpty: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: '32px'
  },
  previewBoxFilled: {
    padding: '16px',
    userSelect: 'text',
    cursor: 'text'
  },
  chartPreviewSvg: {
    width: '100%',
    display: 'flex',
    justifyContent: 'center',
    '& svg': {
      maxWidth: '100%',
      maxHeight: '240px'
    }
  },
  textAnswerBlock: {
    color: '#1D1D1D',
    fontSize: '13px',
    lineHeight: 1.6,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    marginBottom: 1.5,
    userSelect: 'text',
    cursor: 'text'
  },
  previewText: {
    color: '#5D5D5D',
    fontSize: '14px',
    fontWeight: '400'
  },
  previewSubtext: {
    color: '#999',
    fontSize: '12px',
    marginTop: 1
  },
  validationErrorBlock: {
    mt: 1,
    p: 1.25,
    borderRadius: 1,
    border: '1px solid #f5c6cb',
    backgroundColor: '#fdecea',
    color: '#c62828',
  },
  validationErrorTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#c62828',
    mb: 0.5,
  },
  validationErrorList: {
    margin: 0,
    paddingLeft: '20px',
    fontSize: '12px',
    color: '#c62828',
  },
  validationErrorHint: {
    fontSize: '11px',
    color: '#7f1d1d',
    mt: 0.75,
  },
  rawDataBlock: {
    marginTop: 2,
    width: '100%',
    maxHeight: 180,
    overflow: 'auto',
    p: 1.5,
    borderRadius: 1,
    bgcolor: '#f5f5f5',
    border: '1px solid #e0e0e0',
    fontSize: '12px',
    fontFamily: 'monospace',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all'
  },
  historyContainer: {
    maxHeight: '60vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    padding: '4px 0',
    userSelect: 'text'
  },
  historyBubbleUser: {
    alignSelf: 'flex-end',
    maxWidth: '80%',
    backgroundColor: '#DF158C',
    color: '#fff',
    borderRadius: '12px 12px 2px 12px',
    padding: '10px 14px',
    fontSize: '13px',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    userSelect: 'text',
    cursor: 'text'
  },
  historyBubbleAssistant: {
    alignSelf: 'flex-start',
    maxWidth: '90%',
    backgroundColor: '#F5F5F5',
    color: '#1D1D1D',
    borderRadius: '12px 12px 12px 2px',
    padding: '10px 14px',
    fontSize: '13px',
    lineHeight: 1.6,
    whiteSpace: 'normal',
    wordBreak: 'break-word',
    userSelect: 'text',
    cursor: 'text',
    '& p': { margin: '4px 0' },
    '& pre': {
      backgroundColor: '#e8e8e8',
      borderRadius: '6px',
      padding: '8px',
      overflow: 'auto',
      fontSize: '12px',
      userSelect: 'text',
      cursor: 'text'
    },
    '& code': {
      fontSize: '12px',
      backgroundColor: '#e8e8e8',
      padding: '1px 4px',
      borderRadius: '3px'
    }
  },
  historyEmpty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    py: 6,
    color: '#999'
  },
  historyHeader: {
    backgroundColor: '#FAFAFA',
    border: '1px solid #EEEEEE',
    borderRadius: '8px',
    padding: '10px 14px',
    mb: 2,
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  historyHeaderRow: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: '18px',
    rowGap: '4px',
    fontSize: '12px',
    lineHeight: 1.5,
  },
  historyHeaderItem: {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: '6px',
  },
  historyHeaderKey: {
    color: '#9E9E9E',
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  historyHeaderValue: {
    color: '#1D1D1D',
    fontWeight: 600,
    fontSize: '12px',
  },
  historyHeaderId: {
    color: '#5D5D5D',
    fontFamily: 'monospace',
    fontSize: '11px',
    backgroundColor: '#F0F0F0',
    padding: '1px 6px',
    borderRadius: '4px',
  },
  stepLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '10px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#9E9E9E',
    px: 0.5,
    mb: '2px',
  },
  stepLabelDot: {
    width: '4px',
    height: '4px',
    borderRadius: '50%',
    backgroundColor: '#DCDCDC',
  },
  historyHeaderReplyRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    borderTop: '1px solid #EEEEEE',
    marginTop: '4px',
    paddingTop: '8px',
  },
  structuredReplyToggle: {
    alignSelf: 'flex-start',
    fontSize: '11px',
    fontWeight: 600,
    color: '#DF158C',
    cursor: 'pointer',
    padding: '2px 6px',
    borderRadius: '4px',
    userSelect: 'none',
    '&:hover': { backgroundColor: '#FDF2F8' },
  },
  structuredReplyBox: {
    backgroundColor: '#1D1D1D',
    color: '#F5F5F5',
    borderRadius: '6px',
    padding: '10px 12px',
    fontFamily: 'monospace',
    fontSize: '11px',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    maxHeight: '320px',
    overflowY: 'auto',
    userSelect: 'text',
  },
  executionDetailsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #EEEEEE',
    borderRadius: '6px',
    padding: '10px 12px',
  },
  executionDetailsItem: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: '10px',
    fontSize: '12px',
    lineHeight: 1.5,
  },
  executionDetailsKey: {
    color: '#9E9E9E',
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    minWidth: '140px',
    flexShrink: 0,
  },
  executionDetailsValue: {
    color: '#1D1D1D',
    fontSize: '12px',
    fontWeight: 500,
    wordBreak: 'break-word',
  },
}

const AiaDialog = ({ dialogState, onClose, onApply, onWidgetsChange, selectedDashboard }) => {
  const { open, dialogType, data } = dialogState
  const config = DIALOG_CONFIG[dialogType] || {}

  const [formData, setFormData] = useState({})
  const [error, setError] = useState(null)
  const [chartData, setChartData] = useState(null)
  const [chartSvgLegacy, setChartSvgLegacy] = useState(null)
  const [chartRawData, setChartRawData] = useState(null)
  const [chartRawReadings, setChartRawReadings] = useState(null)
  const [chartLoading, setChartLoading] = useState(false)
  const [chartError, setChartError] = useState(null)
  // chartValidation tracks the normalize/validate result for the current
  // preview. When valid=false the Save button is disabled and the error list
  // is rendered next to the broken preview so the user can iterate on the
  // prompt without the agent having to silently fail.
  const [chartValidation, setChartValidation] = useState({ valid: true, errors: [] })
  const [textAnswer, setTextAnswer] = useState('')
  const [conversationId, setConversationId] = useState(null)
  const [predictionProgress, setPredictionProgress] = useState(null)
  const [predictionTurns, setPredictionTurns] = useState([])
  // Soft auto-retry banner state for predictions. `null` when not retrying;
  // `{ attempt, maxAttempts }` while a transient failure is being retried so
  // the preview shows a gentle "retrying" note instead of the hard red error.
  const [predictionRetry, setPredictionRetry] = useState(null)
  // True once all auto-retries are spent on a transient failure, so the error
  // block can offer an actionable next step (simplify the scenario context to
  // shrink the request) rather than leaving the user at a dead-end error.
  const [predictionRetriesExhausted, setPredictionRetriesExhausted] = useState(false)
  // Phase 2 runTrace: deterministic mechanics of the most recent
  // chart/prediction request (team, path, payload size, validation, retry,
  // elapsed, scenario). Captured from requestChartFromPrompt /
  // requestPredictionFromWidget and threaded through saveWidget so the
  // Widget History "Execution details" panel can render it later.
  const [chartRunTrace, setChartRunTrace] = useState(null)

  // widget-history state
  const [historyMessages, setHistoryMessages] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(null)
  const [historyMeta, setHistoryMeta] = useState({ startedAt: null, lastAt: null, turnCount: 0 })
  // Controls the "Show structured reply" expander under the final assistant
  // bubble in widget-history. Reset whenever the dialog reopens so each
  // viewing starts collapsed.
  const [showStructuredReply, setShowStructuredReply] = useState(false)
  // Phase 2: independent expander state for the "Show execution details"
  // bullet list (path, payload size, validation, retry, time, scenario).
  // Kept separate from the structured-reply toggle so the two collapsible
  // sections open/close independently.
  const [showExecutionDetails, setShowExecutionDetails] = useState(false)

  // data source selector — determines which specialized chart team to use
  const [dataSource, setDataSource] = useState('telemetry')
  const [submitting, setSubmitting] = useState(false)

  // suggestions popover state
  const [suggestionsAnchor, setSuggestionsAnchor] = useState(null)
  const [suggestionsTab, setSuggestionsTab] = useState(0)
  const [dataViewerOpen, setDataViewerOpen] = useState(false)

  const clearChartPreviewState = () => {
    setChartData(null)
    setChartSvgLegacy(null)
    setChartRawData(null)
    setChartRawReadings(null)
    setChartError(null)
    setChartValidation({ valid: true, errors: [] })
    setTextAnswer('')
    setPredictionProgress(null)
    setPredictionTurns([])
    setPredictionRetry(null)
    setPredictionRetriesExhausted(false)
    setChartRunTrace(null)
  }

  useEffect(() => {
    if (dialogType === 'edit-dashboard' && data?.name) {
      setFormData({ name: data.name })
    } else if (dialogType === 'edit-widget' && data) {
      setFormData({ prompt: data.prompt ?? '' })
    } else if (dialogType === 'predict-widget' && data) {
      setFormData({
        horizon: 30,
        tariff: 0.28,
        saveMode: 'new',
        seriesIndex: 0,
        tempDelta: 0,
        occupancy: 100,
        baselineOccupancy: 100,
        plannedChanges: {},
        closurePeriods: '',
        customNotes: '',
      })
    } else if (dialogType === 'add-widget') {
      setFormData({})
    } else {
      setFormData({})
    }
    setError(null)
    setConversationId(null)
    if (dialogType === 'predict-widget') {
      clearChartPreviewState()
      setDataSource('predictive')
    } else if (dialogType === 'add-widget') {
      clearChartPreviewState()
      setDataSource('telemetry')
    } else if (dialogType === 'edit-widget' && data) {
      // Re-validate the persisted chartData so legacy widgets with stringified
      // numerics get flagged in the dialog rather than silently failing on save.
      const editValidation = data.chartData
        ? validateChartData(data.chartData, { minPoints: 3 })
        : { valid: true, errors: [], normalized: null }
      setChartData(editValidation.normalized ?? data.chartData ?? null)
      setChartValidation({ valid: editValidation.valid, errors: editValidation.errors })
      setChartSvgLegacy(data.svgData ?? null)
      setTextAnswer(data.textAnswer ?? '')
      setChartRawData(null)
      setChartRawReadings(null)
      setChartError(null)
      setConversationId(data.conversationId ?? null)
      // Preserve the persisted runTrace so a Save without regenerating
      // doesn't drop the execution-details panel data on the saved widget.
      setChartRunTrace(data.runTrace ?? null)
      if (isTelemetryChartTeamName(data.teamName)) setDataSource('telemetry')
      else setDataSource('general')
    } else if (!isWidgetDialog(dialogType)) {
      clearChartPreviewState()
    }
  }, [dialogType, data])

  // Fetch full conversation when widget-history dialog opens
  useEffect(() => {
    setShowStructuredReply(false)
    setShowExecutionDetails(false)
    if (dialogType !== 'widget-history' || !data?.conversationId) {
      setHistoryMessages([])
      setHistoryError(null)
      setHistoryMeta({ startedAt: null, lastAt: null, turnCount: 0 })
      return
    }
    let cancelled = false
    const loadHistory = async () => {
      setHistoryLoading(true)
      setHistoryError(null)
      setHistoryMessages([])
      setHistoryMeta({ startedAt: null, lastAt: null, turnCount: 0 })
      try {
        const project = await IafProj.getCurrent()
        const ctx = { _namespaces: project?._namespaces ?? [] }
        const conv = await IafAISvc.getConversation(data.conversationId, ctx, { getChats: true })
        if (cancelled) return

        const parseMetaTs = (raw) => {
          if (raw == null) return null
          const n = typeof raw === 'string' ? parseInt(raw, 10) : raw
          if (!Number.isFinite(n)) return null
          const d = new Date(n)
          return isNaN(d.getTime()) ? null : d
        }

        const msgs = []
        const chats = conv?._chats || []
        const convCreatedAt = parseMetaTs(conv?._metadata?._createdAt)
        let lastChatTs = null
        for (let ci = 0; ci < chats.length; ci++) {
          const chat = chats[ci]
          const chatTime = parseMetaTs(chat?._metadata?._createdAt) || convCreatedAt
          if (chatTime) lastChatTs = chatTime
          // Step number is per chat turn so the user prompt and its matching
          // assistant reply share the same "Step N" label in the UI.
          const stepNumber = ci + 1
          const isLastChat = ci === chats.length - 1

          const promptText = chat._prompt?.message || chat._prompt
          if (promptText) {
            const userContent = typeof promptText === 'string' ? promptText : JSON.stringify(promptText)
            msgs.push({
              role: 'user',
              content: userContent,
              timestamp: chatTime,
              stepNumber,
              descriptor: inferStepDescriptor('user', userContent),
            })
          }
          const response = chat._llmResponse || chat._summary

          // For the first chat turn, prefer the widget's own saved chartData
          // because _llmResponse may be a reformatted summary that loses the
          // original _chartData payload, causing the history chart to differ
          // from what the dashboard widget actually displays.
          if (ci === 0 && data.chartData) {
            const displayText = response
              ? (typeof response === 'string'
                  ? removeChartJson(response)
                  : response.explanation || response.message || response.content || '')
              : (data.textAnswer || '')
            msgs.push({
              role: 'assistant',
              content: displayText,
              chartData: data.chartData,
              timestamp: chatTime,
              stepNumber,
              descriptor: inferStepDescriptor('assistant', displayText, { isLastAssistant: isLastChat }),
              isLastAssistant: isLastChat,
              rawResponse: response ?? null,
            })
            continue
          }

          if (response) {
            let chartDataObj = null
            let displayText = ''
            if (typeof response === 'object' && response._chartData) {
              chartDataObj = response._chartData
              displayText = response.explanation || response.message || response.content || ''
            } else {
              displayText = typeof response === 'string' ? response
                : response.explanation || response.message || response.content || JSON.stringify(response, null, 2)
              chartDataObj = extractChartData(displayText)
              if (chartDataObj) displayText = removeChartJson(displayText)
            }
            msgs.push({
              role: 'assistant',
              content: displayText,
              chartData: chartDataObj,
              timestamp: chatTime,
              stepNumber,
              descriptor: inferStepDescriptor('assistant', displayText, { isLastAssistant: isLastChat }),
              isLastAssistant: isLastChat,
              rawResponse: response,
            })
          }
        }
        setHistoryMessages(msgs)
        setHistoryMeta({
          startedAt: convCreatedAt,
          lastAt: lastChatTs || convCreatedAt,
          turnCount: chats.length,
        })
      } catch (err) {
        if (!cancelled) setHistoryError(err?.message || 'Failed to load conversation history')
      } finally {
        if (!cancelled) setHistoryLoading(false)
      }
    }
    loadHistory()
    return () => { cancelled = true }
  }, [dialogType, data])

  const handleClose = () => {
    setFormData({})
    setError(null)
    setConversationId(null)
    setSubmitting(false)
    clearChartPreviewState()
    onClose({ open: false, dialogType: '', data: null })
  }

  const handleGenerateChartPreview = async () => {
    const prompt = formData.prompt?.trim()
    if (!prompt) return
    setChartLoading(true)
    clearChartPreviewState()
    try {
      const teamName = dataSource === 'telemetry' ? CHART_TEAM_TELEMETRY : CHART_TEAM_GENERAL
      // Edit-widget always starts a fresh conversation so the chart agent does not
      // reuse stale collection IDs from the widget's saved conversation context.
      const continueConversationId = dialogType === 'edit-widget' ? null : conversationId
      const result = await requestChartFromPrompt(prompt, continueConversationId, teamName)
      if (result.conversationId) {
        setConversationId(result.conversationId)
      }
      if (result.runTrace) {
        setChartRunTrace(result.runTrace)
      }
      if (result.error) {
        setChartError(result.error)
      } else if (result.chartData) {
        // Per R5: keep the broken preview visible alongside the error list so
        // the user can see exactly what the agent emitted. Save stays disabled
        // via chartValidation until they re-prompt for a valid chart.
        setChartData(result.chartData)
        setChartValidation(result.chartValidation || { valid: true, errors: [] })
        setChartSvgLegacy(null)
        setChartRawData(result.rawData ?? null)
        setChartRawReadings(result.rawReadings ?? null)
        setTextAnswer(result.textAnswer ?? '')
      } else if (result.svg) {
        setChartSvgLegacy(result.svg)
        setChartData(null)
        setChartRawData(result.rawData ?? null)
        setChartRawReadings(result.rawReadings ?? null)
        setTextAnswer(result.textAnswer ?? '')
      } else {
        setChartError('No chart was generated. Try a more specific prompt (e.g. "bar chart of top 5 sensors by value").')
        if (result.textAnswer) setTextAnswer(result.textAnswer)
      }
    } catch (err) {
      const msg = (err?.message || '').toLowerCase()
      const isExpired = err?.errorResult?.status === 403 || msg.includes('403') || msg.includes('expired')
      setChartError(isExpired ? 'Your session has expired. Please sign in again.' : (err?.message || 'Failed to generate chart'))
    } finally {
      setChartLoading(false)
    }
  }

  const handlePromptKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (formData.prompt?.trim() && !chartLoading) {
        handleGenerateChartPreview()
      }
    }
  }

  const handleSubmit = async () => {
    if (submitting) return
    if ((dialogType === 'create-dashboard' || dialogType === 'edit-dashboard') && !formData.name?.trim()) {
      setError('Dashboard name is required')
      return
    }

    setSubmitting(true)
    const submitData = { ...formData }
    const submitDialogType = dialogType
    const submitEntityData = data

    try {
      let applyPayload = null
      switch (submitDialogType) {
        case 'create-dashboard':
          applyPayload = await saveDashboard({ name: submitData.name.trim() })
          break

        case 'edit-dashboard':
          await updateDashboard({ 
            ...submitEntityData, 
            _id: submitEntityData._id,
            name: submitData.name.trim() 
          })
          break

        case 'delete':
          if (submitEntityData?.entityType === 'Widget') {
            await deleteWidget(submitEntityData)
          } else {
            await deleteDashboard(submitEntityData._id)
          }
          break

        case 'add-widget':
          {
            const addTeamName = dataSource === 'telemetry' ? CHART_TEAM_TELEMETRY : CHART_TEAM_GENERAL
            applyPayload = await saveWidget({
              chartData,
              svgData: chartSvgLegacy,
              selectedDashboard,
              prompt: submitData.prompt?.trim(),
              textAnswer,
              rawData: chartRawData,
              rawReadings: chartRawReadings,
              conversationId,
              teamName: addTeamName,
              runTrace: chartRunTrace,
            })
          }
          break

        case 'edit-widget':
          {
            const prompt = submitData.prompt?.trim()
            applyPayload = await updateWidget({
              ...submitEntityData,
              chartData: chartData ?? submitEntityData?.chartData ?? null,
              svgData: chartSvgLegacy ?? submitEntityData?.svgData ?? null,
              prompt,
              textAnswer: textAnswer || submitEntityData?.textAnswer || '',
              rawData: chartRawData ?? submitEntityData?.rawData ?? null,
              rawReadings: chartRawReadings ?? submitEntityData?.rawReadings ?? null,
              conversationId: conversationId || submitEntityData?.conversationId || null,
              // Prefer a freshly captured trace (when the user regenerated)
              // but fall back to the persisted one so a no-change save
              // doesn't strip the execution-details panel off the widget.
              runTrace: chartRunTrace ?? submitEntityData?.runTrace ?? null,
            })
          }
          break

        case 'predict-widget':
          {
            const predictionConfig = {
              horizon: submitData.horizon || 30,
              tariff: submitData.tariff || 0.28,
              sourceWidgetId: submitEntityData?._id || null,
              seriesIndex: submitData.seriesIndex ?? 0,
            }
            if (submitData.saveMode === 'replace') {
              applyPayload = await updateWidget({
                ...submitEntityData,
                chartData: chartData || submitEntityData?.chartData || null,
                svgData: null,
                textAnswer: textAnswer || '',
                teamName: CHART_TEAM_PREDICTIVE,
                predictionConfig,
                conversationId: conversationId || null,
                runTrace: chartRunTrace ?? submitEntityData?.runTrace ?? null,
              })
            } else {
              applyPayload = await saveWidget({
                chartData,
                svgData: null,
                selectedDashboard,
                prompt: `Prediction from widget: ${submitEntityData?.prompt || 'N/A'}`,
                textAnswer,
                rawData: null,
                rawReadings: null,
                conversationId,
                teamName: CHART_TEAM_PREDICTIVE,
                predictionConfig,
                runTrace: chartRunTrace,
              })
            }
          }
          break

        default:
          console.warn('Unknown dialog type:', submitDialogType)
      }

      if (onApply) onApply(applyPayload)
      const shouldRefreshWidgets = isWidgetDialog(submitDialogType)
        || (submitDialogType === 'delete' && submitEntityData?.entityType === 'Widget')
      if (shouldRefreshWidgets && onWidgetsChange) onWidgetsChange()
      handleClose()
    } catch (err) {
      console.error('Dialog operation failed:', err)
      setError(err?.message || err?.errorResult?.message || 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const isSubmitDisabled = () => {
    if (submitting) return true
    switch (dialogType) {
      case 'create-dashboard':
      case 'edit-dashboard':
        return !formData.name?.trim()
      case 'add-widget':
        if (chartLoading) return true
        if (chartSvgLegacy && !chartData) return false
        if (!chartData) return true
        return chartValidation && chartValidation.valid === false
      case 'edit-widget':
        if (chartLoading) return true
        if (!formData.prompt?.trim()) return true
        if (chartData && chartValidation && chartValidation.valid === false) return true
        return false
      case 'predict-widget':
        if (chartLoading) return true
        if (!chartData) return true
        return chartValidation && chartValidation.valid === false
      default:
        return false
    }
  }

  const hasPreviewContent = chartData || chartSvgLegacy || textAnswer

  const renderContent = () => {
    switch (dialogType) {
      case 'create-dashboard':
      case 'edit-dashboard':
        return (
          <Box>
            <Typography sx={styles.label}>Name</Typography>
            <TextField
              fullWidth
              variant="outlined"
              placeholder="Type Dashboard name"
              value={formData.name || ''}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              error={!!error}
              helperText={error}
              sx={styles.textField}
              size="small"
            />
          </Box>
        );

      case 'delete':
        return (
          <Box sx={{ py: 2 }}>
            <Typography sx={styles.deleteMessage}>
              Are you sure you want to delete this {data?.entityType || 'item'}?
            </Typography>
            <Typography sx={styles.deleteSubMessage}>
              This will permanently remove the {data?.entityType || 'item'}.
            </Typography>
            <Typography sx={styles.deleteSubMessage}>
              This action cannot be undone.
            </Typography>
          </Box>
        );

      case 'add-widget':
      case 'edit-widget':
        return (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '100%' }}>
              <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#757575' }}>Data source:</Typography>
              <ToggleButtonGroup
                value={dataSource}
                exclusive
                onChange={(_, v) => { if (v) setDataSource(v) }}
                size="small"
                sx={{
                  '& .MuiToggleButton-root': {
                    textTransform: 'none', fontSize: '12px', py: 0.25, px: 1.5,
                    borderColor: '#E0E0E0', color: '#757575', fontWeight: 500,
                  },
                  '& .Mui-selected': {
                    backgroundColor: '#FDF2F8 !important', color: '#DF158C !important',
                    borderColor: '#DF158C !important', fontWeight: 600,
                  },
                }}
              >
                <ToggleButton value="telemetry">Telemetry / Sensors</ToggleButton>
                <ToggleButton value="general">Assets / Maintenance</ToggleButton>
              </ToggleButtonGroup>
              <Button
                size="small"
                variant="outlined"
                startIcon={<StorageIcon fontSize="small" />}
                onClick={() => setDataViewerOpen(true)}
                sx={{ ...styles.suggestionsButton, marginLeft: 'auto' }}
              >
                View Data
              </Button>
            </Box>

            <Box sx={styles.promptBox}>
                <TextField
                  fullWidth
                  multiline
                  placeholder="Give me a [chart type] showing [data] for [sensor/location] over the past [timeframe]..."
                  value={formData.prompt || ''}
                  onChange={(e) => setFormData({ ...formData, prompt: e.target.value })}
                  onKeyDown={handlePromptKeyDown}
                  sx={styles.promptInput}
                />
                <Box sx={styles.promptFooter}>
                  <Box sx={styles.promptToolbarLeft}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<LightbulbOutlinedIcon fontSize="small" />}
                      onClick={(e) => { setSuggestionsAnchor(e.currentTarget); setSuggestionsTab(0) }}
                      sx={styles.suggestionsButton}
                    >
                      Suggestions
                    </Button>
            
                  </Box>
                  <IconButton
                    size="small"
                    onClick={handleGenerateChartPreview}
                    disabled={!formData.prompt?.trim() || chartLoading}
                    sx={styles.sendButton}
                  >
                    {chartLoading
                      ? <CircularProgress size={18} sx={{ color: 'inherit' }} />
                      : <SendIcon fontSize="small" />
                    }
                  </IconButton>
                </Box>
              </Box>

              {/* ── Suggestions Popover ─────────────────────────────── */}
              <Popover
                open={Boolean(suggestionsAnchor)}
                anchorEl={suggestionsAnchor}
                onClose={() => setSuggestionsAnchor(null)}
                anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
                transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                slotProps={{ paper: { sx: { width: 420, maxHeight: 460, display: 'flex', flexDirection: 'column', borderRadius: '10px' } } }}
              >
                <Box sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
                  <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#1D1D1D' }}>
                    Chart Data Suggestions
                  </Typography>
                  <Typography sx={{ fontSize: '11px', color: '#999', mt: 0.25 }}>
                    Based on the demo seed data — click a prompt to use it
                  </Typography>
                  {suggestionsTab === 0 && (
                    <Typography sx={{ fontSize: '11px', color: '#757575', mt: 0.75, lineHeight: 1.45 }}>
                      {PROMPT_PATTERN_HINT}
                    </Typography>
                  )}
                </Box>
                <Tabs
                  value={suggestionsTab}
                  onChange={(_, v) => setSuggestionsTab(v)}
                  sx={{
                    minHeight: 36,
                    px: 2,
                    '& .MuiTab-root': { minHeight: 36, textTransform: 'none', fontSize: '12px', fontWeight: 500, py: 0 },
                    '& .Mui-selected': { color: '#DF158C !important' },
                    '& .MuiTabs-indicator': { backgroundColor: '#DF158C' },
                  }}
                >
                  <Tab label="Suggestions" />
                  <Tab label="Data Legend" />
                </Tabs>

                <Box sx={{ flex: 1, overflowY: 'auto', px: 2, pb: 1.5, textAlign: 'left' }}>
                  {suggestionsTab === 0 && (
                    <>
                      {CHART_SUGGESTIONS.filter((g) => g.source === dataSource).map((group) => (
                        <Box key={group.group} sx={{ mt: 1.5 }}>
                          <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.75, textAlign: 'left' }}>
                            {group.group}
                          </Typography>
                          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, alignItems: 'flex-start' }}>
                            {group.items.map((prompt) => (
                              <Chip
                                key={prompt}
                                label={prompt}
                                size="small"
                                variant="outlined"
                                onClick={() => {
                                  setFormData((prev) => ({ ...prev, prompt }))
                                  setSuggestionsAnchor(null)
                                }}
                                sx={{
                                  height: 'auto',
                                  py: 0.5,
                                  maxWidth: '100%',
                                  justifyContent: 'flex-start',
                                  '& .MuiChip-label': { whiteSpace: 'normal', fontSize: '12px', lineHeight: 1.4, textAlign: 'left' },
                                  borderColor: '#E0E0E0',
                                  cursor: 'pointer',
                                  '&:hover': { borderColor: '#DF158C', backgroundColor: '#FDF2F8' },
                                }}
                              />
                            ))}
                          </Box>
                        </Box>
                      ))}
                    </>
                  )}

                  {suggestionsTab === 1 && (
                    <>
                      {/* BMS Seed Data */}
                      <Box sx={{ mt: 1.5 }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#DF158C', mb: 1, textAlign: 'left' }}>
                          {DATA_LEGEND.bms.title}
                        </Typography>
                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.5, textAlign: 'left' }}>
                          Telemetry Sensors (30 days hourly readings each)
                        </Typography>
                        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', mb: 1.5, textAlign: 'left' }}>
                          <thead>
                            <tr>
                              {['Sensor ID', 'Type', 'Unit', 'Location'].map((h) => (
                                <Box component="th" key={h} sx={{ textAlign: 'left', p: '3px 6px', borderBottom: '1px solid #E0E0E0', fontWeight: 600, color: '#757575', fontSize: '10px' }}>
                                  {h}
                                </Box>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {DATA_LEGEND.bms.sensors.map((s) => (
                              <tr key={s.id}>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left', fontFamily: 'monospace', fontWeight: 600, color: '#DF158C', fontSize: '11px' }}>{s.id}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left' }}>{s.type}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left' }}>{s.unit}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left', color: '#757575' }}>{s.location}</Box>
                              </tr>
                            ))}
                          </tbody>
                        </Box>

                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.5, textAlign: 'left' }}>
                          Structural Data
                        </Typography>
                        {DATA_LEGEND.bms.structural.map((s) => (
                          <Typography key={s.label} sx={{ fontSize: '12px', color: '#1D1D1D', textAlign: 'left' }}>
                            {s.label}: <strong>{s.count}</strong> items
                            <Typography component="span" sx={{ fontSize: '10px', color: '#999', ml: 0.5 }}>({s.collection})</Typography>
                          </Typography>
                        ))}
                      </Box>

                      {/* General Seed Data */}
                      <Box sx={{ mt: 2 }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#DF158C', mb: 1, textAlign: 'left' }}>
                          {DATA_LEGEND.general.title}
                        </Typography>

                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.5, textAlign: 'left' }}>
                          Assets (23 total across {DATA_LEGEND.general.assetCategories.length} categories)
                        </Typography>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1.5, justifyContent: 'flex-start' }}>
                          {DATA_LEGEND.general.assetCategories.map((a) => (
                            <Chip
                              key={a.category}
                              label={`${a.category} (${a.count})`}
                              size="small"
                              sx={{ fontSize: '11px', height: 22, backgroundColor: '#F5F5F5', color: '#1D1D1D' }}
                            />
                          ))}
                        </Box>

                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.5, textAlign: 'left' }}>
                          Maintenance Work Orders ({DATA_LEGEND.general.maintenance.total} total)
                        </Typography>
                        <Box sx={{ fontSize: '12px', color: '#1D1D1D', lineHeight: 1.8, textAlign: 'left' }}>
                          <Typography sx={{ fontSize: '12px', textAlign: 'left' }}><strong>Priority:</strong> {DATA_LEGEND.general.maintenance.priorities}</Typography>
                          <Typography sx={{ fontSize: '12px', textAlign: 'left' }}><strong>Status:</strong> {DATA_LEGEND.general.maintenance.statuses}</Typography>
                          <Typography sx={{ fontSize: '12px', textAlign: 'left' }}><strong>Assigned to:</strong> {DATA_LEGEND.general.maintenance.assignees}</Typography>
                        </Box>
                      </Box>

                      {/* Predictive Data Sources */}
                      <Box sx={{ mt: 2 }}>
                        <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#DF158C', mb: 1, textAlign: 'left' }}>
                          {DATA_LEGEND.predictive.title}
                        </Typography>
                        <Typography sx={{ fontSize: '11px', fontWeight: 700, color: '#DF158C', textTransform: 'uppercase', letterSpacing: '0.5px', mb: 0.5, textAlign: 'left' }}>
                          Electricity Meters (30 days hourly readings each)
                        </Typography>
                        <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', mb: 1.5, textAlign: 'left' }}>
                          <thead>
                            <tr>
                              {['Meter ID', 'Type', 'Unit', 'Location'].map((h) => (
                                <Box component="th" key={h} sx={{ textAlign: 'left', p: '3px 6px', borderBottom: '1px solid #E0E0E0', fontWeight: 600, color: '#757575', fontSize: '10px' }}>
                                  {h}
                                </Box>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {DATA_LEGEND.predictive.sensors.map((s) => (
                              <tr key={s.id}>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left', fontFamily: 'monospace', fontWeight: 600, color: '#DF158C', fontSize: '11px' }}>{s.id}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left' }}>{s.type}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left' }}>{s.unit}</Box>
                                <Box component="td" sx={{ p: '3px 6px', textAlign: 'left', color: '#757575' }}>{s.location}</Box>
                              </tr>
                            ))}
                          </tbody>
                        </Box>
                        <Typography sx={{ fontSize: '12px', color: '#1D1D1D', textAlign: 'left' }}>
                          <strong>Default tariff:</strong> {DATA_LEGEND.predictive.costDefaults.tariff}
                        </Typography>
                        <Typography sx={{ fontSize: '12px', color: '#1D1D1D', textAlign: 'left' }}>
                          <strong>Currency:</strong> {DATA_LEGEND.predictive.costDefaults.currency}
                        </Typography>
                      </Box>
                    </>
                  )}
                </Box>
              </Popover>

            <Box sx={{
              ...styles.previewBox,
              ...(hasPreviewContent && !chartLoading ? styles.previewBoxFilled : styles.previewBoxEmpty)
            }}>
                {chartLoading ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                    <CircularProgress size={32} sx={{ color: '#DF158C' }} />
                    <Typography sx={styles.previewSubtext}>Generating chart...</Typography>
                  </Box>
                ) : chartError ? (
                  <>
                    {textAnswer && (
                      <Typography sx={styles.textAnswerBlock}>{textAnswer}</Typography>
                    )}
                    <Typography sx={{ ...styles.previewText, color: '#c62828' }}>{chartError}</Typography>
                  </>
                ) : hasPreviewContent ? (
                  <>
                    {textAnswer && (
                      <Typography sx={styles.textAnswerBlock}>{textAnswer}</Typography>
                    )}
                    {chartData && (
                      <WidgetChartRenderer chartData={chartData} height={200} />
                    )}
                    {chartData && chartValidation && chartValidation.valid === false && chartValidation.errors.length > 0 && (
                      <Box sx={styles.validationErrorBlock}>
                        <Typography sx={styles.validationErrorTitle}>
                          This chart cannot be saved:
                        </Typography>
                        <Box component="ul" sx={styles.validationErrorList}>
                          {chartValidation.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </Box>
                        <Typography sx={styles.validationErrorHint}>
                          Refine the prompt (e.g. ask for a longer time window or daily averages) and regenerate.
                        </Typography>
                      </Box>
                    )}
                    {!chartData && chartSvgLegacy && (
                      <Box
                        component="div"
                        sx={styles.chartPreviewSvg}
                        dangerouslySetInnerHTML={{ __html: chartSvgLegacy }}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <img src='/icons/chart-icon.svg' alt="" />
                    <Typography sx={styles.previewText}>
                      No visual yet
                    </Typography>
                    <Typography sx={styles.previewSubtext}>
                      Write your prompt to get started.
                    </Typography>
                  </>
                )}
            </Box>
          </Box>
        )

      case 'predict-widget':
        {
          const handleGeneratePrediction = async () => {
            setChartLoading(true)
            clearChartPreviewState()
            // The multi-turn delivery path occasionally fails when the agent
            // reconstructs the chunked payload into a malformed sourceChartData
            // (RunForecast then rejects it). That failure is non-deterministic,
            // so we auto-retry up to MAX_ATTEMPTS with a fresh conversation and
            // only surface the red error if every attempt fails. See
            // isTransientPredictionError for which failures are retried.
            const MAX_ATTEMPTS = 3
            try {
              const isElec = isElectricityChart(data?.chartData)
              const runOnce = () => requestPredictionFromWidget(data, {
                horizon: formData.horizon || 30,
                tariff: isElec ? (formData.tariff || 0.28) : null,
                seriesIndex: formData.seriesIndex ?? 0,
                context: {
                  tempDelta: formData.tempDelta,
                  occupancy: formData.occupancy,
                  baselineOccupancy: formData.baselineOccupancy,
                  plannedChanges: formData.plannedChanges,
                  closurePeriods: formData.closurePeriods,
                  customNotes: formData.customNotes,
                },
                onProgress: (progress) => {
                  setPredictionProgress(prev => {
                    const messages = prev?.messages ? [...prev.messages] : []
                    if (progress.text && !messages.includes(progress.text)) {
                      messages.push(progress.text)
                    }
                    return { ...progress, messages }
                  })
                  if (progress.turn) {
                    setPredictionTurns(prev => [...prev, progress.turn])
                  }
                },
              })

              let result
              let attemptsMade = 0
              for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
                attemptsMade = attempt
                result = await runOnce()
                const transient = !!result?.error && isTransientPredictionError(result.error)
                if (!transient || attempt === MAX_ATTEMPTS) break
                // Soft retry: clear the failed attempt's noisy turns + Error
                // status so the preview shows a calm "retrying" banner, then
                // brief backoff before the next fresh attempt.
                setPredictionProgress(null)
                setPredictionTurns([])
                setPredictionRetry({ attempt: attempt + 1, maxAttempts: MAX_ATTEMPTS })
                await new Promise((r) => setTimeout(r, 700))
              }

              setPredictionRetry(null)
              setPredictionProgress(null)
              if (result.turns?.length) setPredictionTurns(result.turns)
              if (result.conversationId) setConversationId(result.conversationId)
              if (result.runTrace) setChartRunTrace(result.runTrace)
              if (result.error) {
                const note = attemptsMade > 1 ? ` (Automatically retried ${attemptsMade} times.)` : ''
                setChartError(`${result.error}${note}`)
                if (attemptsMade > 1 && isTransientPredictionError(result.error)) {
                  setPredictionRetriesExhausted(true)
                }
              } else if (result.chartData) {
                setChartData(result.chartData)
                setTextAnswer(result.textAnswer ?? '')
              } else {
                setChartError('No prediction chart was generated.')
                if (result.textAnswer) setTextAnswer(result.textAnswer)
              }
            } catch (err) {
              setChartError(err?.message || 'Failed to generate prediction')
            } finally {
              setPredictionRetry(null)
              setChartLoading(false)
            }
          }

          const isElectricity = isElectricityChart(data?.chartData)
          // Source charts with more than one line need the user to choose which
          // series to forecast — RunForecast only handles one at a time. The
          // chosen index is passed to requestPredictionFromWidget and isolated
          // there. Single-series charts skip the picker entirely.
          const sourceSeries = (Array.isArray(data?.chartData?.datasets) ? data.chartData.datasets : [])
            .map((ds, index) => ({ index, label: ds?.label || `Series ${index + 1}` }))
          const isMultiSeries = sourceSeries.length > 1

          return (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
              {data?.chartData?.title && (
                <Typography sx={{ fontSize: '13px', color: '#757575' }}>
                  <strong>Source widget:</strong> {data.chartData.title}
                </Typography>
              )}

              {isMultiSeries && (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Typography sx={styles.label}>Select the Telemetry Data Source</Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {sourceSeries.map((opt) => {
                      const selectedIndex = Math.min(formData.seriesIndex ?? 0, sourceSeries.length - 1)
                      return (
                        <ToggleButton
                          key={opt.index}
                          value={opt.index}
                          selected={selectedIndex === opt.index}
                          onClick={() => setFormData(prev => ({ ...prev, seriesIndex: opt.index }))}
                          size="small"
                          sx={{
                            textTransform: 'none', fontSize: '12px', py: 0.5, px: 2,
                            border: '1px solid #E0E0E0', borderRadius: '8px !important',
                            color: '#757575', fontWeight: 500,
                            '&.Mui-selected': {
                              backgroundColor: '#FDF2F8', color: '#DF158C',
                              borderColor: '#DF158C', fontWeight: 600,
                            },
                            '&.Mui-selected:hover': { backgroundColor: '#FCE7F3' },
                          }}
                        >
                          {opt.label}
                        </ToggleButton>
                      )
                    })}
                  </Box>
                  <Typography sx={{ fontSize: '11px', color: '#9e9e9e' }}>
                    Forecasting runs on one source at a time — the highlighted source will be predicted.
                  </Typography>
                </Box>
              )}

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Typography sx={styles.label}>Prediction Horizon</Typography>
                <ToggleButtonGroup
                  value={formData.horizon || 30}
                  exclusive
                  onChange={(_, v) => { if (v) setFormData(prev => ({ ...prev, horizon: v })) }}
                  size="small"
                  sx={{
                    '& .MuiToggleButton-root': {
                      textTransform: 'none', fontSize: '12px', py: 0.5, px: 2,
                      borderColor: '#E0E0E0', color: '#757575', fontWeight: 500,
                    },
                    '& .Mui-selected': {
                      backgroundColor: '#FDF2F8 !important', color: '#DF158C !important',
                      borderColor: '#DF158C !important', fontWeight: 600,
                    },
                  }}
                >
                  <ToggleButton value={7}>7 days</ToggleButton>
                  <ToggleButton value={14}>14 days</ToggleButton>
                  <ToggleButton value={30}>30 days</ToggleButton>
                </ToggleButtonGroup>
              </Box>

              <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
                <Box sx={{ flex: 1, opacity: isElectricity ? 1 : 0.45 }}>
                  <Typography sx={styles.label}>Tariff Rate (€/kWh)</Typography>
                  <TextField
                    type="number"
                    size="small"
                    disabled={!isElectricity}
                    value={isElectricity ? (formData.tariff ?? 0.28) : ''}
                    onChange={(e) => setFormData(prev => ({ ...prev, tariff: parseFloat(e.target.value) || 0 }))}
                    inputProps={{ step: 0.01, min: 0 }}
                    placeholder={isElectricity ? '0.28' : '—'}
                    sx={{ ...styles.textField, width: '140px' }}
                  />
                  {!isElectricity && (
                    <Typography sx={{ fontSize: '11px', color: '#9e9e9e', mt: 0.5 }}>
                      Cost estimation available for electricity data only
                    </Typography>
                  )}
                </Box>
              </Box>

              <Accordion
                disableGutters
                elevation={0}
                sx={{
                  border: '1px solid #E0E0E0', borderRadius: '8px !important',
                  '&:before': { display: 'none' },
                  '&.Mui-expanded': { borderColor: '#DF158C' },
                }}
              >
                <AccordionSummary
                  expandIcon={<ExpandMoreIcon sx={{ fontSize: 18, color: '#757575' }} />}
                  sx={{ minHeight: 36, px: 1.5, '& .MuiAccordionSummary-content': { my: 0.5 } }}
                >
                  <TuneIcon sx={{ fontSize: 16, color: '#DF158C', mr: 1 }} />
                  <Typography sx={{ fontSize: '12px', fontWeight: 600, color: '#757575' }}>
                    Scenario Context
                  </Typography>
                </AccordionSummary>
                <AccordionDetails sx={{ px: 1.5, pt: 0, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 2 }}>

                  {detectChartCategory(data?.chartData) !== 'co2' && (
                    <Box>
                      <Typography sx={{ ...styles.label, mb: 0.5 }}>
                        Temperature Outlook: <strong>
                          {(formData.tempDelta ?? 0) === 0
                            ? 'Same as historical period'
                            : `${(formData.tempDelta > 0 ? '+' : '')}${formData.tempDelta}°C vs. historical avg`}
                        </strong>
                      </Typography>
                      <Slider
                        value={formData.tempDelta ?? 0}
                        onChange={(_, v) => setFormData(prev => ({ ...prev, tempDelta: v }))}
                        min={-15} max={15} step={1}
                        marks={[
                          { value: -10, label: '-10°C' },
                          { value: -5, label: '-5' },
                          { value: 0, label: '0' },
                          { value: 5, label: '+5' },
                          { value: 10, label: '+10°C' },
                        ]}
                        sx={{
                          color: '#DF158C', mx: 0.5,
                          '& .MuiSlider-markLabel': { fontSize: '10px', color: '#9e9e9e' },
                          '& .MuiSlider-thumb': { width: 14, height: 14 },
                        }}
                      />
                      <Typography sx={{ fontSize: '10px', color: '#9e9e9e', mt: 0.5 }}>
                        Negative = colder than historical period (cold snap). Positive = warmer (heatwave).
                      </Typography>
                    </Box>
                  )}

                  <Box>
                    <Typography sx={{ ...styles.label, mb: 0.5 }}>
                      Future Occupancy: <strong>{formData.occupancy ?? 100}%</strong>
                    </Typography>
                    <Slider
                      value={formData.occupancy ?? 100}
                      onChange={(_, v) => setFormData(prev => ({ ...prev, occupancy: v }))}
                      min={0} max={100} step={5}
                      marks={[
                        { value: 0, label: 'Closed' },
                        { value: 25, label: '25%' },
                        { value: 50, label: '50%' },
                        { value: 75, label: '75%' },
                        { value: 100, label: 'Full' },
                      ]}
                      sx={{
                        color: '#DF158C', mx: 0.5,
                        '& .MuiSlider-markLabel': { fontSize: '10px', color: '#9e9e9e' },
                        '& .MuiSlider-thumb': { width: 14, height: 14 },
                      }}
                    />
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                      <Typography sx={{ fontSize: '11px', color: '#757575', whiteSpace: 'nowrap' }}>
                        Historical data recorded at
                      </Typography>
                      <TextField
                        type="number"
                        size="small"
                        value={formData.baselineOccupancy ?? 100}
                        onChange={(e) => setFormData(prev => ({ ...prev, baselineOccupancy: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)) }))}
                        inputProps={{ min: 0, max: 100, step: 5 }}
                        sx={{ ...styles.textField, width: '64px', '& input': { textAlign: 'center', fontSize: '12px', py: '3px' } }}
                      />
                      <Typography sx={{ fontSize: '11px', color: '#757575' }}>% occupancy</Typography>
                    </Box>
                  </Box>

                  {(() => {
                    const CHANGES_BY_CATEGORY = {
                      electricity: ['New equipment / servers', 'Equipment decommissioned', 'Construction / renovation', 'Solar / renewables added', 'EV charging added'],
                      temperature: ['HVAC setpoint change', 'Insulation upgrade', 'Window replacement', 'Construction / renovation'],
                      co2: ['Ventilation changes', 'Occupancy policy change', 'Construction / renovation'],
                      general: [],
                    }
                    const CHANGE_FACTORS = ['Double (+100%)', '50% increase', '25% increase', 'No change', '25% decrease', '50% decrease', 'Remove entirely (-100%)', 'Custom']
                    const cat = detectChartCategory(data?.chartData)
                    const chipLabels = CHANGES_BY_CATEGORY[cat] || []
                    if (!chipLabels.length) return null
                    const changes = formData.plannedChanges || {}
                    return (
                      <Box>
                        <Typography sx={{ ...styles.label, mb: 0.5 }}>Planned Changes</Typography>
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                            {chipLabels.map((label) => {
                              const selected = label in changes
                              return (
                                <Chip
                                  key={label}
                                  label={label}
                                  size="small"
                                  onClick={() => {
                                    setFormData(prev => {
                                      const next = { ...(prev.plannedChanges || {}) }
                                      if (selected) { delete next[label] } else { next[label] = { currentShare: '', changeFactor: '', customDelta: '', timing: '' } }
                                      return { ...prev, plannedChanges: next }
                                    })
                                  }}
                                  sx={{
                                    fontSize: '11px', fontWeight: selected ? 600 : 500, cursor: 'pointer',
                                    backgroundColor: selected ? '#FDF2F8' : 'transparent',
                                    color: selected ? '#DF158C' : '#757575',
                                    border: `1px solid ${selected ? '#DF158C' : '#E0E0E0'}`,
                                    '&:hover': { backgroundColor: '#FDF2F8' },
                                  }}
                                />
                              )
                            })}
                          </Box>
                          {chipLabels.map((label) => {
                            const detail = changes[label]
                            if (!detail) return null
                            return (
                              <Collapse key={`detail-${label}`} in={true}>
                                <Box sx={{ ml: 1, mt: 0.5, mb: 0.5, pl: 1.5, borderLeft: '2px solid #DF158C', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                                  <Typography sx={{ fontSize: '11px', fontWeight: 600, color: '#DF158C' }}>{label}</Typography>
                                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                                    <Box>
                                      <Typography sx={{ fontSize: '10px', color: '#9e9e9e' }}>Current share of total load (%)</Typography>
                                      <TextField
                                        type="number" size="small" placeholder="e.g. 10"
                                        value={detail.currentShare ?? ''}
                                        onChange={(e) => setFormData(prev => {
                                          const next = { ...(prev.plannedChanges || {}) }
                                          next[label] = { ...next[label], currentShare: e.target.value }
                                          return { ...prev, plannedChanges: next }
                                        })}
                                        inputProps={{ min: 0, max: 100 }}
                                        sx={{ ...styles.textField, width: '80px', '& input': { fontSize: '11px', py: '3px' } }}
                                      />
                                    </Box>
                                    <Box>
                                      <Typography sx={{ fontSize: '10px', color: '#9e9e9e' }}>Change factor</Typography>
                                      <Select
                                        size="small"
                                        value={detail.changeFactor || ''}
                                        onChange={(e) => setFormData(prev => {
                                          const next = { ...(prev.plannedChanges || {}) }
                                          next[label] = { ...next[label], changeFactor: e.target.value, customDelta: '' }
                                          return { ...prev, plannedChanges: next }
                                        })}
                                        displayEmpty
                                        sx={{ fontSize: '11px', minWidth: 140, height: 28, '& .MuiSelect-select': { py: '3px' } }}
                                      >
                                        <MenuItem value="" sx={{ fontSize: '11px' }}><em>Select...</em></MenuItem>
                                        {CHANGE_FACTORS.map(f => <MenuItem key={f} value={f} sx={{ fontSize: '11px' }}>{f}</MenuItem>)}
                                      </Select>
                                    </Box>
                                    {detail.changeFactor === 'Custom' && (
                                      <Box>
                                        <Typography sx={{ fontSize: '10px', color: '#9e9e9e' }}>Custom (+/- %)</Typography>
                                        <TextField
                                          size="small" placeholder="e.g. +35"
                                          value={detail.customDelta ?? ''}
                                          onChange={(e) => setFormData(prev => {
                                            const next = { ...(prev.plannedChanges || {}) }
                                            next[label] = { ...next[label], customDelta: e.target.value }
                                            return { ...prev, plannedChanges: next }
                                          })}
                                          sx={{ ...styles.textField, width: '80px', '& input': { fontSize: '11px', py: '3px' } }}
                                        />
                                      </Box>
                                    )}
                                    <Box>
                                      <Typography sx={{ fontSize: '10px', color: '#9e9e9e' }}>When</Typography>
                                      <TextField
                                        size="small" placeholder="e.g. From week 2"
                                        value={detail.timing ?? ''}
                                        onChange={(e) => setFormData(prev => {
                                          const next = { ...(prev.plannedChanges || {}) }
                                          next[label] = { ...next[label], timing: e.target.value }
                                          return { ...prev, plannedChanges: next }
                                        })}
                                        sx={{ ...styles.textField, width: '120px', '& input': { fontSize: '11px', py: '3px' } }}
                                      />
                                    </Box>
                                  </Box>
                                </Box>
                              </Collapse>
                            )
                          })}
                        </Box>
                      </Box>
                    )
                  })()}

                  <Box>
                    <Typography sx={{ ...styles.label, mb: 0.5 }}>Closure Periods</Typography>
                    <TextField
                      size="small"
                      placeholder="e.g. Dec 23 - Jan 2, Aug 1-15"
                      value={formData.closurePeriods || ''}
                      onChange={(e) => setFormData(prev => ({ ...prev, closurePeriods: e.target.value }))}
                      sx={{ ...styles.textField, width: '100%' }}
                    />
                  </Box>

                  <Box>
                    <Typography sx={{ ...styles.label, mb: 0.5 }}>Custom Notes</Typography>
                    <TextField
                      size="small"
                      multiline
                      minRows={2}
                      maxRows={4}
                      placeholder="Any additional context for the prediction..."
                      value={formData.customNotes || ''}
                      onChange={(e) => setFormData(prev => ({ ...prev, customNotes: e.target.value }))}
                      sx={{ ...styles.textField, width: '100%' }}
                    />
                  </Box>

                </AccordionDetails>
              </Accordion>

              <Box sx={{ display: 'flex', justifyContent: 'flex-start' }}>
                <IconButton
                  size="small"
                  onClick={handleGeneratePrediction}
                  disabled={chartLoading}
                  sx={styles.sendButton}
                >
                  {chartLoading
                    ? <CircularProgress size={18} sx={{ color: 'inherit' }} />
                    : <SendIcon fontSize="small" />
                  }
                </IconButton>
                <Typography sx={{ fontSize: '12px', color: '#757575', ml: 1, alignSelf: 'center' }}>
                  Generate prediction
                </Typography>
              </Box>

              <Box sx={{
                ...styles.previewBox,
                ...(hasPreviewContent && !chartLoading ? styles.previewBoxFilled : styles.previewBoxEmpty)
              }}>
                {chartLoading ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, width: '100%' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.5 }}>
                      <CircularProgress size={20} sx={{ color: '#DF158C', flexShrink: 0 }} />
                      <Typography sx={{ fontSize: '12px', color: '#757575', fontWeight: 500 }}>
                        {predictionProgress?.status || 'Generating prediction...'}
                        {predictionProgress?.totalSteps > 1 &&
                          ` (Step ${predictionProgress.step}/${predictionProgress.totalSteps})`}
                      </Typography>
                    </Box>
                    {predictionRetry && (
                      <Box sx={{
                        display: 'flex', alignItems: 'center', gap: 1,
                        px: 1.25, py: 0.75, borderRadius: '6px',
                        backgroundColor: '#FFF8E1', border: '1px solid #FFE082',
                      }}>
                        <Typography sx={{ fontSize: '11.5px', color: '#8A6D00', lineHeight: 1.4 }}>
                          That attempt did not return a chart — retrying automatically (attempt {predictionRetry.attempt} of {predictionRetry.maxAttempts})…
                        </Typography>
                      </Box>
                    )}
                    {predictionTurns.length > 0 && (
                      <Box sx={{ ...styles.historyContainer, maxHeight: 220 }}>
                        {predictionTurns.map((turn, i) =>
                          turn.role === 'user' ? (
                            <Box key={i} sx={{ ...styles.historyBubbleUser, fontSize: '12px', py: '6px', px: '10px' }}>{turn.content}</Box>
                          ) : (
                            <Box key={i} sx={{ ...styles.historyBubbleAssistant, fontSize: '12px', py: '6px', px: '10px' }}>
                              <ReactMarkdown>{turn.content}</ReactMarkdown>
                            </Box>
                          )
                        )}
                      </Box>
                    )}
                  </Box>
                ) : chartError ? (
                  <>
                    {predictionTurns.length > 0 && (
                      <Box sx={{ ...styles.historyContainer, maxHeight: 200, mb: 1.5 }}>
                        {predictionTurns.map((turn, i) =>
                          turn.role === 'user' ? (
                            <Box key={i} sx={{ ...styles.historyBubbleUser, fontSize: '12px', py: '6px', px: '10px' }}>{turn.content}</Box>
                          ) : (
                            <Box key={i} sx={{ ...styles.historyBubbleAssistant, fontSize: '12px', py: '6px', px: '10px' }}>
                              <ReactMarkdown>{turn.content}</ReactMarkdown>
                            </Box>
                          )
                        )}
                      </Box>
                    )}
                    <Typography sx={{ ...styles.previewText, color: '#c62828' }}>{chartError}</Typography>
                    {predictionRetriesExhausted && (
                      <Box sx={{
                        mt: 1.5, px: 1.5, py: 1.25, borderRadius: '8px', textAlign: 'left',
                        backgroundColor: '#FFF8E1', border: '1px solid #FFE082',
                      }}>
                        <Typography sx={{ fontSize: '12px', color: '#8A6D00', fontWeight: 600, mb: 0.5 }}>
                          Try adjusting the scenario context
                        </Typography>
                        <Typography sx={{ fontSize: '11.5px', color: '#8A6D00', lineHeight: 1.5 }}>
                          This is usually intermittent, so generating again often works. If it keeps failing, simplify the <strong>Scenario Context</strong> above — shorter <strong>Closure Periods</strong> and <strong>Custom Notes</strong> make the request smaller and more reliable.
                        </Typography>
                      </Box>
                    )}
                  </>
                ) : hasPreviewContent ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, width: '100%' }}>
                    {chartData && <WidgetChartRenderer chartData={chartData} height={200} />}
                    {chartData && chartValidation && chartValidation.valid === false && chartValidation.errors.length > 0 && (
                      <Box sx={styles.validationErrorBlock}>
                        <Typography sx={styles.validationErrorTitle}>
                          This prediction cannot be saved:
                        </Typography>
                        <Box component="ul" sx={styles.validationErrorList}>
                          {chartValidation.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </Box>
                        <Typography sx={styles.validationErrorHint}>
                          Try a longer historical window or a different prediction horizon, then regenerate.
                        </Typography>
                      </Box>
                    )}
                    {predictionTurns.length > 0 && (
                      <Box sx={{ ...styles.historyContainer, maxHeight: 250 }}>
                        {predictionTurns.map((turn, i) =>
                          turn.role === 'user' ? (
                            <Box key={i} sx={{ ...styles.historyBubbleUser, fontSize: '12px', py: '6px', px: '10px' }}>{turn.content}</Box>
                          ) : (
                            <Box key={i} sx={{ ...styles.historyBubbleAssistant, fontSize: '12px', py: '6px', px: '10px' }}>
                              <ReactMarkdown>{turn.content}</ReactMarkdown>
                            </Box>
                          )
                        )}
                      </Box>
                    )}
                    {!predictionTurns.length && textAnswer && (
                      <Typography sx={styles.textAnswerBlock}>{textAnswer}</Typography>
                    )}
                  </Box>
                ) : (
                  <>
                    <img src='/icons/chart-icon.svg' alt="" />
                    <Typography sx={styles.previewText}>No prediction yet</Typography>
                    <Typography sx={styles.previewSubtext}>Configure options and click generate.</Typography>
                  </>
                )}
              </Box>

              {chartData && (
                <FormControl>
                  <Typography sx={{ ...styles.label, mb: 0.5 }}>Save as</Typography>
                  <RadioGroup
                    value={formData.saveMode || 'new'}
                    onChange={(e) => setFormData(prev => ({ ...prev, saveMode: e.target.value }))}
                    row
                  >
                    <FormControlLabel value="new" control={<Radio size="small" sx={{ '&.Mui-checked': { color: '#DF158C' } }} />} label={<Typography sx={{ fontSize: '13px' }}>New widget</Typography>} />
                    <FormControlLabel value="replace" control={<Radio size="small" sx={{ '&.Mui-checked': { color: '#DF158C' } }} />} label={<Typography sx={{ fontSize: '13px' }}>Replace source widget</Typography>} />
                  </RadioGroup>
                </FormControl>
              )}
            </Box>
          )
        }

      case 'widget-history': {
        // Phase 1 banner inputs — all read directly from the saved widget
        // and the loaded conversation metadata; no new fields are persisted.
        const startedAtMs = historyMeta.startedAt?.getTime?.()
        const lastAtMs = historyMeta.lastAt?.getTime?.()
        const elapsedMs = (typeof startedAtMs === 'number' && typeof lastAtMs === 'number' && lastAtMs >= startedAtMs)
          ? lastAtMs - startedAtMs
          : 0
        const elapsedLabel = formatElapsedMs(elapsedMs)
        const teamName = data?.teamName || null
        const conversationIdShort = data?.conversationId || null
        const isPrediction = teamName === CHART_TEAM_PREDICTIVE || !!data?.predictionConfig
        const horizon = data?.predictionConfig?.horizon
        const tariff = data?.predictionConfig?.tariff
        const tariffApplies = isPrediction && tariff != null && isElectricityChart(data?.chartData)
        const showHeaderBanner = Boolean(
          teamName || conversationIdShort || historyMeta.startedAt || historyMeta.lastAt ||
          historyMeta.turnCount > 0 || elapsedLabel || isPrediction
        )
        // Find the index of the final assistant message so the "Show
        // structured reply" expander only renders on that single bubble.
        const finalAssistantIndex = (() => {
          for (let i = historyMessages.length - 1; i >= 0; i--) {
            if (historyMessages[i].role === 'assistant' && historyMessages[i].isLastAssistant) return i
          }
          return -1
        })()
        const finalAssistantMsg = finalAssistantIndex >= 0 ? historyMessages[finalAssistantIndex] : null
        const finalAssistantPretty = finalAssistantMsg ? prettyReply(finalAssistantMsg.rawResponse) : null
        // Phase 2: bullets for the "Show execution details" expander. Pulled
        // straight from the persisted runTrace on the widget. Legacy widgets
        // without a runTrace return an empty array and the row is hidden.
        const executionDetailsBullets = formatRunTraceBullets(data?.runTrace)

        return (
          <Box>
            {data?.prompt && (
              <Typography sx={{ fontSize: '13px', color: '#757575', mb: 1 }}>
                <strong>Original prompt:</strong> {data.prompt}
              </Typography>
            )}
            {showHeaderBanner && (
              <Box sx={styles.historyHeader}>
                <Box sx={styles.historyHeaderRow}>
                  {teamName && (
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Team</Typography>
                      <Typography component="span" sx={styles.historyHeaderValue}>{teamName}</Typography>
                    </Box>
                  )}
                  {historyMeta.turnCount > 0 && (
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Turns</Typography>
                      <Typography component="span" sx={styles.historyHeaderValue}>{historyMeta.turnCount}</Typography>
                    </Box>
                  )}
                  {elapsedLabel && (
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Elapsed</Typography>
                      <Typography component="span" sx={styles.historyHeaderValue}>{elapsedLabel}</Typography>
                    </Box>
                  )}
                  {historyMeta.startedAt && (
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Started</Typography>
                      <Typography component="span" sx={styles.historyHeaderValue}>{formatDateTime(historyMeta.startedAt)}</Typography>
                    </Box>
                  )}
                  {historyMeta.lastAt && historyMeta.lastAt.getTime() !== historyMeta.startedAt?.getTime() && (
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Last message</Typography>
                      <Typography component="span" sx={styles.historyHeaderValue}>{formatDateTime(historyMeta.lastAt)}</Typography>
                    </Box>
                  )}
                </Box>
                {conversationIdShort && (
                  <Box sx={styles.historyHeaderRow}>
                    <Box sx={styles.historyHeaderItem}>
                      <Typography component="span" sx={styles.historyHeaderKey}>Conversation</Typography>
                      <Typography component="span" sx={styles.historyHeaderId}>{conversationIdShort}</Typography>
                    </Box>
                  </Box>
                )}
                {isPrediction && (horizon || tariffApplies) && (
                  <Box sx={styles.historyHeaderRow}>
                    {horizon && (
                      <Box sx={styles.historyHeaderItem}>
                        <Typography component="span" sx={styles.historyHeaderKey}>Horizon</Typography>
                        <Typography component="span" sx={styles.historyHeaderValue}>{horizon} days</Typography>
                      </Box>
                    )}
                    {tariffApplies && (
                      <Box sx={styles.historyHeaderItem}>
                        <Typography component="span" sx={styles.historyHeaderKey}>Tariff</Typography>
                        <Typography component="span" sx={styles.historyHeaderValue}>€{Number(tariff).toFixed(2)} /kWh</Typography>
                      </Box>
                    )}
                  </Box>
                )}
                {executionDetailsBullets.length > 0 && (
                  <Box sx={styles.historyHeaderReplyRow}>
                    <Box
                      role="button"
                      tabIndex={0}
                      sx={styles.structuredReplyToggle}
                      onClick={() => setShowExecutionDetails(v => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setShowExecutionDetails(v => !v)
                        }
                      }}
                    >
                      {showExecutionDetails ? '▼ Hide execution details' : '▶ Show execution details'}
                    </Box>
                    <Collapse in={showExecutionDetails} unmountOnExit sx={{ width: '100%' }}>
                      <Box sx={styles.executionDetailsList}>
                        {executionDetailsBullets.map((b, i) => (
                          <Box key={i} sx={styles.executionDetailsItem}>
                            <Typography component="span" sx={styles.executionDetailsKey}>{b.label}</Typography>
                            <Typography component="span" sx={styles.executionDetailsValue}>{b.value}</Typography>
                          </Box>
                        ))}
                      </Box>
                    </Collapse>
                  </Box>
                )}
                {finalAssistantPretty && (
                  <Box sx={styles.historyHeaderReplyRow}>
                    <Box
                      role="button"
                      tabIndex={0}
                      sx={styles.structuredReplyToggle}
                      onClick={() => setShowStructuredReply(v => !v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setShowStructuredReply(v => !v)
                        }
                      }}
                    >
                      {showStructuredReply ? '▼ Hide structured reply' : '▶ Show structured reply'}
                    </Box>
                    <Collapse in={showStructuredReply} unmountOnExit sx={{ width: '100%' }}>
                      <Box sx={styles.structuredReplyBox}>{finalAssistantPretty}</Box>
                    </Collapse>
                  </Box>
                )}
              </Box>
            )}
            {historyLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
                <CircularProgress size={28} sx={{ color: '#DF158C' }} />
              </Box>
            ) : historyError ? (
              <Box sx={styles.historyEmpty}>
                <Typography sx={{ fontSize: '14px', color: '#c62828' }}>{historyError}</Typography>
              </Box>
            ) : historyMessages.length === 0 ? (
              <Box sx={styles.historyEmpty}>
                <Typography sx={{ fontSize: '14px' }}>No conversation history available.</Typography>
                <Typography sx={{ fontSize: '12px', mt: 1 }}>
                  {data?.conversationId ? 'The conversation could not be loaded.' : 'This widget has no linked conversation.'}
                </Typography>
              </Box>
            ) : (
              <Box sx={styles.historyContainer}>
                {historyMessages.map((msg, i) => {
                  const ts = msg.timestamp ? formatDateTime(msg.timestamp) : ''
                  const isUser = msg.role === 'user'
                  const roleLabel = isUser ? 'User' : 'Assistant'
                  const stepText = msg.stepNumber
                    ? (msg.descriptor ? `Step ${msg.stepNumber} · ${roleLabel} · ${msg.descriptor}` : `Step ${msg.stepNumber} · ${roleLabel}`)
                    : roleLabel
                  return (
                    <Box
                      key={i}
                      sx={{
                        alignSelf: isUser ? 'flex-end' : 'flex-start',
                        maxWidth: isUser ? '80%' : '100%',
                        width: !isUser ? '100%' : 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isUser ? 'flex-end' : 'flex-start',
                        gap: 1,
                      }}
                    >
                      <Box sx={{ ...styles.stepLabel, alignSelf: isUser ? 'flex-end' : 'flex-start' }}>
                        <Box component="span" sx={styles.stepLabelDot} />
                        <span>{stepText}</span>
                      </Box>
                      {isUser ? (
                        <Box sx={{ ...styles.historyBubbleUser, alignSelf: 'stretch', maxWidth: 'none' }}>
                          {msg.content}
                        </Box>
                      ) : (
                        <>
                          {msg.chartData && (
                            <Box
                              sx={{
                                width: '100%',
                                border: '1px solid #E0E0E0',
                                borderRadius: '8px',
                                padding: '12px',
                                backgroundColor: '#fff',
                              }}
                            >
                              <WidgetChartRenderer chartData={msg.chartData} height={280} />
                            </Box>
                          )}
                          {msg.content && (
                            <Box sx={{ ...styles.historyBubbleAssistant, alignSelf: 'stretch', maxWidth: 'none' }}>
                              <ReactMarkdown>{msg.content}</ReactMarkdown>
                            </Box>
                          )}
                        </>
                      )}
                      {ts && (
                        <Typography sx={{ fontSize: '11px', color: '#9e9e9e', mt: 0.5, px: 0.5 }}>
                          {ts}
                        </Typography>
                      )}
                    </Box>
                  )
                })}
              </Box>
            )}
          </Box>
        )
      }

      default:
        return null
    }
  }

  if (!dialogType || !config.title) {
    return null
  }

  return (
    <>
      <Dialog open={open} onClose={handleClose} maxWidth={config.maxWidth} fullWidth>
        <DialogTitle sx={styles.title}>
          {dialogType === 'delete' ? `Delete ${data?.entityType || 'Item'}` : config.title}
          <IconButton onClick={handleClose} size="small">
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={styles.content}>
          {renderContent()}
        </DialogContent>

        <DialogActions>
          <ActionButton
            onClick={handleClose}
            label={config.readOnly ? 'Close' : 'Cancel'}
            className="cancel-button"
          />
          {!config.readOnly && (
            <ActionButton
              onClick={handleSubmit}
              label={submitting ? 'Saving...' : config.submitLabel}
              className={config.isDanger ? 'delete-button' : 'apply-button'}
              disabled={isSubmitDisabled()}
            />
          )}
        </DialogActions>
      </Dialog>
      <DataViewerModal open={dataViewerOpen} onClose={() => setDataViewerOpen(false)} />
    </>
  )
}

export default AiaDialog;
