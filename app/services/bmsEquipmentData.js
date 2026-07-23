import { IafItemSvc, IafProj } from '@dtplatform/platform-api'

/** Max items per request when paginating related items or readings (server may cap lower). */
const DEFAULT_RELATED_CHUNK = 200
const DEFAULT_READING_CHUNK = 500
/** Hard stop for getRelatedReadingItems loops (collections can have millions of rows). */
const MAX_READING_FETCH_PAGES = 250
const MAX_READING_FETCH_ROWS = 50000

async function fetchAllRelatedItems(collectionId, ctx, chunkSize) {
  const items = []
  let offset = 0
  let reportedTotal = null
  let lastRes = null
  const size = Math.max(1, chunkSize || DEFAULT_RELATED_CHUNK)

  for (;;) {
    lastRes = await IafItemSvc.getRelatedItems(collectionId, { query: {} }, ctx, {
      page: { _pageSize: size, _offset: offset },
    })
    const list = lastRes?._list ?? []
    if (reportedTotal == null && lastRes?._total != null) reportedTotal = lastRes._total
    items.push(...list)
    if (list.length === 0 || list.length < size) break
    offset += list.length
    if (reportedTotal != null && items.length >= reportedTotal) break
  }

  const total = reportedTotal != null ? reportedTotal : items.length
  return {
    related: lastRes ? { ...lastRes, _list: items, _total: total } : { _list: items, _total: total },
    items,
    total,
  }
}

async function fetchAllReadings(collectionId, ctx, chunkSize) {
  const rows = []
  let offset = 0
  let reportedTotal = null
  let lastRes = null
  const size = Math.max(1, chunkSize || DEFAULT_READING_CHUNK)
  let pages = 0

  for (;;) {
    pages += 1
    if (pages > MAX_READING_FETCH_PAGES || rows.length >= MAX_READING_FETCH_ROWS) {
      console.warn(
        '[bmsEquipmentData] fetchAllReadings: stopped at safety cap (avoid huge telemetry history downloads).',
        { pages, rows: rows.length, pageSize: size, offset }
      )
      break
    }

    lastRes = await IafItemSvc.getRelatedReadingItems(collectionId, { query: {} }, ctx, {
      page: { _pageSize: size, _offset: offset },
    })
    const list = lastRes?._list ?? []
    if (reportedTotal == null && lastRes?._total != null) reportedTotal = lastRes._total
    rows.push(...list)
    if (list.length === 0 || list.length < size) break
    offset += list.length
    if (reportedTotal != null && rows.length >= reportedTotal) break
  }

  const total = reportedTotal != null ? reportedTotal : rows.length
  return {
    readings: lastRes ? { ...lastRes, _list: rows, _total: total } : { _list: rows, _total: total },
    readingSampleCountAll: rows.length,
  }
}

/** NamedTelemetryCollection — live-synced equipment rows. */
export const LIVE_EQUIP_USER_TYPE = 'bms_equip_coll'
/** NamedTelemetryCollection — BMS sensor points; display name is usually `bms_points_coll` (02b). */
export const BMS_POINTS_TELEMETRY_USER_TYPE = 'iaf_telemetry_timeseries'
/** NamedUserCollection — Haystack / upload assets (02b). */
export const BMS_ASSETS_USER_TYPE = 'bms_assets'
/** NamedUserCollection — SkySpark rule sparks decoded from `ruleSparkHis(ruleSparks(...))` (02b steps 8–9). */
export const BMS_RULE_SPARKS_USER_TYPE = 'bms_rule_sparks_coll'
/** NamedUserCollection — `ruleSparkExplain`-style text per spark; optional parallel to rule sparks (02b steps 12–13). */
export const BMS_SPARK_EXPLAIN_USER_TYPE = 'bms_spark_explain_coll'
/** NamedUserCollection — SkySpark rule definitions from `readAll(rule)` (or custom Axon) via 02b steps 10–11. */
export const BMS_RULES_CATALOG_USER_TYPE = 'bms_rules_coll'
/** NamedUserCollection — SkySpark point limits/setpoints from equip+points eval (02b steps 6–7 → `bms_point_limits_coll`). */
export const BMS_POINT_LIMITS_USER_TYPE = 'bms_point_limits_coll'

/**
 * Plain copies of platform row objects for debug JSON logging — avoids `toJSON()` on items
 * returning only a subset (e.g. explain fields) when using JSON.stringify / console.
 */
