import { IafItemSvc, IafProj } from '@dtplatform/platform-api'
import { normalizeCtxNamespaces } from './bmsEquipmentData'

/** NamedTelemetryCollection populated by Project Maker space-comfort orchestrators. */
export const SPACE_COMFORT_TELEMETRY_USER_TYPE = 'space_comfort_telemetry_coll'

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

const READING_PAGE_SIZE = 500
const MAX_READING_FETCH_PAGES = 250

export const METRIC_CATEGORIES = {
  humidity: {
    key: 'humidity',
    label: 'Humidity',
    title: 'Humidity History',
    unit: '%',
    axisLabel: 'Relative humidity (%)',
    tooltipDescription: 'relative humidity',
    progressMax: 100,
    comfort: {
      normal: '40-60%',
      caution: '30-40% and 60-70%',
      outside: 'below 30% or above 70%',
      isComfort: (value) => value >= 40 && value <= 60,
      isCaution: (value) => (value >= 30 && value < 40) || (value > 60 && value <= 70),
    },
  },
  temperature: {
    key: 'temperature',
    label: 'Temperature',
    title: 'Temperature History',
    unit: '°C',
    axisLabel: 'Temperature (°C)',
    tooltipDescription: 'temperature',
    progressMax: 40,
    comfort: {
      normal: '20-24°C',
      caution: '18-20°C and 24-26°C',
      outside: 'below 18°C or above 26°C',
      isComfort: (value) => value >= 20 && value <= 24,
      isCaution: (value) => (value >= 18 && value < 20) || (value > 24 && value <= 26),
    },
  },
  co2: {
    key: 'co2',
    label: 'CO2',
    title: 'CO2 History',
    unit: 'ppm',
    axisLabel: 'CO2 (ppm)',
    tooltipDescription: 'CO2 concentration',
    progressMax: 2000,
    comfort: {
      normal: '0-800 ppm',
      caution: '800-1000 ppm',
      outside: 'above 1000 ppm',
      isComfort: (value) => value <= 800,
      isCaution: (value) => value > 800 && value <= 1000,
    },
  },
}

export const DEFAULT_METRIC_CATEGORY = METRIC_CATEGORIES.humidity.key

function getCollectionScopeId(coll) {
  return coll?._userItemId || coll?._id || null
}

function getTelemetryItemId(item) {
  return item?._id || item?._userItemId || null
}

async function resolveSpaceComfortCollection(ctx) {
  const collRes = await IafItemSvc.getNamedUserItems(
    {
      query: { _userType: SPACE_COMFORT_TELEMETRY_USER_TYPE, _kind: 'collection' },
    },
    ctx
  )
  const coll = collRes?._list?.[0] || null
  return {
    coll,
    collectionScopeId: getCollectionScopeId(coll),
  }
}

async function fetchAllReadingsForTelItem(collectionScopeId, telItemId, ctx) {
  const query = { '_tsMetadata._telItemId': telItemId }
  const rows = []
  let offset = 0
  let pages = 0

  for (;;) {
    pages += 1
    if (pages > MAX_READING_FETCH_PAGES) {
      console.warn(
        '[metricSetupService] fetchAllReadingsForTelItem: stopped at page safety cap.',
        { telItemId, pages, rows: rows.length }
      )
      break
    }

    const res = await IafItemSvc.getRelatedReadingItems(
      collectionScopeId,
      { query },
      ctx,
      { page: { _pageSize: READING_PAGE_SIZE, _offset: offset, sort: { _ts: 1 } } }
    )
    const list = res?._list || []
    rows.push(...list)
    if (list.length < READING_PAGE_SIZE) break
    offset += list.length
  }

  return rows
}

/**
 * Static UI config for home-page metric charts (comfort bands, labels, etc.).
 * @returns {{ categories: object, defaultCategory: string }}
 */
export function loadMetricSetupConfig() {
  return {
    categories: METRIC_CATEGORIES,
    defaultCategory: DEFAULT_METRIC_CATEGORY,
  }
}

/**
 * Read all space comfort metric chart data for a category from space_comfort_telemetry_coll.
 * Paginates per sensor (same pattern as bms_points_coll chart tooling).
 * @param {string} category — humidity | temperature | co2
 * @returns {Promise<{ category: string, lineData: Array, hasCollection: boolean }>}
 */
export async function fetchMetricChartData(category) {
  const metricCategory = category || DEFAULT_METRIC_CATEGORY
  const project = await IafProj.getCurrent()
  if (!project?._namespaces?.length) {
    return { category: metricCategory, lineData: [], hasCollection: false }
  }

  const ctx = normalizeCtxNamespaces(project)
  const { collectionScopeId } = await resolveSpaceComfortCollection(ctx)
  if (!collectionScopeId) {
    return { category: metricCategory, lineData: [], hasCollection: false }
  }

  const itemsRes = await IafItemSvc.getRelatedItems(
    collectionScopeId,
    { query: { measurementType: metricCategory } },
    ctx,
    { page: { _pageSize: 1000 } }
  )
  const items = itemsRes._list || []
  const lineData = []

  for (const item of items) {
    const telItemId = getTelemetryItemId(item)
    if (!telItemId) continue

    const readings = await fetchAllReadingsForTelItem(collectionScopeId, telItemId, ctx)
    if (!readings.length) continue

    lineData.push({
      id: item.name || item.navName || item._sourceId,
      pointId: item._sourceId,
      metric: metricCategory,
      metricLabel: METRIC_LABELS[metricCategory] || metricCategory,
      spaceId: item.spaceId,
      spaceName: item.spaceName,
      equipId: item.equipId,
      equipName: item.equipName,
      unit: item.unit || METRIC_DEFAULT_UNITS[metricCategory] || '',
      data: readings
        .map((r) => ({ x: new Date(r._ts), y: r.val }))
        .filter((p) => !Number.isNaN(p.x.getTime()) && Number.isFinite(p.y)),
    })
  }

  return { category: metricCategory, lineData, hasCollection: true }
}
