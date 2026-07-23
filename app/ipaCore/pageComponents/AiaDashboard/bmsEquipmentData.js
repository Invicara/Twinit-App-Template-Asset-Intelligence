import { IafItemSvc, IafProj } from '@dtplatform/platform-api'

/** NamedTelemetryCollection — live-synced equipment rows. */
export const LIVE_EQUIP_USER_TYPE = 'bms_equip_coll'
/** NamedTelemetryCollection — BMS sensor points; display name is usually `bms_points_coll` (02b). */
export const BMS_POINTS_TELEMETRY_USER_TYPE = 'iaf_telemetry_timeseries'
/** NamedUserCollection — Haystack / upload assets (02b). */
export const BMS_ASSETS_USER_TYPE = 'bms_assets'
/** NamedUserCollection — SkySpark rule sparks (02b steps 8–9). */
export const BMS_RULE_SPARKS_USER_TYPE = 'bms_rule_sparks_coll'
/** NamedUserCollection — SkySpark rules catalog (02b steps 10–11). */
export const BMS_RULES_CATALOG_USER_TYPE = 'bms_rules_coll'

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
      'Point items + time-series readings; `_userType` is `iaf_telemetry_timeseries` (display name `bms_points_coll`).',
    readingSampleSize: 20,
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
      'SkySpark rule spark history in `bms_rule_sparks_coll` (spark_dateTime, spark_duration_hr, asset_ref, rule_ref).',
  },
  {
    key: 'rules_catalog',
    userType: BMS_RULES_CATALOG_USER_TYPE,
    label: 'Rules catalog',
    description: 'SkySpark `readAll(rule)` rows in `bms_rules_coll` (ruleOn, ruleFunc, dis).',
  },
]

/**
 * Loads all three BMS telemetry collections (equip, points, assets) for the Knowledge Graph UI.
 * Each entry merges {@link BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES} metadata with {@link loadNamedUserCollectionRelated} results.
 * Failures are isolated per section (`error` string set).
 */
export async function loadBmsTelemetryKnowledgeGraphSections(ctx, pageSize = 200) {
  const results = await Promise.all(
    BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.map(async (src) => {
      try {
        const opts = src.readingSampleSize ? { readingSampleSize: src.readingSampleSize } : {}
        const summary = await loadNamedUserCollectionRelated(ctx, src.userType, pageSize, opts)
        return { ...src, ...summary, error: undefined }
      } catch (err) {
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
    })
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
 * @param {number} [opts.readingSampleSize] — if set, also fetches a page of `getRelatedReadingItems` (for time-series collections).
 */
export async function loadNamedUserCollectionRelated(ctx, _userType, pageSize = 200, opts = {}) {
  const collRes = await IafItemSvc.getNamedUserItems(
    { query: { _userType, _kind: 'collection' } },
    ctx
  )
  const coll = collRes?._list?.[0]
  if (!coll?._userItemId) {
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

  const related = await IafItemSvc.getRelatedItems(
    collectionScopeId,
    { query: {} },
    ctx,
    { page: { _pageSize: pageSize } }
  )
  const items = related?._list ?? []
  const total = related?._total ?? items.length

  let readings = null
  let readingSampleCount = 0
  const sample = opts.readingSampleSize
  if (sample != null && sample > 0) {
    try {
      readings = await IafItemSvc.getRelatedReadingItems(
        collectionScopeId,
        { query: {} },
        ctx,
        { page: { _pageSize: sample } }
      )
      readingSampleCount = readings?._list?.length ?? 0
    } catch {
      readings = null
      readingSampleCount = 0
    }
  }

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

/**
 * Loads related items from the live BMS equipment named user collection (`bms_equip_coll`).
 */
export async function loadBmsEquipColl(ctx, pageSize = 200) {
  return loadNamedUserCollectionRelated(ctx, LIVE_EQUIP_USER_TYPE, pageSize)
}

/** Related items from `bms_rule_sparks_coll` (single page; increase pageSize if needed). */
export async function loadBmsRuleSparksCollection(ctx, pageSize = 500) {
  return loadNamedUserCollectionRelated(ctx, BMS_RULE_SPARKS_USER_TYPE, pageSize)
}

export async function loadBmsRulesCatalogCollection(ctx, pageSize = 500) {
  return loadNamedUserCollectionRelated(ctx, BMS_RULES_CATALOG_USER_TYPE, pageSize)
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