export function plainNamedCollectionRowsForLog(rows) {
  if (!Array.isArray(rows)) return rows
  return rows.map((row) => {
    if (row == null || typeof row !== 'object') return row
    const out = {}
    for (const k in row) {
      out[k] = row[k]
    }
    return out
  })
}

function devLogBmsRuleSparksColl(userType, total, items) {
  if (userType !== BMS_RULE_SPARKS_USER_TYPE) return
  const debug =
    typeof window !== 'undefined' && window.localStorage?.getItem('DEBUG_BMS_RULE_SPARKS') === '1'
  if (process.env.NODE_ENV === 'production' && !debug) return
  console.log(
    '[bms_rule_sparks_coll]',
    JSON.stringify({ total, items: plainNamedCollectionRowsForLog(items) }, null, 2)
  )
}

/**
 * BMS telemetry buckets for Knowledge Graph: equipment, points (time-series), assets.
 * Matches `02b-setupTelemetryDatasource.mjs` named collections.
 */
export const BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES = [
  {
    key: 'equip',
    userType: LIVE_EQUIP_USER_TYPE,
    label: 'BMS equipment',
    description:
      'Live-synced equipment rows from the datasource (`bms_equip_coll`).',
  },
  {
    key: 'points',
    userType: BMS_POINTS_TELEMETRY_USER_TYPE,
    label: 'BMS sensor points / telemetry',
    description:
      'Point items (`getRelatedItems`) plus a small readings sample. Full readings history is not loaded — it can be millions of rows and would block the page.',
    readingSampleSize: 5000,
  },
  {
    key: 'assets',
    userType: BMS_ASSETS_USER_TYPE,
    label: 'BMS assets',
    description: 'Haystack-style named user collection (`bms_assets`) from 02b setup.',
  },
  {
    key: 'rule_sparks',
    userType: BMS_RULE_SPARKS_USER_TYPE,
    label: 'Rule sparks',
    description:
      'SkySpark rule spark history synced to `bms_rule_sparks_coll` (spark_dateTime, spark_duration_hr, asset_ref, rule_ref).',
  },
  {
    key: 'rules_catalog',
    userType: BMS_RULES_CATALOG_USER_TYPE,
    label: 'Rules catalog',
    description:
      'SkySpark rule rows in `bms_rules_coll` (ruleOn, ruleFunc, dis, help) for matching sensors/equipment in the UI.',
  },
]

/**
 * Loads all three BMS telemetry collections (equip, points, assets) for the Knowledge Graph UI.
 * Each entry merges {@link BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES} metadata with {@link loadNamedUserCollectionRelated} results.
 * Failures are isolated per section (`error` string set).
 */
function knowledgeGraphSectionErrorShape(src, err) {
  return {
    ...src,
    collRes: null,
    coll: null,
    related: null,
    readings: null,
    items: [],
    total: 0,
    hasCollection: false,
    readingSampleCount: 0,
    error: err?.message || String(err),
  }
}

async function loadOneKnowledgeGraphSection(ctx, pageSize, src, readingSampleOverride) {
  try {
    const sample =
      readingSampleOverride != null && src.key === 'points'
        ? readingSampleOverride
        : src.readingSampleSize != null && src.readingSampleSize > 0 && !src.fetchAllReadings
          ? src.readingSampleSize
          : null
    const opts = {
      fetchAllRelated: true,
      ...(sample != null && sample > 0 ? { readingSampleSize: sample } : {}),
      ...(src.fetchAllReadings
        ? { fetchAllReadings: true, readingPageSize: src.readingPageSize ?? DEFAULT_READING_CHUNK }
        : {}),
    }
    const summary = await loadNamedUserCollectionRelated(ctx, src.userType, pageSize, opts)
    return { ...src, ...summary, error: undefined }
  } catch (err) {
    return knowledgeGraphSectionErrorShape(src, err)
  }
}

/** Equip + points only (faster first paint); assets are not used by the alert Knowledge Graph. */
const KG_CORE_SOURCE_KEYS = new Set(['equip', 'points'])

/**
 * Loads equip + points telemetry sections for the Knowledge Graph.
 * @param {object} [options]
 * @param {number} [options.pointsReadingSampleSize] — override points sample (smaller = faster).
 */
