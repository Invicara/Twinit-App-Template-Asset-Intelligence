import { IafItemSvc } from '@dtplatform/platform-api'

import {
  BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES,
  asIdString,
  emptyPendingAssetsKnowledgeGraphSection,
  loadBmsTelemetryKnowledgeGraphAssetsSection,
  loadBmsTelemetryKnowledgeGraphCoreSections,
  loadBmsTelemetryKnowledgeGraphSections,
} from './bmsEquipmentData'

const STORAGE_KEY_PREFIX = 'aia:kg:bmsTelemetry:'
const CACHE_VERSION = 1
/** Skip fingerprint probes if memory cache was written recently (faster return visit in same tab). */
const KG_MEMORY_TRUST_MS = 3 * 60 * 1000

/** In-memory copy avoids re-parsing JSON on every navigation. */
const memoryCache = new Map()

/** When a new progressive load starts for `key`, bump so a stale background completion does not write cache. */
const progressiveGenByKey = new Map()

function bumpProgressiveGen(key) {
  const n = (progressiveGenByKey.get(key) || 0) + 1
  progressiveGenByKey.set(key, n)
  return n
}

/** Same {@link Promise} as the in-flight assets load so remounts can subscribe to `onAssetsSectionLoaded`. */
const assetsFlightByKey = new Map()

export function cacheKeyForKnowledgeGraph(ctx, pageSize) {
  const ns = ctx?._namespaces
  const nsPart = Array.isArray(ns) ? [...ns].sort().join('|') : ''
  return `${STORAGE_KEY_PREFIX}v${CACHE_VERSION}:${nsPart}:${pageSize}`
}

/**
 * Cheap per-section snapshot: collection id + related count + optional reading count.
 * When any of these differ, full loads run again.
 */
async function collectFingerprints(ctx) {
  return Promise.all(
    BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.map(async (src) => {
      const base = { userType: src.userType, collId: '', relatedTotal: 0, readingTotal: null }
      try {
        const collRes = await IafItemSvc.getNamedUserItems(
          { query: { _userType: src.userType, _kind: 'collection' } },
          ctx
        )
        const coll = collRes?._list?.[0]
        if (!coll?._userItemId) {
          return { ...base, missing: true }
        }
        const cid = asIdString(coll._userItemId)
        if (!cid) return { ...base, missing: true }

        const relPeek = await IafItemSvc.getRelatedItems(cid, { query: {} }, ctx, {
          page: { _pageSize: 1, _offset: 0 },
        })
        const relatedTotal = relPeek?._total ?? relPeek?._list?.length ?? 0

        let readingTotal = null
        if (src.fetchAllReadings) {
          try {
            const readPeek = await IafItemSvc.getRelatedReadingItems(cid, { query: {} }, ctx, {
              page: { _pageSize: 1, _offset: 0 },
            })
            readingTotal = readPeek?._total ?? readPeek?._list?.length ?? 0
          } catch {
            readingTotal = 0
          }
        } else if (src.readingSampleSize != null && src.readingSampleSize > 0) {
          readingTotal = null
        }

        return {
          userType: src.userType,
          collId: cid,
          relatedTotal,
          readingTotal,
          missing: false,
        }
      } catch {
        return { ...base, missing: true }
      }
    })
  )
}

function fingerprintsEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (x.userType !== y.userType) return false
    if (!!x.missing !== !!y.missing) return false
    if (x.collId !== y.collId) return false
    if (x.relatedTotal !== y.relatedTotal) return false
    const xr = x.readingTotal
    const yr = y.readingTotal
    if (xr == null && yr == null) continue
    if (xr !== yr) return false
  }
  return true
}

function readStorage(key) {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.v !== CACHE_VERSION || !parsed?.fingerprints || !parsed?.sections) return null
    return parsed
  } catch {
    return null
  }
}

function writeStorage(key, payload) {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        v: CACHE_VERSION,
        savedAt: payload.savedAt ?? Date.now(),
        fingerprints: payload.fingerprints,
        sections: payload.sections,
      })
    )
  } catch (e) {
    if (e?.name === 'QuotaExceededError' || e?.code === 22) {
      try {
        sessionStorage.removeItem(key)
      } catch {
        /* ignore */
      }
    }
  }
}

export function invalidateKnowledgeGraphTelemetryCache(ctx, pageSize = 200) {
  const key = cacheKeyForKnowledgeGraph(ctx, pageSize)
  memoryCache.delete(key)
  assetsFlightByKey.delete(key)
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
}

