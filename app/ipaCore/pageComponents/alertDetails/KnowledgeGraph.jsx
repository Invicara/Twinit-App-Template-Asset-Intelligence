import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Alert, Box, CircularProgress, Typography } from '@mui/material'
import { IafProj, IafDataSource } from '@dtplatform/platform-api'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'

import WidgetChartRenderer from '../../components/WidgetChartRenderer'
import {
  CHART_TEAM_TELEMETRY,
  requestChartFromPrompt,
} from '../AiaDashboard/widgetChartService'
import {
  asDisplayString,
  asIdString,
  BMS_POINTS_TELEMETRY_USER_TYPE,
  loadBmsTelemetryPointItemById,
  loadNamedUserCollectionRelated,
  loadReadingsForPointKeys,
  loadTailReadingsForPointKeys,
  loadTelemetryReadingRowById,
  normalizeCtxNamespaces,
} from '../../../services/bmsEquipmentData'
import {
  BMS_TELEMETRY_CHART_WINDOW_MS,
  buildSensorTelemetryStatusBanner,
  canonicalBmsAlertId,
  computeTemperatureZoneBandForTelemetryPoint,
  findBmsPointRowInList,
  mergeTelemetryPointWithBmsCollectionRow,
  pointLabel,
  pointRowId,
  readingNumericValForChart,
  readingTsMillis,
} from '../../../services/bmsKnowledgeGraphModel'
import {
  loadBmsTelemetryKnowledgeGraphSectionsWithCache,
  invalidateKnowledgeGraphTelemetryCache,
} from '../../../services/bmsTelemetryKnowledgeGraphCache'
import BmsCytoscapeGraph from './BmsCytoscapeGraph'
import AlertDetailBreadcrumbBar from './AlertDetailBreadcrumbBar'
import KgOpenTicketsPanel from './KgOpenTicketsPanel'
import CreateTicketDialog from '../tickets/CreateTicketDialog'
import EmptyStateCard from '../../components/EmptyStateCard'
import {
  readSelectedAlert,
  SELECTED_ALERT_CHANGED_EVENT,
  KG_TICKET_DIALOG_OPENED_EVENT,
  KG_VIEW_TICKET_EVENT,
  navigateToAllAlerts,
  persistSelectedAlert,
  parseTicketIdFromLocationHash,
  stripTicketQueryFromLocationHash,
} from '../../../services/selectedAlertNavigation'
import { findOpenTicketRowsForAlert, getTickets, getAlertItemIdCandidates } from '../../../services/ticketService'
import { getAlerts } from '../utils/AIServices/AlertService'

const SKYSPARK_MAIN_SYNC = { _userType: 'skyspark_sync', _name: 'skyspark SYNC' }
const BMS_FIRST_SYNC = { _userType: 'bms_first_sync', _name: 'Initial telemetry sync' }

/** Run after paint so huge `JSON.stringify` debug dumps do not block showing the graph. */
function deferHeavyWork(fn) {
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(() => fn(), { timeout: 2500 })
  } else {
    setTimeout(fn, 0)
  }
}

/** Stable fallback so child graphs do not see a new `[]` reference every parent render (Cytoscape was destroy/recreated every frame). */
const EMPTY_KG_LIST = []

/** Match a stored/local alert row to the current platform list (handles `_id` / `id` shape differences). */
function findPlatformAlertMatch(storedAlert, platformAlerts) {
  if (!storedAlert || typeof storedAlert !== 'object' || !Array.isArray(platformAlerts)) return null
  const storedIds = new Set(getAlertItemIdCandidates(storedAlert))
  const storedCanon = canonicalBmsAlertId(storedAlert)
  for (const row of platformAlerts) {
    if (!row || typeof row !== 'object') continue
    if (storedCanon && canonicalBmsAlertId(row) === storedCanon) return row
    for (const id of getAlertItemIdCandidates(row)) {
      if (storedIds.has(id)) return row
    }
  }
  return null
}

function KgAlertSelectionEmptyState({ variant, onGoToAllAlerts }) {
  const isStale = variant === 'stale'
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 1,
        minHeight: { xs: 360, sm: 480 },
        py: 4,
        px: 2,
      }}
    >
      <EmptyStateCard
        title={isStale ? 'Alert unavailable' : 'No alert selected'}
        lines={
          isStale
            ? [
                'This alert may have been cleared or is no longer in the system.',
                'Select a current alert from the All Alerts page to view its knowledge graph.',
              ]
            : [
                'The knowledge graph shows equipment, sensors, and rules for a specific alert.',
                'Open an Alert from the Homepage or All Alerts page.',
              ]
        }
        iconClassName={isStale ? 'fas fa-exclamation-triangle' : 'fas fa-bell'}
        iconSx={{ color: isStale ? '#ed6c02' : '#9e9e9e', fontSize: 28 }}
        actionLabel="Go to All Alerts"
        onAction={onGoToAllAlerts}
        containerSx={{ maxWidth: 480, bgcolor: '#fff' }}
      />
    </Box>
  )
}

/** Newest rows per sensor for center merge + line chart (matches `loadTailReadingsForPointKeys` default). */
const KG_CENTER_READINGS_TAIL = 4000

/**
 * If merged list readings already yield a dense 7d chart, skip a second identical tail fetch for the chart panel.
 */
const KG_CHART_SKIP_TAIL_FETCH_MIN_ROWS = 16

function readingRowDedupeKey(r) {
  if (r?._id != null && String(r._id).trim()) return `id:${String(r._id).trim()}`
  const md = r?._tsMetadata || {}
  const tel = md._telItemId != null ? String(md._telItemId).trim() : ''
  const src = md._sourceId != null ? String(md._sourceId).trim() : ''
  const ts = r?._ts != null ? String(r._ts).trim() : ''
  return `row:${tel}|${src}|${ts}`
}

/** Same point match as center-context / ItemService filters so chart rows align with graph readings. */
function filterReadingsForTelemetryPointRow(pointRow, rows) {
  if (!pointRow || typeof pointRow !== 'object' || !rows?.length) return []
  const mongoId = pointRow._id != null ? String(pointRow._id).trim() : ''
  const haystack = (pointRowId(pointRow) || '').trim()
  const pointIdSet = new Set([mongoId].filter(Boolean))
  const pointSourceIdSet = new Set([haystack].filter(Boolean))
  return rows.filter((r) => {
    const md = r?._tsMetadata || {}
    const tel = md._telItemId != null ? String(md._telItemId).trim() : ''
    const src = md._sourceId != null ? String(md._sourceId).trim() : ''
    return (tel && pointIdSet.has(tel)) || (src && pointSourceIdSet.has(src))
  })
}

