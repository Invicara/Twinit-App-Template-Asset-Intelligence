/**
 * metricSetupTemplate.mjs — quick-temp template copied into each child project as
 * `_userType: metric_setup_scripts` by Project Maker.
 *
 * Server-side only: Haystack grid transforms and telemetry ingest processors
 * invoked by Project Maker space-comfort orchestrators.
 *
 * Must use top-level async function declarations (same as bmsHelperTemplate).
 * The orchestrator script worker (isolated-vm) does not support `export default`.
 *
 * Orchestrator processors:
 *   processSpaceComfortMetricsScheduled — latest readings (all metrics, one eval)
 *   processSpaceComfortMetricsBackfill — today backfill (all metrics, one eval)
 */

const SPACE_COMFORT_COLL_USER_TYPE = 'space_comfort_telemetry_coll'
const READING_BULK_SIZE = 90
const SKYSPARK_METRIC_KEYS = ['humidity', 'temperature', 'co2']

const METRIC_LABELS = {
  humidity: 'Humidity',
  temperature: 'Temperature',
  co2: 'CO2',
}

const METRIC_DEFAULT_UNITS = {
  humidity: '%',
  temperature: '°C',
  co2: 'ppm',
}

// ---------------------------------------------------------------------------
// Haystack grid transform (aligned with app/services/skysparkMetricChartTransform.js)
// ---------------------------------------------------------------------------

function isHaystackMarker(tag) {
  if (tag == null) return false
  if (tag === true) return true
  return typeof tag === 'object' && tag._kind === 'marker'
}

function haystackDis(ref) {
  if (ref == null) return ''
  if (typeof ref === 'string') return ref.trim()
  if (typeof ref === 'object') {
    if (ref.dis != null && String(ref.dis).trim()) return String(ref.dis).trim()
    if (ref.val != null && String(ref.val).trim()) return String(ref.val).trim()
  }
  return ''
}

function parseHaystackDateTime(cell) {
  if (cell == null) return null
  let d = null
  if (cell instanceof Date) {
    d = cell
  } else if (typeof cell === 'string' || typeof cell === 'number') {
    d = new Date(cell)
  } else if (typeof cell === 'object') {
    const raw = cell.val ?? cell.value
    if (raw != null) d = new Date(raw)
  }
  if (!d || Number.isNaN(d.getTime())) return null
  return d.toISOString()
}

function parseHaystackNumber(cell) {
  if (cell == null) return null
  if (typeof cell === 'number' && Number.isFinite(cell)) return cell
  if (typeof cell === 'object') {
    const raw = cell.val ?? cell.value
    const n = typeof raw === 'number' ? raw : Number(raw)
    return Number.isFinite(n) ? n : null
  }
  const n = Number(cell)
  return Number.isFinite(n) ? n : null
}

function haystackUnit(cell, metaUnit) {
  if (cell && typeof cell === 'object' && cell.unit != null && String(cell.unit).trim()) {
    return String(cell.unit).trim()
  }
  if (metaUnit != null && String(metaUnit).trim()) return String(metaUnit).trim()
  return ''
}

function detectMetricTypeFromColumnMeta(meta) {
  if (!meta || typeof meta !== 'object') return null

  if (isHaystackMarker(meta.humidity)) return 'humidity'
  if (isHaystackMarker(meta.temperature)) return 'temperature'
  if (isHaystackMarker(meta.co2)) return 'co2'

  const nav = String(meta.navName || '').toLowerCase()
  if (/humidity|relative\s*humidity|\brh\b/.test(nav)) return 'humidity'
  if (/temperature|\btemp\b/.test(nav)) return 'temperature'
  if (/co2|carbon\s*dioxide/.test(nav)) return 'co2'

  const unit = String(meta.unit || '').trim()
  if (unit === '%' && /humid|rh/i.test(nav)) return 'humidity'
  if (unit.includes('°C') || unit === 'C' || unit === 'degC') return 'temperature'
  if (unit === 'ppm') return 'co2'

  return null
}

function unwrapSkysparkHisReadGrid(evalData) {
  if (!evalData) return null
  if (evalData._kind === 'grid' && Array.isArray(evalData.cols)) return evalData
  if (evalData.evalData?._kind === 'grid') return evalData.evalData
  const nested = evalData.row?.[0]?.val
  if (nested?._kind === 'grid') return nested
  return null
}