export async function loadBmsTelemetryKnowledgeGraphCoreSections(ctx, pageSize = 200, options = {}) {
  const { pointsReadingSampleSize } = options
  const sources = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.filter((s) => KG_CORE_SOURCE_KEYS.has(s.key))
  return Promise.all(
    sources.map((src) => loadOneKnowledgeGraphSection(ctx, pageSize, src, pointsReadingSampleSize))
  )
}

/**
 * Loads the BMS assets named collection section only (Haystack / upload assets).
 */
export async function loadBmsTelemetryKnowledgeGraphAssetsSection(ctx, pageSize = 200) {
  const src = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.find((s) => s.key === 'assets')
  if (!src) return null
  return loadOneKnowledgeGraphSection(ctx, pageSize, src, null)
}

/**
 * Paginates all related rows for a named user collection, resolving the parent item even when
 * `_kind: 'collection'` is missing (some projects omit it on the parent item).
 */
async function loadNamedUserCollectionItemsWithParentFallback(ctx, userType, pageSize) {
  let collRes = await IafItemSvc.getNamedUserItems(
    { query: { _userType: userType, _kind: 'collection' } },
    ctx
  )
  let coll = collRes?._list?.[0]
  if (!coll?._userItemId) {
    collRes = await IafItemSvc.getNamedUserItems({ query: { _userType: userType } }, ctx)
    const list = collRes?._list ?? []
    coll =
      list.find((x) => x && x._kind === 'collection') ||
      list.find((x) => x && /collection/i.test(String(x._itemClass || ''))) ||
      list[0]
  }
  if (!coll?._userItemId) {
    devLogBmsRuleSparksColl(userType, 0, [])
    return {
      userType,
      collRes,
      coll: null,
      related: null,
      readings: null,
      items: [],
      total: 0,
      hasCollection: false,
      readingSampleCount: 0,
    }
  }
  const collectionScopeId = asIdString(coll._userItemId)
  if (!collectionScopeId) {
    devLogBmsRuleSparksColl(userType, 0, [])
    return {
      userType,
      collRes,
      coll,
      related: null,
      readings: null,
      items: [],
      total: 0,
      hasCollection: false,
      readingSampleCount: 0,
    }
  }
  const chunk = Math.max(1, pageSize || DEFAULT_RELATED_CHUNK)
  const agg = await fetchAllRelatedItems(collectionScopeId, ctx, chunk)
  devLogBmsRuleSparksColl(userType, agg.total, agg.items)
  return {
    userType,
    collRes,
    coll,
    related: agg.related,
    readings: null,
    items: agg.items,
    total: agg.total,
    hasCollection: true,
    readingSampleCount: 0,
  }
}

/**
 * Loads related items from `bms_rule_sparks_coll` (paginates until all loaded unless opts override).
 * @param {object} ctx — platform context with namespaces
 * @param {number} [pageSize]
 * @param {object} [opts]
 * @param {number} [opts.pageSize] — chunk size for pagination
 */
export async function loadBmsRuleSparksCollection(ctx, pageSize = 500, opts = {}) {
  const size = opts.pageSize != null ? opts.pageSize : pageSize
  const res = await loadNamedUserCollectionItemsWithParentFallback(ctx, BMS_RULE_SPARKS_USER_TYPE, size)
  if (process.env.NODE_ENV !== 'production') {
    console.log(
      '[bms_rule_sparks_coll]',
      JSON.stringify(
        {
          total: res.total,
          items: plainNamedCollectionRowsForLog(res.items ?? []),
          related: res.related
            ? { ...res.related, _list: plainNamedCollectionRowsForLog(res.related._list ?? []) }
            : res.related,
          userType: res.userType,
          hasCollection: res.hasCollection,
        },
        null,
        2
      )
    )
  }
  return res
}

/**
 * Rows from `bms_spark_explain_coll` (SkySpark `ruleSparkExplain` sync via 02b steps 12–13).
 */
export async function loadBmsSparkExplainCollection(ctx, pageSize = 500, opts = {}) {
  const size = opts.pageSize != null ? opts.pageSize : pageSize
  return loadNamedUserCollectionItemsWithParentFallback(ctx, BMS_SPARK_EXPLAIN_USER_TYPE, size)
}

/**
 * Rule definitions from `bms_rules_coll` (see {@link BMS_RULES_CATALOG_USER_TYPE}).
 */