function maybeResubscribeAssetsFlight(key, mem, onAssetsSectionLoaded) {
  if (!mem?.assetsPending || !onAssetsSectionLoaded) return
  const flight = assetsFlightByKey.get(key)
  if (flight && flight.gen === mem.loadGen) {
    void flight.promise
      .then((assetsSection) => {
        if (progressiveGenByKey.get(key) !== flight.gen) return
        try {
          onAssetsSectionLoaded(assetsSection)
        } catch (e) {
          console.warn('[bmsTelemetryKnowledgeGraphCache] onAssetsSectionLoaded failed:', e)
        }
      })
      .catch((err) => {
        if (progressiveGenByKey.get(key) !== flight.gen) return
        const src = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.find((s) => s.key === 'assets')
        const fail = src
          ? {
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
          : null
        if (!fail) return
        try {
          onAssetsSectionLoaded(fail)
        } catch (e) {
          console.warn('[bmsTelemetryKnowledgeGraphCache] onAssetsSectionLoaded failed:', e)
        }
      })
  }
}

/**
 * Returns cached Knowledge Graph sections when fingerprints match; otherwise loads via
 * {@link loadBmsTelemetryKnowledgeGraphSections} and updates cache.
 *
 * @param {object} ctx - Namespaced platform ctx
 * @param {number} [pageSize=200] - Chunk size for full loads (must match prior cache key)
 * @param {object} [options]
 * @param {boolean} [options.forceRefresh] - Skip cache read; still writes fresh cache
 * @param {boolean} [options.progressiveAssets=true] - On miss: return equip+points first, load assets in background (no extra UI loading state)
 * @param {(section: object) => void} [options.onAssetsSectionLoaded] - Called when assets section is ready (merge into state)
 * @param {number} [options.pointsReadingSampleSize] - Points reading sample when progressive (default: same as source, usually 5000)
 * @returns {Promise<{ sections: Array, fromCache: boolean, assetsPending?: boolean }>}
 */
export async function loadBmsTelemetryKnowledgeGraphSectionsWithCache(ctx, pageSize = 200, options = {}) {
  const forceRefresh = !!options.forceRefresh
  const progressiveAssets = options.progressiveAssets !== false
  const onAssetsSectionLoaded = options.onAssetsSectionLoaded
  const pointsSrc = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.find((s) => s.key === 'points')
  const defaultPointsSample = pointsSrc?.readingSampleSize ?? 5000
  const pointsReadingSampleSize =
    options.pointsReadingSampleSize != null ? options.pointsReadingSampleSize : defaultPointsSample
  const key = cacheKeyForKnowledgeGraph(ctx, pageSize)

  if (!forceRefresh) {
    const memFast = memoryCache.get(key)
    if (
      memFast?.sections?.length &&
      Date.now() - (memFast.savedAt ?? 0) < KG_MEMORY_TRUST_MS
    ) {
      maybeResubscribeAssetsFlight(key, memFast, onAssetsSectionLoaded)
      return { sections: memFast.sections, fromCache: true, fingerprints: memFast.fingerprints }
    }
  }

  const fingerprints = await collectFingerprints(ctx)

  if (!forceRefresh) {
    const mem = memoryCache.get(key)
    if (mem && fingerprintsEqual(mem.fingerprints, fingerprints)) {
      maybeResubscribeAssetsFlight(key, mem, onAssetsSectionLoaded)
      return { sections: mem.sections, fromCache: true, fingerprints }
    }

    const stored = readStorage(key)
    if (stored && fingerprintsEqual(stored.fingerprints, fingerprints)) {
      memoryCache.set(key, {
        fingerprints: stored.fingerprints,
        sections: stored.sections,
        savedAt: stored.savedAt || Date.now(),
      })
      return { sections: stored.sections, fromCache: true, fingerprints }
    }
  }

  if (progressiveAssets) {
    const gen = bumpProgressiveGen(key)
    /** Start assets immediately so it overlaps equip+points (same parallelism as legacy `Promise.all` of three sections). */
    const assetsPromise = loadBmsTelemetryKnowledgeGraphAssetsSection(ctx, pageSize)
    assetsFlightByKey.set(key, { gen, promise: assetsPromise })

    const core = await loadBmsTelemetryKnowledgeGraphCoreSections(ctx, pageSize, {
      pointsReadingSampleSize,
    })
    const assetsStub = emptyPendingAssetsKnowledgeGraphSection()
    const partialSections = [...core, assetsStub]

    memoryCache.set(key, {
      fingerprints,
      sections: partialSections,
      assetsPending: true,
      loadGen: gen,
      savedAt: Date.now(),
    })

    void assetsPromise
      .then((assetsSection) => {
        if (progressiveGenByKey.get(key) !== gen) return
        assetsFlightByKey.delete(key)
        const fullSections = [...core, assetsSection]
        const entry = { fingerprints, sections: fullSections, savedAt: Date.now() }
        memoryCache.set(key, entry)
        writeStorage(key, entry)
        try {
          onAssetsSectionLoaded?.(assetsSection)
        } catch (e) {
          console.warn('[bmsTelemetryKnowledgeGraphCache] onAssetsSectionLoaded failed:', e)
        }
      })
      .catch((err) => {
        if (progressiveGenByKey.get(key) !== gen) return
        assetsFlightByKey.delete(key)
        const src = BMS_TELEMETRY_KNOWLEDGE_GRAPH_SOURCES.find((s) => s.key === 'assets')
        const fail = src
          ? {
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
          : null
        if (!fail) return
        const fullSections = [...core, fail]
        const entry = { fingerprints, sections: fullSections, savedAt: Date.now() }
        memoryCache.set(key, entry)
        writeStorage(key, entry)
        try {
          onAssetsSectionLoaded?.(fail)
        } catch (e) {
          console.warn('[bmsTelemetryKnowledgeGraphCache] onAssetsSectionLoaded failed:', e)
        }
      })

    return { sections: partialSections, fromCache: false, fingerprints, assetsPending: true }
  }

  const sections = await loadBmsTelemetryKnowledgeGraphSections(ctx, pageSize)
  const entry = { fingerprints, sections, savedAt: Date.now() }
  memoryCache.set(key, entry)
  writeStorage(key, entry)

  return { sections, fromCache: false, fingerprints }
}