function tryParseJson(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch (error) {
    return value
  }
}

function isHaystackGrid(value) {
  return (
    value &&
    typeof value === 'object' &&
    value._kind === 'grid' &&
    Array.isArray(value.cols) &&
    (Array.isArray(value.rows) || Array.isArray(value.row))
  )
}

function findHaystackGrid(value, seen = new Set()) {
  const parsedValue = tryParseJson(value)
  if (isHaystackGrid(parsedValue)) return parsedValue
  if (!parsedValue || typeof parsedValue !== 'object' || seen.has(parsedValue)) {
    return null
  }
  seen.add(parsedValue)
  if (Array.isArray(parsedValue)) {
    for (const item of parsedValue) {
      const grid = findHaystackGrid(item, seen)
      if (grid) return grid
    }
    return null
  }
  const likelyResultFields = ['_result', 'result', 'data', 'body', 'response', 'output', 'evalData']
  for (const field of likelyResultFields) {
    const grid = findHaystackGrid(parsedValue[field], seen)
    if (grid) return grid
  }
  for (const nestedValue of Object.values(parsedValue)) {
    const grid = findHaystackGrid(nestedValue, seen)
    if (grid) return grid
  }
  return null
}

function resolveHaystackGridFromEvalData(rawEvalData) {
  return findHaystackGrid(rawEvalData) || unwrapSkysparkHisReadGrid(rawEvalData)
}

function emptyByMetric() {
  return { humidity: [], temperature: [], co2: [] }
}

function buildSeriesLabel(meta) {
  const pointDis = haystackDis(meta?.id)
  if (pointDis) return pointDis
  const equipDis = haystackDis(meta?.equipRef)
  const navName = meta?.navName != null ? String(meta.navName).trim() : ''
  if (equipDis && navName) return `${equipDis} ${navName}`
  if (equipDis) return equipDis
  if (navName) return navName
  return ''
}

function transformSkysparkHisReadGrid(evalData) {
  const grid = resolveHaystackGridFromEvalData(evalData)
  if (!grid) {
    return {
      byMetric: emptyByMetric(),
      availableMetrics: [],
      totalPoints: 0,
    }
  }

  const cols = Array.isArray(grid.cols) ? grid.cols : []
  const rows = Array.isArray(grid.rows) ? grid.rows : Array.isArray(grid.row) ? grid.row : []
  const seriesByColumn = {}

  for (const col of cols) {
    const name = col?.name
    if (!name || name === 'ts') continue

    const meta = col?.meta && typeof col.meta === 'object' ? col.meta : {}
    const metric = detectMetricTypeFromColumnMeta(meta)
    if (!metric) continue

    seriesByColumn[name] = {
      columnName: name,
      metric,
      meta,
      id: buildSeriesLabel(meta) || name,
      pointId: haystackDis(meta.id),
      spaceName: haystackDis(meta.spaceRef),
      equipName: haystackDis(meta.equipRef),
      unit: haystackUnit(null, meta.unit) || METRIC_DEFAULT_UNITS[metric],
      data: [],
    }
  }

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const ts = parseHaystackDateTime(row.ts)
    if (!ts) continue

    for (const [colName, series] of Object.entries(seriesByColumn)) {
      const cell = row[colName]
      if (cell == null) continue
      const y = parseHaystackNumber(cell)
      if (y == null) continue
      series.data.push({ x: ts, y })
    }
  }

  const byMetric = emptyByMetric()
  let totalPoints = 0

  for (const series of Object.values(seriesByColumn)) {
    series.data.sort((a, b) => String(a.x).localeCompare(String(b.x)))
    totalPoints += series.data.length

    byMetric[series.metric].push({
      id: series.id,
      pointId: series.pointId,
      metric: series.metric,
      metricLabel: METRIC_LABELS[series.metric] || series.metric,
      spaceId: haystackDis(series.meta?.spaceRef),
      spaceName: series.spaceName,
      equipId: haystackDis(series.meta?.equipRef),
      equipName: series.equipName,
      navName: series.meta?.navName || '',
      unit: series.unit,
      data: series.data,
    })
  }

  for (const key of SKYSPARK_METRIC_KEYS) {
    byMetric[key].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  }

  const availableMetrics = SKYSPARK_METRIC_KEYS.filter((key) => byMetric[key].length > 0)

  return { byMetric, availableMetrics, totalPoints }
}