export async function loadBmsRulesCatalogCollection(ctx, pageSize = 500, opts = {}) {
  const size = opts.pageSize != null ? opts.pageSize : pageSize
  return loadNamedUserCollectionItemsWithParentFallback(ctx, BMS_RULES_CATALOG_USER_TYPE, size)
}

/**
 * Point limit rows from `bms_point_limits_coll` (SkySpark sync). Used to compare latest readings to high/low/sp.
 * Resolves the parent collection with a fallback query: some projects omit `_kind: 'collection'` on the item.
 */
export async function loadBmsPointLimitsCollection(ctx, pageSize = 2000, opts = {}) {
  const size = opts.pageSize != null ? opts.pageSize : pageSize
  return loadNamedUserCollectionItemsWithParentFallback(ctx, BMS_POINT_LIMITS_USER_TYPE, size)
}

/**
 * Fetches a single `iaf_telemetry_timeseries` (points) child by Mongo `_id` for merging SkySpark / ipa_data tags
 * (e.g. `hi` / `lo` limits) when the graph payload is not in the cached `getRelatedItems` list.
 */
export async function loadBmsTelemetryPointItemById(ctx, collectionScopeId, pointRow) {
  const cid = asIdString(collectionScopeId)
  if (!ctx?._namespaces?.length || !cid || !pointRow?._id) return null
  const id = String(pointRow._id)
  try {
    const res = await IafItemSvc.getRelatedItems(
      cid,
      { query: { _id: id } },
      ctx,
      { page: { _pageSize: 1 } }
    )
    return res?._list?.[0] ?? null
  } catch {
    return null
  }
}

/** Placeholder until {@link loadBmsTelemetryKnowledgeGraphAssetsSection} finishes (no error — not loaded yet). */
export function emptyPendingAssetsKnowledgeGraphSection() {
  const src = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.find((s) => s.key === 'assets')
  return {
    ...src,
    collRes: null,
    coll: null,
    related: null,
    readings: null,
    items: [],
    total: 0,
    hasCollection: false,
    readingSampleCount: 0,
    error: undefined,
  }
}

export async function loadBmsTelemetryKnowledgeGraphSections(ctx, pageSize = 200) {
  const results = await Promise.all(
    BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.map((src) => loadOneKnowledgeGraphSection(ctx, pageSize, src, null))
  )
  return results
}

/**
 * Same as {@link loadBmsTelemetryKnowledgeGraphSections} after resolving current project namespaces.
 */
export async function loadBmsTelemetryKnowledgeGraphSectionsForCurrentProject(pageSize = 200) {
  const project = await IafProj.getCurrent()
  if (!project?._namespaces?.length) {
    return { noProject: true, sections: [] }
  }
  const ctx = normalizeCtxNamespaces(project)
  const sections = await loadBmsTelemetryKnowledgeGraphSections(ctx, pageSize)
  return { noProject: false, ctx, sections }
}

/** Haystack / platform fields are often strings, numbers, or { val, display } — always stringify for UI + URLs. */
export function asDisplayString(v) {
  if (v == null) return ''
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (typeof v === 'object') {
    if (typeof v.display === 'string') return v.display
    if (typeof v.val === 'string' || typeof v.val === 'number') return String(v.val)
  }
  return ''
}

/** Collection / orchestrator ids may be UUID strings or wrapped refs. */
export function asIdString(id) {
  if (id == null) return ''
  if (typeof id === 'string' || typeof id === 'number') return String(id)
  if (typeof id === 'object') {
    const inner = asDisplayString(id.val) || asDisplayString(id.id) || asDisplayString(id._id)
    if (inner) return inner
  }
  return ''
}

export function normalizeCtxNamespaces(project) {
  const ns = project?._namespaces
  if (ns == null) return { _namespaces: [] }
  if (Array.isArray(ns)) {
    return {
      _namespaces: ns.map((x) => (typeof x === 'string' ? x : asDisplayString(x) || String(x))),
    }
  }
  if (typeof ns === 'string') return { _namespaces: [ns] }
  return { _namespaces: [] }
}