function mergeReadingRowLists(a, b) {
  const m = new Map()
  for (const r of a || []) m.set(readingRowDedupeKey(r), r)
  for (const r of b || []) m.set(readingRowDedupeKey(r), r)
  return [...m.values()]
}

function itemLabel(it) {
  if (!it || typeof it !== 'object') return String(it)
  const candidates = [
    asDisplayString(it.name),
    asDisplayString(it.dis),
    asDisplayString(it.componentId),
    asDisplayString(it.navName),
    asDisplayString(it.id?.display),
    asDisplayString(it.id?.val),
    asDisplayString(it._id),
  ].filter(Boolean)
  return candidates[0] || '(no name)'
}

function listItemKey(it, index) {
  const id = it?._id ?? it?._userItemId ?? it?.id
  const fromObj = id && typeof id === 'object' ? asDisplayString(id.val) || asDisplayString(id.display) : ''
  const raw = fromObj || (id != null && typeof id !== 'object' ? String(id) : '')
  return raw || `row-${index}`
}

function pickOrchestrator(list, { _userType, _name }) {
  return list.find((o) => o._userType === _userType && o._name === _name) ?? null
}

function normalizeOrchRun(res) {
  if (Array.isArray(res)) return res[0] ?? null
  return res ?? null
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function waitForOrchRun(runId, ctx, { intervalMs = 3000, maxWaitMs = 180000 } = {}) {
  const runIdStr = asIdString(runId) || (runId != null ? String(runId) : '')
  if (!runIdStr) throw new Error('Orchestrator run id missing')
  const deadline = Date.now() + maxWaitMs
  while (Date.now() < deadline) {
    const raw = await IafDataSource.getOrchRunStatus(runIdStr, ctx)
    const run = normalizeOrchRun(raw)
    if (!run) {
      throw new Error('No orchestrator run status returned')
    }
    const top = run._status
    const steps = run.orchrunsteps || []

    if (top === 'ERROR') {
      const detail = steps.map((s) => s._statusmsg || s.step_run_message).filter(Boolean).join('; ')
      throw new Error(detail || 'Orchestrator run failed')
    }

    const stepErr = steps.find((s) => s._status === 'ERROR')
    if (stepErr) {
      throw new Error(stepErr._statusmsg || stepErr.step_run_message || 'Orchestrator step failed')
    }

    if (top === 'COMPLETED' || top === 'SUCCESS') {
      return run
    }

    const pending = steps.some((s) => s._status === 'QUEUED' || s._status === 'RUNNING')
    if (!pending && steps.length > 0) {
      const allOk = steps.every(
        (s) => s._status === 'COMPLETED' || s._status === 'DONE' || s._status === 'SUCCESS'
      )
      if (allOk) return run
    }

    await sleep(intervalMs)
  }
  throw new Error('Sync timed out — check orchestrator runs in the platform')
}

async function runDatasourceStyleOrch(orch, ctx) {
  const orchId = asIdString(orch?.id)
  if (!orchId) throw new Error('Orchestrator id missing')
  const result = await IafDataSource.runOrchestrator(orchId, { orchestratorId: orchId }, ctx)
  if (result && result.id != null && String(result.id)) {
    await waitForOrchRun(result.id, ctx)
  }
  return result
}

function safePrettyJson(data, label) {
  try {
    return JSON.stringify(data, null, 2)
  } catch (e) {
    return `// ${label}: could not stringify (${e?.message || String(e)})`
  }
}

const preJsonStyle = {
  margin: '0.5rem 0 0',
  padding: '0.75rem',
  maxHeight: 'min(70vh, 720px)',
  overflow: 'auto',
  fontSize: 12,
  lineHeight: 1.45,
  background: '#f5f5f5',
  border: '1px solid #e0e0e0',
  borderRadius: 4,
  whiteSpace: 'pre',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
}

/** Build Nivo-style line `_chartData` from raw reading rows (numeric values only). */
function buildWeekLineChartFromReadings(pointRow, readingsRows) {
  const end = Date.now()
  const start = end - BMS_TELEMETRY_CHART_WINDOW_MS
  const rows = (readingsRows || [])
    .map((r) => ({ t: readingTsMillis(r), y: readingNumericValForChart(r) }))
    .filter((x) => x.t >= start && x.t <= end && x.y !== null)
    .sort((a, b) => a.t - b.t)
  if (!rows.length) return null
  const labels = rows.map((x) => new Date(x.t).toISOString())
  const data = rows.map((x) => x.y)
  const unit = pointRow?.unit != null ? String(pointRow.unit).trim() : ''
  const name = pointLabel(pointRow)
  return {
    type: 'line',
    title: name,
    subtitle: 'Recent readings',
    labels,
    datasets: [{ label: unit ? `Value (${unit})` : 'Value', data }],
    xLabel: 'Time',
    yLabel: unit || 'Value',
  }
}

/**
 * Short prompt for Chart Widget Team (Telemetry) — many setups cap prompts (~200 words).
 * Keeps fixed wording minimal; IDs carry the real context.
 */
function buildSensorHistoryChartPrompt(pointRow, collectionScopeId) {
  const rawLabel = pointLabel(pointRow)
  const label = rawLabel.length > 120 ? `${rawLabel.slice(0, 117)}...` : rawLabel
  const mongoId = pointRow?._id != null ? String(pointRow._id) : ''
  const haystackId = pointRowId(pointRow)
  const unit = pointRow?.unit != null ? String(pointRow.unit).trim() : ''
  const coll = collectionScopeId ? String(collectionScopeId) : ''

  const collLine = coll
    ? `collectionId=${coll}`
    : `collection: resolve ${BMS_POINTS_TELEMETRY_USER_TYPE} NamedTelemetryCollection`

  return [
    'BMS line chart from recent readings: time (x) vs numeric value (y). Use your ItemService readings tools.',
    'Do not mention a fixed window like "7 days" unless your tool output proves it. If tools return no rows, one short neutral line only (e.g. readings not returned for this sensor).',
    collLine,
    `filter _tsMetadata._telItemId="${mongoId}" and/or _sourceId="${haystackId}"`,
    `sensor: ${label}${unit ? `, unit ${unit}` : ''}`,
    'Output: ```json with "_chartData" type line, labels[], datasets[{label,data}], xLabel/yLabel. If no data, one short sentence only.',
  ].join('\n')
}

const READINGS_FETCH_TIMEOUT_MS = 90000
const CHART_AGENT_REQUEST_TIMEOUT_MS = 120000

async function withTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(
      () => rej(new Error(`${label || 'Operation'} timed out after ${Math.round(ms / 1000)}s.`)),
      ms
    )
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timer)
  }
}