function toIngestReadingsFromTransform(transformed) {
  const out = emptyByMetric()
  if (!transformed?.byMetric) return out

  for (const metric of SKYSPARK_METRIC_KEYS) {
    for (const series of transformed.byMetric[metric] || []) {
      for (const point of series.data || []) {
        out[metric].push({
          timestamp: point.x,
          date: String(point.x).slice(0, 10),
          value: point.y,
          unit: series.unit,
          metric,
          metricLabel: series.metricLabel,
          pointId: series.pointId,
          pointName: series.id,
          navName: series.navName || '',
          spaceId: series.spaceId || '',
          spaceName: series.spaceName || '',
          equipId: series.equipId || '',
          equipName: series.equipName || '',
        })
      }
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// NamedTelemetryCollection ingest
// ---------------------------------------------------------------------------

async function getSpaceComfortCollection(IafItemSvc, ctx) {
  const res = await IafItemSvc.getNamedUserItems(
    {
      query: { _userType: SPACE_COMFORT_COLL_USER_TYPE, _kind: 'collection' },
    },
    ctx
  )
  return res._list?.[0] || null
}

function getCollectionScopeId(coll) {
  return coll?._userItemId || coll?._id || null
}

function getTelemetryItemId(item) {
  return item?._id || item?._userItemId || null
}

function buildReadingKey(timestamp, pointId) {
  if (!timestamp || !pointId) return null
  const ts = new Date(timestamp)
  if (Number.isNaN(ts.getTime())) return null
  return `${ts.getTime()}_${pointId}`
}

function readingKeyFromStored(reading) {
  const meta = reading?._tsMetadata
  if (meta?.readingKey) return meta.readingKey
  return buildReadingKey(reading?._ts, meta?._sourceId)
}

async function getExistingReadingKeys(collectionId, minTime, maxTime, IafItemSvc, ctx) {
  const keys = new Set()
  const query = {
    '_tsMetadata.readingKey': { $exists: true },
    _ts: { $gt: minTime, $lt: maxTime },
  }
  let offset = 0
  const pageSize = 1000

  for (;;) {
    const res = await IafItemSvc.getRelatedReadingItems(
      collectionId,
      { query },
      ctx,
      { page: { _pageSize: pageSize, _offset: offset } }
    )
    const list = res._list || []
    for (const reading of list) {
      const key = readingKeyFromStored(reading)
      if (key) keys.add(key)
    }
    if (list.length < pageSize) break
    offset += list.length
  }

  // Legacy rows written before readingKey existed — match on _ts + point id.
  const legacyQuery = {
    '_tsMetadata.readingKey': { $exists: false },
    _ts: { $gt: minTime, $lt: maxTime },
  }
  offset = 0
  for (;;) {
    const res = await IafItemSvc.getRelatedReadingItems(
      collectionId,
      { query: legacyQuery },
      ctx,
      { page: { _pageSize: pageSize, _offset: offset } }
    )
    const list = res._list || []
    for (const reading of list) {
      const key = readingKeyFromStored(reading)
      if (key) keys.add(key)
    }
    if (list.length < pageSize) break
    offset += list.length
  }

  return keys
}

async function ingestReadingsForMetric(collectionId, readings, metricCategory, IafItemSvc, ctx) {
  if (!readings.length) {
    return { metricCategory, readingCount: 0, itemCount: 0 }
  }

  const existingRes = await IafItemSvc.getRelatedItems(
    collectionId,
    { query: { measurementType: metricCategory } },
    ctx,
    { page: { _pageSize: 10000 } }
  )
  const existingBySourceId = new Map()
  for (const item of existingRes._list || []) {
    if (item._sourceId) existingBySourceId.set(item._sourceId, item)
  }

  const sourceIdsNeeded = [...new Set(readings.map((r) => r.pointId).filter(Boolean))]
  const itemsToCreate = sourceIdsNeeded
    .filter((id) => !existingBySourceId.has(id))
    .map((id) => {
      const sample = readings.find((r) => r.pointId === id)
      return {
        _sourceId: id,
        measurementType: metricCategory,
        name: sample?.pointName || id,
        navName: sample?.navName || '',
        unit: sample?.unit || METRIC_DEFAULT_UNITS[metricCategory],
        spaceId: sample?.spaceId || '',
        spaceName: sample?.spaceName || '',
        equipId: sample?.equipId || '',
        equipName: sample?.equipName || '',
      }
    })

  if (itemsToCreate.length) {
    await IafItemSvc.createRelatedItemsBulk(collectionId, itemsToCreate, ctx)
    const refreshRes = await IafItemSvc.getRelatedItems(
      collectionId,
      { query: { measurementType: metricCategory } },
      ctx,
      { page: { _pageSize: 10000 } }
    )
    for (const item of refreshRes._list || []) {
      if (item._sourceId) existingBySourceId.set(item._sourceId, item)
    }
  }

  const timestamps = readings
    .map((r) => new Date(r.timestamp).getTime())
    .filter((t) => Number.isFinite(t))
  const existingKeys =
    timestamps.length > 0
      ? await getExistingReadingKeys(
          collectionId,
          new Date(Math.min(...timestamps) - 60_000),
          new Date(Math.max(...timestamps) + 60_000),
          IafItemSvc,
          ctx
        )
      : new Set()

  const readingPayloads = []
  for (const reading of readings) {
    const telItem = existingBySourceId.get(reading.pointId)
    const telItemId = getTelemetryItemId(telItem)
    if (!telItemId) continue

    const readingKey = buildReadingKey(reading.timestamp, reading.pointId)
    if (readingKey && existingKeys.has(readingKey)) continue

    if (readingKey) existingKeys.add(readingKey)

    readingPayloads.push({
      _ts: reading.timestamp,
      val: reading.value,
      unit: reading.unit,
      _tsMetadata: {
        _sourceId: reading.pointId,
        _telItemId: telItemId,
        measurementType: metricCategory,
        readingKey,
      },
    })
  }

  for (let i = 0; i < readingPayloads.length; i += READING_BULK_SIZE) {
    await IafItemSvc.createRelatedReadingItems(
      collectionId,
      readingPayloads.slice(i, i + READING_BULK_SIZE),
      ctx
    )
  }

  return {
    metricCategory,
    readingCount: readingPayloads.length,
    itemCount: existingBySourceId.size,
  }
}

async function ingestSpaceComfortGrid(rawEvalData, libraries, ctx) {
  const grid = resolveHaystackGridFromEvalData(rawEvalData)
  if (!grid) {
    console.warn('Space comfort ingest: no Haystack grid in evalData')
    return { availableMetrics: [], totalReadingCount: 0, byMetric: {} }
  }

  const { PlatformApi } = libraries
  const { IafItemSvc } = PlatformApi
  const coll = await getSpaceComfortCollection(IafItemSvc, ctx)
  if (!coll) {
    throw new Error(
      'space_comfort_telemetry_coll not found. Run Project Maker telemetry setup first.'
    )
  }
  const collectionId = getCollectionScopeId(coll)

  const transformed = transformSkysparkHisReadGrid(grid)
  const readingsByMetric = toIngestReadingsFromTransform(transformed)
  const byMetric = {}
  let totalReadingCount = 0

  for (const metric of transformed.availableMetrics.length
    ? transformed.availableMetrics
    : SKYSPARK_METRIC_KEYS) {
    const readings = readingsByMetric[metric] || []
    if (!readings.length) continue
    const result = await ingestReadingsForMetric(collectionId, readings, metric, IafItemSvc, ctx)
    byMetric[metric] = result
    totalReadingCount += result.readingCount
  }

  return {
    availableMetrics: transformed.availableMetrics,
    totalPoints: transformed.totalPoints,
    totalReadingCount,
    byMetric,
  }
}

// ---------------------------------------------------------------------------
// Orchestrator processors
// ---------------------------------------------------------------------------

async function processSpaceComfortMetricsScheduled(params, libraries, ctx) {
  const { evalData: rawEvalData } = params?.inparams ?? {}
  return ingestSpaceComfortGrid(rawEvalData, libraries, ctx)
}

async function processSpaceComfortMetricsBackfill(params, libraries, ctx) {
  const { evalData: rawEvalData } = params?.inparams ?? {}
  return ingestSpaceComfortGrid(rawEvalData, libraries, ctx)
}