/**
 * Loads related rows for any named user / telemetry collection by `_userType`.
 * @param {object} [opts]
 * @param {boolean} [opts.fetchAllRelated] — if true, requests pages of size `pageSize` until all related items are loaded.
 * @param {number} [opts.readingSampleSize] — if set and `fetchAllReadings` is not true, fetches one page of readings.
 * @param {boolean} [opts.fetchAllReadings] — paginate `getRelatedReadingItems` until all rows are loaded.
 * @param {number} [opts.readingPageSize] — chunk size when `fetchAllReadings` (default 500).
 */
export async function loadNamedUserCollectionRelated(ctx, _userType, pageSize = 200, opts = {}) {
  const collRes = await IafItemSvc.getNamedUserItems(
    { query: { _userType, _kind: 'collection' } },
    ctx
  )

  const coll = collRes?._list?.[0]
  if (!coll?._userItemId) {
    devLogBmsRuleSparksColl(_userType, 0, [])
    return {
      userType: _userType,
      collRes,
      coll: null,
      related: null,
      readings: null,
      items: [],
      total: 0,
      hasCollection: false,
      readingSampleCount: 0,
    }
  }
  const collectionScopeId = asIdString(coll._userItemId)
  if (!collectionScopeId) {
    devLogBmsRuleSparksColl(_userType, 0, [])
    return {
      userType: _userType,
      collRes,
      coll,
      related: null,
      readings: null,
      items: [],
      total: 0,
      hasCollection: false,
      readingSampleCount: 0,
    }
  }

  let related
  let items
  let total

  if (opts.fetchAllRelated) {
    const chunk = Math.max(1, pageSize || DEFAULT_RELATED_CHUNK)
    const agg = await fetchAllRelatedItems(collectionScopeId, ctx, chunk)
    related = agg.related
    items = agg.items
    total = agg.total
  } else {
    related = await IafItemSvc.getRelatedItems(collectionScopeId, { query: {} }, ctx, {
      page: { _pageSize: pageSize },
    })
    items = related?._list ?? []
    total = related?._total ?? items.length
  }

  let readings = null
  let readingSampleCount = 0
  if (opts.fetchAllReadings) {
    try {
      const rChunk = opts.readingPageSize ?? DEFAULT_READING_CHUNK
      const rAgg = await fetchAllReadings(collectionScopeId, ctx, rChunk)
      readings = rAgg.readings
      readingSampleCount = rAgg.readingSampleCountAll
    } catch {
      readings = null
      readingSampleCount = 0
    }
  } else {
    const sample = opts.readingSampleSize
    if (sample != null && sample > 0) {
      try {
        readings = await IafItemSvc.getRelatedReadingItems(collectionScopeId, { query: {} }, ctx, {
          page: { _pageSize: sample },
        })
        readingSampleCount = readings?._list?.length ?? 0
      } catch {
        readings = null
        readingSampleCount = 0
      }
    }
  }

  devLogBmsRuleSparksColl(_userType, total, items)

  return {
    userType: _userType,
    collRes,
    coll,
    related,
    readings,
    items,
    total,
    hasCollection: true,
    readingSampleCount,
  }
}

function readingStableKey(row) {
  if (!row || typeof row !== 'object') return ''
  if (row._id != null && String(row._id).trim()) return `id:${String(row._id).trim()}`
  const md = row._tsMetadata || {}
  const tel = md._telItemId != null ? String(md._telItemId).trim() : ''
  const src = md._sourceId != null ? String(md._sourceId).trim() : ''
  const ts = row._ts != null ? String(row._ts).trim() : ''
  const val = row.val != null ? String(row.val) : ''
  return [tel, src, ts, val].filter(Boolean).join('|')
}

/**
 * Single-query match for one telemetry point id (Mongo point `_id`, Haystack ref, etc.).
 * Replaces three parallel tail fetches (`_telItemId`, `_sourceId`, `pointId`) that returned the same stream.
 */
function telemetryPointIdTailQuery(id) {
  const s = id != null ? String(id).trim() : ''
  if (!s) return null
  return {
    $or: [
      { '_tsMetadata._telItemId': s },
      { '_tsMetadata._sourceId': s },
      { '_tsMetadata.pointId': s },
    ],
  }
}