function KnowledgeGraph() {
  const appCtx = useContext(AppContext)
  const [sections, setSections] = useState(null)
  const [loadMeta, setLoadMeta] = useState({ fromCache: false })
  const [syncError, setSyncError] = useState(null)
  const [syncOk, setSyncOk] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [loadingAllReadings, setLoadingAllReadings] = useState(false)
  const [loadingAllPoints, setLoadingAllPoints] = useState(false)
  const [focusedCenterReadings, setFocusedCenterReadings] = useState([])
  const [loadingFocusedCenterReadings, setLoadingFocusedCenterReadings] = useState(false)
  const cancelledRef = useRef(false)
  const centerReadingsReqRef = useRef(0)
  const kgPageRootRef = useRef(null)
  const [breadcrumbHostEl, setBreadcrumbHostEl] = useState(null)
  const [selectedAlert, setSelectedAlert] = useState(() => readSelectedAlert())
  /** For zone bands: borrow tuning/meta from another alert with same `ruleRef` + equipment when the open alert has none. */
  const [platformAlerts, setPlatformAlerts] = useState(EMPTY_KG_LIST)
  const [platformAlertsLoaded, setPlatformAlertsLoaded] = useState(false)

  const [kgAllTickets, setKgAllTickets] = useState(EMPTY_KG_LIST)
  const [kgTicketsLoading, setKgTicketsLoading] = useState(false)
  const [kgTicketDialogOpen, setKgTicketDialogOpen] = useState(false)
  const [kgEditTicketRow, setKgEditTicketRow] = useState(null)
  const kgTicketOpenInFlightRef = useRef(null)

  const [telemetryPointForAgent, setTelemetryPointForAgent] = useState(null)
  /** Equipment row from graph context (center / parent equip) for matching rule sparks when the point row lacks equipRef. */
  const [rulesContextEquipmentRow, setRulesContextEquipmentRow] = useState(null)
  const [sensorAgentLoading, setSensorAgentLoading] = useState(false)
  const [sensorAgentError, setSensorAgentError] = useState(null)
  const [sensorAgentChartData, setSensorAgentChartData] = useState(null)
  const [sensorAgentSvg, setSensorAgentSvg] = useState(null)
  const sensorAgentReqSeq = useRef(0)
  /** Latest merged readings for graph/panels — ref so sensor chart effect does not re-run on alert/tail changes. */
  const displayedReadingItemsRef = useRef(EMPTY_KG_LIST)
  const telemetryPointForAgentRef = useRef(null)
  /**
   * When the selected graph node is not in `pointsItemsForMerge` (e.g. id shape mismatch), full point doc from `getRelatedItems` by `_id`.
   */
  const [telemetryPointFromCollFetch, setTelemetryPointFromCollFetch] = useState(null)

  const KNOWLEDGE_GRAPH_PAGE_SIZE = 200

  const resolvedSelectedAlert = useMemo(() => {
    if (!selectedAlert) return null
    if (!platformAlertsLoaded) return selectedAlert
    return findPlatformAlertMatch(selectedAlert, platformAlerts)
  }, [selectedAlert, platformAlerts, platformAlertsLoaded])

  /** `missing` — none in storage; `stale` — stored row not on platform; `resolving` — checking; `ready` — show graph. */
  const kgAlertSelectionKind = useMemo(() => {
    if (!selectedAlert) return 'missing'
    if (!platformAlertsLoaded) return 'resolving'
    return resolvedSelectedAlert ? 'ready' : 'stale'
  }, [selectedAlert, platformAlertsLoaded, resolvedSelectedAlert])

  const goToAllAlerts = useCallback(() => {
    navigateToAllAlerts(appCtx?.router)
  }, [appCtx?.router])

  const onTelemetryPointSelected = useCallback((row, equipmentRowForRules) => {
    setTelemetryPointForAgent(row)
    setRulesContextEquipmentRow(row && equipmentRowForRules ? equipmentRowForRules : null)
  }, [])

  const selectedTelemetryPointKey = useMemo(() => {
    if (!telemetryPointForAgent || typeof telemetryPointForAgent !== 'object') return ''
    if (telemetryPointForAgent._id != null) return String(telemetryPointForAgent._id)
    return pointRowId(telemetryPointForAgent)
  }, [telemetryPointForAgent])

  /** Full `iaf_telemetry_timeseries` rows from the KG cache (initial BMS sync) — not the leaner graph node. */
  const pointsItemsForMerge = useMemo(() => {
    const ps = sections?.find((s) => s.key === 'points')
    if (!ps) return EMPTY_KG_LIST
    return ps.items ?? ps.related?._list ?? EMPTY_KG_LIST
  }, [sections])

  /**
   * Graph selection merged with the canonical point row from the points collection (Haystack / ipa_data limits).
   * Lets zone bands work from tags already on sensor points (no extra rules or spark setup).
   */
  const telemetryPointForZones = useMemo(() => {
    if (!telemetryPointForAgent || typeof telemetryPointForAgent !== 'object') return null
    const fromList = findBmsPointRowInList(telemetryPointForAgent, pointsItemsForMerge)
    const fromColl = fromList || telemetryPointFromCollFetch
    return mergeTelemetryPointWithBmsCollectionRow(telemetryPointForAgent, fromColl)
  }, [telemetryPointForAgent, pointsItemsForMerge, telemetryPointFromCollFetch])

  /**
   * Zone low/high: selected alert (tuning / meta / help), then Haystack limit tags on the point row, then setpoint
   * ±5% — not derived from the plotted Y series.
   */
  const sensorAgentChartDataWithZones = useMemo(() => {
    if (!sensorAgentChartData || typeof sensorAgentChartData !== 'object') return sensorAgentChartData
    if (String(sensorAgentChartData.type || 'line').toLowerCase() !== 'line') return sensorAgentChartData
    if (!telemetryPointForAgent || typeof telemetryPointForAgent !== 'object') return sensorAgentChartData
    if (!telemetryPointForZones) return sensorAgentChartData
    const band = computeTemperatureZoneBandForTelemetryPoint(
      telemetryPointForZones,
      resolvedSelectedAlert,
      platformAlerts
    )
    if (!band) return sensorAgentChartData
    return { ...sensorAgentChartData, zoneBand: band }
  }, [sensorAgentChartData, telemetryPointForAgent, telemetryPointForZones, resolvedSelectedAlert, platformAlerts])

  const sensorPointReadingsForBanner = useMemo(() => {
    if (!telemetryPointForAgent || typeof telemetryPointForAgent !== 'object') return []
    return filterReadingsForTelemetryPointRow(telemetryPointForAgent, displayedReadingItems)
  }, [telemetryPointForAgent, displayedReadingItems])

  const sensorTelemetryBanner = useMemo(() => {
    if (!telemetryPointForAgent || typeof telemetryPointForAgent !== 'object') {
      return null
    }
    const pointForLimits = telemetryPointForZones || telemetryPointForAgent
    return buildSensorTelemetryStatusBanner(pointForLimits, {
      readingsRows: sensorPointReadingsForBanner,
      lineChartData: sensorAgentChartData,
      limitsRow: null,
      sparkRows: [],
      equipmentRow: rulesContextEquipmentRow,
    })
  }, [
    telemetryPointForAgent,
    telemetryPointForZones,
    sensorPointReadingsForBanner,
    sensorAgentChartData,
    rulesContextEquipmentRow,
  ])

  useEffect(() => {
    const sync = () => setSelectedAlert(readSelectedAlert())
    window.addEventListener('storage', sync)
    window.addEventListener(SELECTED_ALERT_CHANGED_EVENT, sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener(SELECTED_ALERT_CHANGED_EVENT, sync)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const list = await getAlerts()
        if (!cancelled) {
          setPlatformAlerts(Array.isArray(list) && list.length ? list : EMPTY_KG_LIST)
        }
      } catch (e) {
        console.warn('[KnowledgeGraph] getAlerts failed', e)
        if (!cancelled) setPlatformAlerts(EMPTY_KG_LIST)
      } finally {
        if (!cancelled) setPlatformAlertsLoaded(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const loadKgTickets = useCallback(async () => {
    setKgTicketsLoading(true)
    try {
      const rows = await getTickets()
      setKgAllTickets(Array.isArray(rows) ? rows : [])
    } catch (e) {
      console.warn('[KnowledgeGraph] getTickets failed', e)
      setKgAllTickets([])
    } finally {
      setKgTicketsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadKgTickets()
  }, [loadKgTickets])

  /** Insert breadcrumb row in generic-page-body *before* this page (below ipa toolbar, full main-column width). */
  useLayoutEffect(() => {
    let host = null
    let cancelled = false
    let rafId = 0
    let attempts = 0
    const maxAttempts = 24

    const tryInsert = () => {
      if (cancelled) return
      const pageRoot = kgPageRootRef.current
      if (pageRoot?.parentNode) {
        host = document.createElement('div')
        host.className = 'aia-secondary-breadcrumb-host'
        pageRoot.parentNode.insertBefore(host, pageRoot)
        setBreadcrumbHostEl(host)
        return
      }
      attempts += 1
      if (attempts < maxAttempts) {
        rafId = requestAnimationFrame(tryInsert)
      }
    }

    tryInsert()

    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      if (host) host.remove()
      setBreadcrumbHostEl(null)
    }
  }, [])

  const refreshTelemetry = useCallback(async (options = {}) => {
    const project = await IafProj.getCurrent()
    if (!project?._namespaces?.length) {
      if (!cancelledRef.current) {
        setSections([])
        setLoadMeta({ fromCache: false })
      }
      return
    }
    const ctx = normalizeCtxNamespaces(project)

    const cacheResult = await loadBmsTelemetryKnowledgeGraphSectionsWithCache(ctx, KNOWLEDGE_GRAPH_PAGE_SIZE, {
      forceRefresh: !!options.forceRefresh,
      onAssetsSectionLoaded: (assetsSec) => {
        if (cancelledRef.current) return
        setSections((prev) => {
          if (!prev?.length) return prev
          return prev.map((s) => (s.key === 'assets' ? assetsSec : s))
        })
      },
    })
    const { sections: settled, fromCache } = cacheResult

    if (!cancelledRef.current) {
      setSections(settled)
      setLoadMeta({ fromCache })
    }
  }, [])

  useEffect(() => {
    cancelledRef.current = false
    refreshTelemetry()
    return () => {
      cancelledRef.current = true
    }
  }, [refreshTelemetry])

  const equipSection = sections?.find((s) => s.key === 'equip')
  const pointsSection = sections?.find((s) => s.key === 'points')
  const pointsCollectionScopeId = useMemo(() => asIdString(pointsSection?.coll?._userItemId), [pointsSection])

  useEffect(() => {
    if (!selectedTelemetryPointKey) {
      setTelemetryPointFromCollFetch(null)
      return
    }
    if (!telemetryPointForAgent || !pointsCollectionScopeId) {
      return
    }
    const inList = findBmsPointRowInList(telemetryPointForAgent, pointsItemsForMerge)
    if (inList) {
      setTelemetryPointFromCollFetch(null)
      return
    }
    if (telemetryPointForAgent._id == null) {
      setTelemetryPointFromCollFetch(null)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const project = await IafProj.getCurrent()
        if (!project?._namespaces?.length) return
        const ctx = normalizeCtxNamespaces(project)
        const item = await loadBmsTelemetryPointItemById(ctx, pointsCollectionScopeId, telemetryPointForAgent)
        if (!cancelled) setTelemetryPointFromCollFetch(item)
      } catch {
        if (!cancelled) setTelemetryPointFromCollFetch(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [selectedTelemetryPointKey, pointsCollectionScopeId, telemetryPointForAgent, pointsItemsForMerge])

  /**
   * Dev: fetch one readings row by `_id` via `getRelatedReadingItems` (full document vs list projection).
   * - In DevTools after load: `await __bmsDebugLoadReadingRow('69ded5c3b5d5841c11f83458')`
   * - Or: `localStorage.setItem('DEBUG_BMS_READING_BY_ID','69ded5c3b5d5841c11f83458')` then reload the page.
   */
  useEffect(() => {
    if (typeof window === 'undefined' || !pointsCollectionScopeId) return
    let cancelled = false

    const fetchRow = async (readingId) => {
      const id = String(readingId || '').trim()
      if (!id) return null
      try {
        const project = await IafProj.getCurrent()
        if (!project?._namespaces?.length) return null
        const ctx = normalizeCtxNamespaces(project)
        return await loadTelemetryReadingRowById(ctx, pointsCollectionScopeId, id)
      } catch (e) {
        console.warn('[KnowledgeGraph] loadTelemetryReadingRowById failed:', e)
        return null
      }
    }

    const logRow = (label, row, readingId) => {
      if (!row) {
        console.warn(`[KnowledgeGraph] ${label}: no row for id`, readingId)
        return
      }
      console.log(`[KnowledgeGraph] ${label} full row:`, row)
      console.log(`[KnowledgeGraph] ${label} readingNumericValForChart:`, readingNumericValForChart(row))
      try {
        console.log(`[KnowledgeGraph] ${label} JSON:\n`, JSON.stringify(row, null, 2))
      } catch (e) {
        console.warn(`[KnowledgeGraph] ${label} stringify failed:`, e)
      }
    }

    window.__bmsDebugLoadReadingRow = async (readingId) => {
      const row = await fetchRow(readingId)
      logRow('__bmsDebugLoadReadingRow', row, readingId)
      return row
    }

    const autoId =
      typeof window.localStorage?.getItem === 'function'
        ? window.localStorage.getItem('DEBUG_BMS_READING_BY_ID')
        : null
    if (autoId?.trim()) {
      fetchRow(autoId.trim()).then((row) => {
        if (!cancelled) logRow('DEBUG_BMS_READING_BY_ID (localStorage)', row, autoId.trim())
      })
    }

    return () => {
      cancelled = true
      try {
        delete window.__bmsDebugLoadReadingRow
      } catch (e) {
        /* ignore */
      }
    }
  }, [pointsCollectionScopeId])

  useLayoutEffect(() => {
    if (!sections || !pointsCollectionScopeId) {
      setLoadingFocusedCenterReadings(false)
      return
    }
    setLoadingFocusedCenterReadings(true)
  }, [sections, pointsCollectionScopeId])

  const displayedReadingItems = useMemo(() => {
    const sample = pointsSection?.readings?._list
    const hasSample = sample && sample.length
    if (!focusedCenterReadings.length) {
      return hasSample ? sample : EMPTY_KG_LIST
    }
    if (!hasSample) return focusedCenterReadings
    const merged = new Map()
    for (const row of sample) merged.set(readingRowDedupeKey(row), row)
    for (const row of focusedCenterReadings) merged.set(readingRowDedupeKey(row), row)
    return [...merged.values()]
  }, [focusedCenterReadings, pointsSection?.readings?._list])

  useLayoutEffect(() => {
    displayedReadingItemsRef.current = displayedReadingItems
    telemetryPointForAgentRef.current = telemetryPointForAgent
  }, [displayedReadingItems, telemetryPointForAgent])

  useEffect(() => {
    if (typeof localStorage === 'undefined' || localStorage.getItem('DEBUG_KG_READINGS') !== '1') return
    const list = displayedReadingItems
    deferHeavyWork(() => {
      try {
        const rows = Array.isArray(list) ? list : []
        console.log(`[KnowledgeGraph] displayedReadingItems (${rows.length} rows) — pretty JSON`)
        console.log(safePrettyJson(rows, 'displayedReadingItems'))
      } catch (e) {
        console.warn('[KnowledgeGraph] displayedReadingItems stringify failed:', e)
      }
    })
  }, [displayedReadingItems])

  useEffect(() => {
    if (!selectedTelemetryPointKey) {
      setSensorAgentLoading(false)
      setSensorAgentError(null)
      setSensorAgentChartData(null)
      setSensorAgentSvg(null)
      return
    }

    const pointRow =
      telemetryPointForAgent && typeof telemetryPointForAgent === 'object'
        ? telemetryPointForAgent
        : telemetryPointForAgentRef.current
    if (!pointRow || typeof pointRow !== 'object') {
      setSensorAgentLoading(false)
      return
    }

    let cancelled = false
    const seq = sensorAgentReqSeq.current + 1
    sensorAgentReqSeq.current = seq
    setSensorAgentLoading(true)
    setSensorAgentError(null)
    setSensorAgentChartData(null)
    setSensorAgentSvg(null)
    const mongoId = pointRow._id != null ? String(pointRow._id) : ''
    const haystack = pointRowId(pointRow)

    const run = async () => {
      const loadClientChart = async () => {
        const fromUi = filterReadingsForTelemetryPointRow(
          pointRow,
          displayedReadingItemsRef.current
        )
        const chartFromUi = buildWeekLineChartFromReadings(pointRow, fromUi)
        if (chartFromUi && fromUi.length >= KG_CHART_SKIP_TAIL_FETCH_MIN_ROWS) {
          return { chart: chartFromUi, err: null, merged: fromUi }
        }
        let fetchedList = []
        if (pointsCollectionScopeId) {
          try {
            const project = await IafProj.getCurrent()
            if (!project?._namespaces?.length) {
              const chartNp = buildWeekLineChartFromReadings(pointRow, fromUi)
              return {
                chart: chartNp,
                err: 'No active project',
                merged: fromUi,
              }
            }
            const ctx = normalizeCtxNamespaces(project)
            const res = await withTimeout(
              loadReadingsForPointKeys(
                ctx,
                pointsCollectionScopeId,
                mongoId ? [mongoId] : [],
                haystack && haystack !== mongoId ? [haystack] : [],
                500,
                { tailMaxRows: KG_CENTER_READINGS_TAIL }
              ),
              READINGS_FETCH_TIMEOUT_MS,
              'Loading sensor readings'
            )
            fetchedList = res._list || []
          } catch (e) {
            const chartOnlyUi = buildWeekLineChartFromReadings(pointRow, fromUi)
            if (chartOnlyUi) return { chart: chartOnlyUi, err: null, merged: fromUi }
            return { chart: null, err: e?.message || String(e), merged: fromUi }
          }
        }
        const merged = mergeReadingRowLists(fromUi, fetchedList)
        const chart = buildWeekLineChartFromReadings(pointRow, merged)
        return { chart, err: null, merged }
      }

      try {
        const { chart: clientChart, err: clientErr } = await loadClientChart()
        if (cancelled || sensorAgentReqSeq.current !== seq) return

        if (clientChart) {
          setSensorAgentChartData(clientChart)
          setSensorAgentError(null)
          setSensorAgentSvg(null)
          return
        }

        const prompt = buildSensorHistoryChartPrompt(pointRow, pointsCollectionScopeId)
        const agentRes = await withTimeout(
          requestChartFromPrompt(prompt, null, CHART_TEAM_TELEMETRY),
          CHART_AGENT_REQUEST_TIMEOUT_MS,
          'Chart assistant'
        )
        if (cancelled || sensorAgentReqSeq.current !== seq) return

        setSensorAgentChartData(agentRes.chartData || null)
        setSensorAgentSvg(agentRes.svg || null)

        if (agentRes.error) {
          setSensorAgentError(agentRes.error)
          return
        }

        const hasChart = agentRes.chartData || agentRes.svg
        if (!hasChart && !(agentRes.textAnswer && agentRes.textAnswer.trim())) {
          setSensorAgentError(clientErr || 'No recent numeric readings found for this sensor.')
        } else {
          setSensorAgentError(null)
        }
      } catch (e) {
        if (cancelled || sensorAgentReqSeq.current !== seq) return
        setSensorAgentError(e?.message || String(e))
      } finally {
        if (!cancelled) {
          setSensorAgentLoading(false)
        }
      }
    }

    run()
    return () => {
      cancelled = true
      setSensorAgentLoading(false)
    }
  }, [selectedTelemetryPointKey, pointsCollectionScopeId, telemetryPointForAgent])

  const kgEquipItems = useMemo(() => {
    if (!equipSection) return EMPTY_KG_LIST
    return equipSection.items ?? equipSection.related?._list ?? EMPTY_KG_LIST
  }, [equipSection])

  const kgPointItems = useMemo(() => {
    if (!pointsSection) return EMPTY_KG_LIST
    return pointsSection.items ?? pointsSection.related?._list ?? EMPTY_KG_LIST
  }, [pointsSection])

  const onCenterContextChange = useCallback(
    async ({ pointIds = [], pointSourceIds = [] }) => {
      const reqId = centerReadingsReqRef.current + 1
      centerReadingsReqRef.current = reqId

      if (!pointsCollectionScopeId) {
        setFocusedCenterReadings([])
        setLoadingFocusedCenterReadings(false)
        return
      }

      try {
        setLoadingFocusedCenterReadings(true)
        const pointIdSet = new Set((pointIds || []).map((x) => String(x || '').trim()).filter(Boolean))
        const pointSourceIdSet = new Set((pointSourceIds || []).map((x) => String(x || '').trim()).filter(Boolean))
        if (pointIdSet.size === 0 && pointSourceIdSet.size === 0) {
          if (centerReadingsReqRef.current !== reqId || cancelledRef.current) return
          setFocusedCenterReadings([])
          return
        }

        const project = await IafProj.getCurrent()
        if (!project?._namespaces?.length) return
        const ctx = normalizeCtxNamespaces(project)
        const tail = await loadTailReadingsForPointKeys(
          ctx,
          pointsCollectionScopeId,
          [...pointIdSet],
          [...pointSourceIdSet],
          KG_CENTER_READINGS_TAIL,
          500,
          8
        )

        if (centerReadingsReqRef.current !== reqId || cancelledRef.current) return
        setFocusedCenterReadings(tail._list || [])
      } catch (e) {
        if (centerReadingsReqRef.current !== reqId || cancelledRef.current) return
        console.warn('[KnowledgeGraph] Targeted center readings fetch failed:', e)
        setFocusedCenterReadings([])
      } finally {
        if (centerReadingsReqRef.current === reqId && !cancelledRef.current) {
          setLoadingFocusedCenterReadings(false)
        }
      }
    },
    [pointsCollectionScopeId]
  )

  const onSyncLiveEquipment = async () => {
    setSyncError(null)
    setSyncOk(null)
    setSyncing(true)
    try {
      const project = await IafProj.getCurrent()
      if (!project?._namespaces?.length) {
        throw new Error('No active project')
      }
      const ctx = normalizeCtxNamespaces(project)

      const orchsRes = await IafDataSource.getOrchestrators({}, ctx)
      const list = orchsRes?._list ?? []
      const mainSync = pickOrchestrator(list, SKYSPARK_MAIN_SYNC)
      const firstSync = pickOrchestrator(list, BMS_FIRST_SYNC)

      if (!firstSync) {
        throw new Error(
          `Orchestrator not found (${BMS_FIRST_SYNC._userType} / "${BMS_FIRST_SYNC._name}"). ` +
            'Run telemetry setup (e.g. 02b-setupTelemetryDatasource) for this project first.'
        )
      }

      if (mainSync) {
        await runDatasourceStyleOrch(mainSync, ctx)
      }

      await runDatasourceStyleOrch(firstSync, ctx)

      setSyncOk('Sync finished. Refreshing collections…')
      invalidateKnowledgeGraphTelemetryCache(ctx, KNOWLEDGE_GRAPH_PAGE_SIZE)
      await refreshTelemetry({ forceRefresh: true })
      setSyncOk('Sync completed. Collections refreshed.')
    } catch (e) {
      console.warn('[KnowledgeGraph] Sync failed:', e)
      setSyncError(e?.message || String(e))
    } finally {
      setSyncing(false)
    }
  }

  const onLogAllTelemetryReadings = async () => {
    setSyncError(null)
    setSyncOk(null)
    setLoadingAllReadings(true)
    try {
      const project = await IafProj.getCurrent()
      if (!project?._namespaces?.length) {
        throw new Error('No active project')
      }
      const ctx = normalizeCtxNamespaces(project)
      const full = await loadNamedUserCollectionRelated(ctx, BMS_POINTS_TELEMETRY_USER_TYPE, KNOWLEDGE_GRAPH_PAGE_SIZE, {
        fetchAllRelated: false,
        fetchAllReadings: true,
        readingPageSize: 500,
      })
      const readingRows = full?.readings?._list ?? []
      setSyncOk(`Loaded ${readingRows.length} telemetry reading row(s).`)
    } catch (e) {
      console.warn('[KnowledgeGraph] Full telemetry readings log failed:', e)
      setSyncError(e?.message || String(e))
    } finally {
      setLoadingAllReadings(false)
    }
  }

  const onLogAllTelemetryPoints = async () => {
    setSyncError(null)
    setSyncOk(null)
    setLoadingAllPoints(true)
    try {
      const project = await IafProj.getCurrent()
      if (!project?._namespaces?.length) {
        throw new Error('No active project')
      }
      const ctx = normalizeCtxNamespaces(project)
      const full = await loadNamedUserCollectionRelated(
        ctx,
        BMS_POINTS_TELEMETRY_USER_TYPE,
        KNOWLEDGE_GRAPH_PAGE_SIZE,
        {
          fetchAllRelated: true,
          fetchAllReadings: false,
        }
      )
      const rows = full?.related?._list ?? []
      setSyncOk(`Loaded ${rows.length} telemetry point row(s).`)
    } catch (e) {
      console.warn('[KnowledgeGraph] Full bms_points_coll relatedItems log failed:', e)
      setSyncError(e?.message || String(e))
    } finally {
      setLoadingAllPoints(false)
    }
  }

  const kgOpenTicketRows = useMemo(
    () => findOpenTicketRowsForAlert(resolvedSelectedAlert, kgAllTickets),
    [resolvedSelectedAlert, kgAllTickets]
  )

  const kgEditAlertContext = useMemo(() => {
    if (!kgEditTicketRow || !resolvedSelectedAlert) return null
    const ticketAid = kgEditTicketRow.alertId != null ? String(kgEditTicketRow.alertId).trim() : ''
    if (!ticketAid) return null
    const alertIds = new Set(getAlertItemIdCandidates(resolvedSelectedAlert))
    return alertIds.has(ticketAid) ? resolvedSelectedAlert : null
  }, [kgEditTicketRow, resolvedSelectedAlert])

  const handleViewKgTicket = useCallback((row) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(KG_TICKET_DIALOG_OPENED_EVENT))
    }
    setKgEditTicketRow(row)
    setKgTicketDialogOpen(true)
  }, [])

  const openKgTicketByDisplayId = useCallback(
    async (ticketId, { hydrateAlert = false } = {}) => {
      const id = ticketId != null ? String(ticketId).trim() : ''
      if (!id) return
      if (kgTicketOpenInFlightRef.current === id) return
      kgTicketOpenInFlightRef.current = id
      try {
        await loadKgTickets()
        let rows = await getTickets()
        let row = Array.isArray(rows)
          ? rows.find((r) => String(r?.ticketId ?? '').trim() === id)
          : null
        if (!row) {
          await new Promise((resolve) => setTimeout(resolve, 400))
          rows = await getTickets()
          row = Array.isArray(rows)
            ? rows.find((r) => String(r?.ticketId ?? '').trim() === id)
            : null
        }
        if (!row) return

        if (hydrateAlert) {
          const aid = row.alertId != null ? String(row.alertId).trim() : ''
          if (aid) {
            const alerts = await getAlerts()
            if (Array.isArray(alerts)) {
              const alert = alerts.find((a) =>
                getAlertItemIdCandidates(a).some((c) => c === aid)
              )
              if (alert) {
                persistSelectedAlert(alert)
                setSelectedAlert(alert)
              }
            }
          }
        }

        handleViewKgTicket(row)
      } catch (e) {
        console.warn('[KnowledgeGraph] openKgTicketByDisplayId failed', e)
      } finally {
        if (kgTicketOpenInFlightRef.current === id) {
          kgTicketOpenInFlightRef.current = null
        }
      }
    },
    [handleViewKgTicket, loadKgTickets]
  )

  /** `#KnowledgeGraph?ticket=<displayId>` — strip hash immediately so mount + hashchange cannot double-open. */
  useEffect(() => {
    let cancelled = false

    const handleHashTicketDeepLink = async () => {
      const ticketParam = parseTicketIdFromLocationHash()
      if (!ticketParam) return
      stripTicketQueryFromLocationHash()
      if (cancelled) return
      await openKgTicketByDisplayId(ticketParam, { hydrateAlert: true })
    }

    handleHashTicketDeepLink()
    window.addEventListener('hashchange', handleHashTicketDeepLink)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', handleHashTicketDeepLink)
    }
  }, [openKgTicketByDisplayId])

  useEffect(() => {
    const onViewTicket = (e) => {
      const ticketId = e?.detail?.ticketId
      openKgTicketByDisplayId(ticketId, { hydrateAlert: true })
    }
    window.addEventListener(KG_VIEW_TICKET_EVENT, onViewTicket)
    return () => window.removeEventListener(KG_VIEW_TICKET_EVENT, onViewTicket)
  }, [openKgTicketByDisplayId])

  const closeKgTicketDialog = useCallback(() => {
    setKgTicketDialogOpen(false)
    setKgEditTicketRow(null)
  }, [])

  useEffect(
    () => () => {
      setKgTicketDialogOpen(false)
      setKgEditTicketRow(null)
      kgTicketOpenInFlightRef.current = null
    },
    []
  )

  const readingsStripPrefixSlot = useMemo(() => {
    if (!resolvedSelectedAlert) return null
    if (!kgTicketsLoading && kgOpenTicketRows.length === 0) return null
    return (
      <KgOpenTicketsPanel
        loading={kgTicketsLoading}
        tickets={kgOpenTicketRows}
        onViewTicket={handleViewKgTicket}
      />
    )
  }, [resolvedSelectedAlert, kgTicketsLoading, kgOpenTicketRows, handleViewKgTicket])

  const telemetryInsightSlot = useMemo(() => {
    if (!telemetryPointForAgent) return null
    return (
      <Box
        sx={{
          p: 2,
          border: '1px solid #e0e0e0',
          borderRadius: 1,
          bgcolor: '#fff',
          maxWidth: '100%',
        }}
      >
        <Typography sx={{ fontWeight: 600, fontSize: 15, color: '#1d1d1d', mb: 1 }}>
          Sensor trend (recent readings)
        </Typography>
        {sensorAgentLoading && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              py: 2,
            }}
          >
            <CircularProgress size={22} thickness={5} sx={{ color: '#c71784' }} />
          </Box>
        )}
        {sensorAgentError && !sensorAgentLoading && (
          <Typography sx={{ fontSize: 13, color: '#b00020', py: 1 }} role="alert">
            {sensorAgentError}
          </Typography>
        )}
        {!sensorAgentLoading && sensorTelemetryBanner?.text && (
          <Alert severity={sensorTelemetryBanner.severity} sx={{ mb: 1.5 }}>
            {sensorTelemetryBanner.text}
          </Alert>
        )}
        {!sensorAgentLoading && sensorAgentChartDataWithZones && (
          <Box sx={{ minHeight: 340, width: '100%' }}>
            <WidgetChartRenderer chartData={sensorAgentChartDataWithZones} height={368} showTitle={false} />
          </Box>
        )}
        {!sensorAgentLoading && !sensorAgentChartData && sensorAgentSvg && (
          <Box
            className="svg-widget-container"
            sx={{ width: '100%', overflow: 'auto' }}
            dangerouslySetInnerHTML={{ __html: sensorAgentSvg }}
          />
        )}
        {/* "Why the rule fired (SkySpark explain)" — not shown; re-add with buildSensorSparkExplainSectionModel if needed */}
      </Box>
    )
  }, [
    telemetryPointForAgent,
    sensorAgentLoading,
    sensorAgentError,
    sensorAgentChartData,
    sensorAgentChartDataWithZones,
    sensorAgentSvg,
    sensorTelemetryBanner,
  ])

  return (
    <>
      <CreateTicketDialog
        open={kgTicketDialogOpen && Boolean(kgEditTicketRow)}
        mode="edit"
        editingTicket={kgEditTicketRow}
        knowledgeGraphAlert={kgEditAlertContext}
        onClose={closeKgTicketDialog}
        onCreated={loadKgTickets}
      />
      {breadcrumbHostEl ? createPortal(<AlertDetailBreadcrumbBar />, breadcrumbHostEl) : null}
      <div
        ref={kgPageRootRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          flex: 1,
          minHeight: 0,
          alignSelf: 'stretch',
          margin: 0,
          padding: 0,
          boxSizing: 'border-box',
          backgroundColor: '#F5F5F5',
        }}
      >
        <div
          style={{
            padding: '0 1rem 1rem var(--aia-kg-page-gutter)',
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
      {kgAlertSelectionKind === 'missing' || kgAlertSelectionKind === 'stale' ? (
        <KgAlertSelectionEmptyState variant={kgAlertSelectionKind} onGoToAllAlerts={goToAllAlerts} />
      ) : kgAlertSelectionKind === 'resolving' ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            flex: 1,
            minHeight: { xs: 360, sm: 480 },
            py: 4,
            px: 2,
            border: '1px solid #e0e0e0',
            borderRadius: 1,
            bgcolor: '#fff',
          }}
        >
          <CircularProgress size={44} thickness={4} sx={{ color: '#c71784' }} />
          <Typography sx={{ fontSize: 15, fontWeight: 600, color: '#1d1d1d', textAlign: 'center' }}>
            Checking alert
          </Typography>
          <Typography sx={{ fontSize: 13, color: '#616161', textAlign: 'center', maxWidth: 420 }}>
            Verifying the selected alert is still available
          </Typography>
        </Box>
      ) : sections == null ? (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            minHeight: { xs: 360, sm: 480 },
            py: 4,
            px: 2,
            border: '1px solid #e0e0e0',
            borderRadius: 1,
            bgcolor: '#F5F5F5',
          }}
        >
          <CircularProgress size={44} thickness={4} sx={{ color: '#c71784' }} />
          <Typography sx={{ fontSize: 15, fontWeight: 600, color: '#1d1d1d', textAlign: 'center' }}>
            Loading telemetry collections
          </Typography>
          <Typography sx={{ fontSize: 13, color: '#616161', textAlign: 'center', maxWidth: 420 }}>
            Retrieving recent readings
          </Typography>
        </Box>
      ) : (
        <BmsCytoscapeGraph
          equipItems={kgEquipItems}
          pointItems={kgPointItems}
          readingItems={displayedReadingItems}
          onCenterContextChange={onCenterContextChange}
          onTelemetryPointSelected={onTelemetryPointSelected}
          telemetryInsightSlot={telemetryInsightSlot}
          readingsStripPrefixSlot={readingsStripPrefixSlot}
          onTicketSaved={loadKgTickets}
          selectedAlert={resolvedSelectedAlert}
          readingsLoading={loadingFocusedCenterReadings}
        />
      )}

      {/* Debug data + sync buttons + equip/points JSON — disabled
      {sections != null && (prettyEquipPayload || prettyPointsPayload) && (
        <div style={{ marginTop: '1.5rem' }}>
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 13, color: '#666' }}>Debug data</summary>
            {syncError && (
              <div style={{ color: '#b00020', fontSize: 13, marginTop: '0.5rem' }} role="alert">
                {syncError}
              </div>
            )}
            {syncOk && !syncError && (
              <div style={{ color: '#1b5e20', fontSize: 13, marginTop: '0.5rem' }}>{syncOk}</div>
            )}
            {loadingFocusedCenterReadings && (
              <div style={{ color: '#1565c0', fontSize: 13, marginTop: '0.5rem' }}>
                Loading recent readings for graph and panels…
              </div>
            )}
            <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                disabled={syncing || loadingAllReadings || loadingAllPoints}
                onClick={() => refreshTelemetry({ forceRefresh: true })}
              >
                Reload collections
              </button>
              <button
                type="button"
                disabled={syncing || loadingAllReadings || loadingAllPoints}
                onClick={onSyncLiveEquipment}
              >
                {syncing ? 'Syncing…' : 'Sync datasource'}
              </button>
              <button
                type="button"
                disabled={syncing || loadingAllReadings || loadingAllPoints}
                onClick={onLogAllTelemetryReadings}
              >
                {loadingAllReadings ? 'Loading readings…' : 'Log all readings'}
              </button>
              <button
                type="button"
                disabled={syncing || loadingAllReadings || loadingAllPoints}
                onClick={onLogAllTelemetryPoints}
              >
                {loadingAllPoints ? 'Loading points…' : 'Log all points'}
              </button>
            </div>
            {equipSection && (
              <details style={{ marginTop: '0.75rem' }}>
                <summary style={{ cursor: 'pointer', fontSize: 13 }}><code>bms_equip_coll</code> JSON</summary>
                <pre style={preJsonStyle}>{prettyEquipPayload}</pre>
              </details>
            )}
            {pointsSection && (
              <details style={{ marginTop: '0.75rem' }}>
                <summary style={{ cursor: 'pointer', fontSize: 13 }}><code>iaf_telemetry_timeseries</code> JSON</summary>
                <pre style={preJsonStyle}>{prettyPointsPayload}</pre>
              </details>
            )}
          </details>
        </div>
      )}
      */}
        </div>
      </div>
    </>
  )
}

export default KnowledgeGraph