async function fetchReadingsBySinglePoint(collectionScopeId, ctx, query, pageSize) {
  const rows = []
  let offset = 0
  let reportedTotal = null
  const size = Math.max(1, pageSize || 200)
  for (;;) {
    const res = await IafItemSvc.getRelatedReadingItems(collectionScopeId, { query }, ctx, {
      page: { _pageSize: size, _offset: offset },
    })
    const list = res?._list ?? []
    if (reportedTotal == null && res?._total != null) reportedTotal = res._total
    rows.push(...list)
    if (list.length === 0 || list.length < size) break
    offset += list.length
    if (reportedTotal != null && rows.length >= reportedTotal) break
  }
  return rows
}

/** When `_total` is missing, read from offset 0 only up to this many rows (avoids scanning millions). */
async function fetchReadingsBySinglePointCapped(collectionScopeId, ctx, query, pageSize, maxRows) {
  const rows = []
  let offset = 0
  const size = Math.max(1, pageSize || 200)
  const cap = Math.max(1, maxRows || 1)
  const maxPages = Math.min(50, Math.ceil(cap / size) + 2)
  let pages = 0
  while (rows.length < cap && pages < maxPages) {
    pages += 1
    const chunk = Math.min(size, cap - rows.length)
    const res = await IafItemSvc.getRelatedReadingItems(collectionScopeId, { query }, ctx, {
      page: { _pageSize: chunk, _offset: offset },
    })
    const list = res?._list ?? []
    if (!list.length) break
    rows.push(...list)
    offset += list.length
    if (list.length < chunk) break
  }
  return rows
}

/**
 * Fetches up to `tailMaxRows` readings from the end of one sensor’s stream (by Item Service `_total` + offset).
 * Assumes readings are ordered oldest→newest so the last rows are the newest — typical for appended time-series.
 */
async function fetchReadingTailForQuery(collectionScopeId, ctx, query, tailMaxRows, pageChunk) {
  const peek = await IafItemSvc.getRelatedReadingItems(collectionScopeId, { query }, ctx, {
    page: { _pageSize: 1, _offset: 0 },
  })
  const peekList = peek?._list ?? []
  const total =
    peek?._total != null && Number.isFinite(Number(peek._total)) ? Number(peek._total) : Number.NaN

  if (!Number.isFinite(total) || total < 0) {
    return fetchReadingsBySinglePointCapped(collectionScopeId, ctx, query, pageChunk, tailMaxRows)
  }
  if (total === 0) return peekList.length ? peekList : []

  const want = Math.min(Math.max(1, tailMaxRows), total)
  const startOffset = Math.max(0, total - want)
  const rows = []
  let offset = startOffset
  const cap = Math.max(1, pageChunk || DEFAULT_READING_CHUNK)
  while (rows.length < want) {
    const chunkSize = Math.min(cap, want - rows.length, total - offset)
    if (chunkSize <= 0) break
    const res = await IafItemSvc.getRelatedReadingItems(collectionScopeId, { query }, ctx, {
      page: { _pageSize: chunkSize, _offset: offset },
    })
    const list = res?._list ?? []
    if (!list.length) break
    rows.push(...list)
    offset += list.length
    if (list.length < chunkSize) break
  }
  return rows
}

/**
 * Load a single telemetry reading document by row id (same related-readings collection as tail/list fetches).
 * Use to compare list projection vs full document (`val` / `ipa_data` may appear here but not in paged lists).
 *
 * @param {object} ctx — namespace context from `normalizeCtxNamespaces(project)`
 * @param {string} collectionScopeId — points collection `_userItemId` (telemetry readings scope)
 * @param {string} readingRowId — platform id, e.g. `69ded5c3b5d5841c11f83458`
 * @returns {Promise<object|null>}
 */
export async function loadTelemetryReadingRowById(ctx, collectionScopeId, readingRowId) {
  const scope = collectionScopeId != null ? String(collectionScopeId).trim() : ''
  const id = readingRowId != null ? String(readingRowId).trim() : ''
  if (!scope || !id) return null

  const peek = async (query) => {
    const res = await IafItemSvc.getRelatedReadingItems(scope, { query }, ctx, {
      page: { _pageSize: 5, _offset: 0 },
    })
    const list = res?._list ?? []
    return list[0] ?? null
  }

  let row = await peek({ _id: id })
  if (!row) row = await peek({ _userItemId: id })
  return row
}

/**
 * Targeted load for graph panels and charts: only the **newest** `tailMaxRows` per sensor (plus one peek per sensor),
 * instead of paging through entire history. Merge with the page-load reading sample for full coverage.
 */
export async function loadTailReadingsForPointKeys(
  ctx,
  collectionScopeId,
  pointIds = [],
  pointSourceIds = [],
  tailMaxRows = 4000,
  pageChunk = 500,
  queryConcurrency = 8
) {
  const uniquePointIds = [...new Set((pointIds || []).map((x) => String(x || '').trim()).filter(Boolean))]
  const uniquePointSourceIds = [...new Set((pointSourceIds || []).map((x) => String(x || '').trim()).filter(Boolean))]
  const uniqueTelIds = [...new Set([...uniquePointIds, ...uniquePointSourceIds])]
  const tasks = uniqueTelIds
    .map((id) => {
      const query = telemetryPointIdTailQuery(id)
      return query ? { query } : null
    })
    .filter(Boolean)

  const dedupe = new Set()
  const all = []
  const conc = Math.max(1, queryConcurrency || 8)

  for (let i = 0; i < tasks.length; i += conc) {
    const batch = tasks.slice(i, i + conc)
    const batchRows = await Promise.all(
      batch.map((t) => fetchReadingTailForQuery(collectionScopeId, ctx, t.query, tailMaxRows, pageChunk))
    )
    for (const rows of batchRows) {
      for (const r of rows) {
        const k = readingStableKey(r)
        if (!k || dedupe.has(k)) continue
        dedupe.add(k)
        all.push(r)
      }
    }
  }

  return {
    _list: all,
    _total: all.length,
  }
}

/**
 * Chunked, targeted readings load for selected graph center.
 * Resolves after all matched point ids (and source ids fallback) have been paged.
 * @param {object} [loadOptions]
 * @param {number} [loadOptions.tailMaxRows] — if set, only fetch the last N rows per sensor (fast); omit for full history.
 */
export async function loadReadingsForPointKeys(
  ctx,
  collectionScopeId,
  pointIds = [],
  pointSourceIds = [],
  pageSize = 200,
  loadOptions = null
) {
  const tailMaxRows = loadOptions?.tailMaxRows
  if (typeof tailMaxRows === 'number' && tailMaxRows > 0) {
    return loadTailReadingsForPointKeys(
      ctx,
      collectionScopeId,
      pointIds,
      pointSourceIds,
      tailMaxRows,
      pageSize
    )
  }

  const uniquePointIds = [...new Set((pointIds || []).map((x) => String(x || '').trim()).filter(Boolean))]
  const uniquePointSourceIds = [...new Set((pointSourceIds || []).map((x) => String(x || '').trim()).filter(Boolean))]
  const dedupe = new Set()
  const all = []

  for (const pointId of uniquePointIds) {
    const rows = await fetchReadingsBySinglePoint(
      collectionScopeId,
      ctx,
      { '_tsMetadata._telItemId': pointId },
      pageSize
    )
    for (const r of rows) {
      const k = readingStableKey(r)
      if (!k || dedupe.has(k)) continue
      dedupe.add(k)
      all.push(r)
    }
  }

  for (const pointSourceId of uniquePointSourceIds) {
    const rows = await fetchReadingsBySinglePoint(
      collectionScopeId,
      ctx,
      { '_tsMetadata._sourceId': pointSourceId },
      pageSize
    )
    for (const r of rows) {
      const k = readingStableKey(r)
      if (!k || dedupe.has(k)) continue
      dedupe.add(k)
      all.push(r)
    }
  }

  return {
    _list: all,
    _total: all.length,
  }
}

/**
 * Loads related items from the live BMS equipment named user collection (`bms_equip_coll`).
 */
export async function loadBmsEquipColl(ctx, pageSize = 200) {
  return loadNamedUserCollectionRelated(ctx, LIVE_EQUIP_USER_TYPE, pageSize)
}

/**
 * Resolves the current project and loads `bms_equip_coll` rows.
 * When there is no active project with namespaces, returns `noProject: true` and empty items.
 */
export async function loadBmsEquipCollForCurrentProject(pageSize = 200) {
  const project = await IafProj.getCurrent()
  if (!project?._namespaces?.length) {
    return {
      noProject: true,
      collRes: null,
      coll: null,
      related: null,
      items: [],
      total: 0,
      hasCollection: false,
    }
  }
  const ctx = normalizeCtxNamespaces(project)
  const summary = await loadBmsEquipColl(ctx, pageSize)
  return { ...summary, noProject: false }
}
