/*
 * useItemServiceData.js
 *
 * Custom React hook that discovers and fetches all NamedUser / NamedTelemetry
 * collections from the Twinit Item Service for the current project.
 * Returns collections, items, telemetry readings, derived schemas, and
 * inferred relationships — consumed by LiveSeedDataViewerComponent.
 *
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { IafItemSvc, IafProj } from '@dtplatform/platform-api'

const INTERNAL_USER_TYPE_PREFIXES = new Set([
  'aia_dashboard',
  'bimpk_',
])

const ALLOWED_IAF_USER_TYPES = new Set([
  'iaf_telemetry_timeseries',
])

const isInternalCollection = (coll) => {
  const ut = (coll._userType || '').toLowerCase()
  if (ALLOWED_IAF_USER_TYPES.has(ut)) return false
  for (const prefix of INTERNAL_USER_TYPE_PREFIXES) {
    if (ut.startsWith(prefix)) return true
  }
  if (ut.startsWith('iaf_')) return true
  return false
}

// ITEMS_PER_PAGE: Page size passed to IafItemSvc.getRelatedItems when fetching collection items
const ITEMS_PER_PAGE = 500

const VISIBLE_UNDERSCORE_KEYS = new Set(['_sourceId', '_equipmentId'])

const extractProperties = (items) => {
  if (!items || items.length === 0) return []
  const keySet = new Set()
  items.forEach(item => {
    Object.keys(item).forEach(key => {
      if (key.startsWith('_') && !VISIBLE_UNDERSCORE_KEYS.has(key)) return
      keySet.add(key)
    })
  })
  return Array.from(keySet)
}

// classifyProperty: Heuristically labels a property as 'numeric', 'categorical', or 'text' for chart selection
const classifyProperty = (items, key) => {
  const values = items.map(i => i[key]).filter(v => v != null)
  if (values.length === 0) return 'unknown'

  const allNumbers = values.every(v => typeof v === 'number' || (!isNaN(Number(v)) && typeof v === 'string' && v.trim() !== ''))
  if (allNumbers && values.length > 3) return 'numeric'

  const unique = new Set(values.map(String))
  if (unique.size <= 20 && unique.size >= 2 && unique.size < values.length * 0.8) return 'categorical'

  return 'text'
}

// buildChartData: Generates up to 2 chart configs (pie or bar) from the first categorical properties found in items
const buildChartData = (items, properties) => {
  const charts = []

  for (const prop of properties) {
    const classification = classifyProperty(items, prop)
    if (classification !== 'categorical') continue

    const counts = {}
    items.forEach(item => {
      const val = item[prop] != null ? String(item[prop]) : 'Unknown'
      counts[val] = (counts[val] || 0) + 1
    })

    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1])

    if (entries.length <= 6) {
      charts.push({
        type: 'pie',
        title: `By ${prop}`,
        property: prop,
        data: entries.map(([id, value]) => ({ id, value, label: id })),
      })
    } else {
      charts.push({
        type: 'bar',
        title: `By ${prop}`,
        property: prop,
        data: entries.map(([label, count]) => ({ label, count })),
      })
    }

    if (charts.length >= 2) break
  }

  return charts
}

// useItemServiceData: Discovers all project collections, fetches items/readings, and derives schemas on mount
const useItemServiceData = () => {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [collections, setCollections] = useState([])
  const [collectionData, setCollectionData] = useState({})
  const [telemetryReadings, setTelemetryReadings] = useState({})
  const [schemas, setSchemas] = useState({ itemTypes: [], readingTypes: [] })
  const [relationships, setRelationships] = useState([])
  const ctxRef = useRef(null)
  const loadedRef = useRef(false)

  // getCtx: Lazy-initialises and caches the { _namespaces } context from IafProj.getCurrent()
  const getCtx = useCallback(async () => {
    if (ctxRef.current) return ctxRef.current
    const project = await IafProj.getCurrent()
    ctxRef.current = { _namespaces: project._namespaces }
    return ctxRef.current
  }, [])

  // fetchCollections: Queries IafItemSvc.getNamedUserItems and filters out internal/platform collections
  const fetchCollections = useCallback(async () => {
    const ctx = await getCtx()
    const result = await IafItemSvc.getNamedUserItems({ query: {} }, ctx)
    const allColls = result._list || []
    return allColls.filter(c => !isInternalCollection(c))
  }, [getCtx])

  // fetchItemsForCollection: Retrieves all related items for a collection using IafItemSvc.getRelatedItems with pagination
  const fetchItemsForCollection = useCallback(async (coll) => {
    try {
      const result = await IafItemSvc.getRelatedItems(
        coll._userItemId,
        { query: {} },
        null,
        { page: { _pageSize: ITEMS_PER_PAGE, getAllItems: true } }
      )
      return {
        items: result._list || [],
        total: result._total || 0,
      }
    } catch (err) {
      console.warn(`Failed to fetch items for ${coll._name}:`, err.message)
      return { items: [], total: 0 }
    }
  }, [])

  // fetchReadings: Fetches telemetry readings for a NamedTelemetryCollection via IafItemSvc.getRelatedReadingItems
  const fetchReadings = useCallback(async (coll) => {
    try {
      const ctx = await getCtx()
      const result = await IafItemSvc.getRelatedReadingItems(
        coll._userItemId,
        undefined,
        ctx,
        undefined
      )
      return result._list || []
    } catch (err) {
      console.warn(`Failed to fetch readings for ${coll._name}:`, err.message)
      return []
    }
  }, [getCtx])

  // deriveSchemas: Builds itemTypes, readingTypes, and inter-collection relationships from collection metadata and items
  const deriveSchemas = useCallback((colls, dataMap) => {
    const itemTypes = []
    const readingTypes = []
    const rels = []

    colls.forEach(coll => {
      const types = coll._itemTypes || []
      const data = dataMap[coll._userItemId]
      const properties = data ? extractProperties(data.items) : []

      types.forEach(typeName => {
        if (!itemTypes.find(t => t.name === typeName)) {
          itemTypes.push({
            name: typeName,
            collection: coll._userType || coll._name,
            collectionName: coll._name,
            properties,
          })
        }
      })

      const rTypes = coll._readingTypes || []
      rTypes.forEach(rt => {
        if (!readingTypes.find(t => t.name === rt)) {
          readingTypes.push({ name: rt })
        }
      })
    })

    colls.forEach(coll => {
      const types = coll._itemTypes || []
      types.forEach(typeName => {
        colls.forEach(otherColl => {
          if (otherColl._userItemId === coll._userItemId) return
          const otherTypes = otherColl._itemTypes || []
          otherTypes.forEach(otherType => {
            const relKey = `${typeName}->${otherType}`
            if (!rels.find(r => r._key === relKey)) {
              rels.push({ _key: relKey, from: typeName, to: otherType, label: 'related' })
            }
          })
        })
      })
    })

    return { itemTypes, readingTypes, relationships: rels }
  }, [])

  // loadAll: Orchestrates the full data fetch — collections → items → readings → schemas, runs once on mount
  const loadAll = useCallback(async () => {
    if (loadedRef.current) return
    loadedRef.current = true

    setLoading(true)
    setError(null)

    try {
      const colls = await fetchCollections()
      setCollections(colls)

      if (colls.length === 0) {
        setLoading(false)
        return
      }

      const dataMap = {}
      const readingsMap = {}

      const fetchPromises = colls.map(async (coll) => {
        const data = await fetchItemsForCollection(coll)
        dataMap[coll._userItemId] = data

        const isTelemetry = !!coll._tsProperties
        if (isTelemetry && data.items.length > 0) {
          const readings = await fetchReadings(coll)
          readingsMap[coll._userItemId] = readings
        }
      })

      await Promise.all(fetchPromises)

      setCollectionData(dataMap)
      setTelemetryReadings(readingsMap)

      const schemaInfo = deriveSchemas(colls, dataMap)
      setSchemas({ itemTypes: schemaInfo.itemTypes, readingTypes: schemaInfo.readingTypes })
      setRelationships(schemaInfo.relationships)
    } catch (err) {
      console.error('useItemServiceData.loadAll error:', err)
      setError(err.message || 'Failed to load data from Item Service')
    } finally {
      setLoading(false)
    }
  }, [fetchCollections, fetchItemsForCollection, fetchReadings, deriveSchemas])

  // reload: Resets the loaded flag and re-runs loadAll, triggered by the refresh button in the viewer header
  const reload = useCallback(() => {
    loadedRef.current = false
    loadAll()
  }, [loadAll])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  // getCollectionSummary: Enriches each collection with item count, properties, charts, and telemetry info for the UI
  const getCollectionSummary = useCallback(() => {
    return collections.map(coll => {
      const data = collectionData[coll._userItemId] || { items: [], total: 0 }
      const isTelemetry = !!coll._tsProperties
      const readings = telemetryReadings[coll._userItemId] || []
      const properties = extractProperties(data.items)
      const charts = buildChartData(data.items, properties)

      return {
        id: coll._userItemId,
        name: coll._name,
        shortName: coll._shortName,
        userType: coll._userType,
        itemCount: data.total,
        items: data.items,
        properties,
        charts,
        isTelemetry,
        readingCount: readings.length,
        readings,
        itemTypes: coll._itemTypes || [],
        raw: coll,
      }
    })
  }, [collections, collectionData, telemetryReadings])

  return {
    loading,
    error,
    collections,
    collectionData,
    telemetryReadings,
    schemas,
    relationships,
    getCollectionSummary,
    reload,
  }
}

export { extractProperties, classifyProperty, buildChartData }
export default useItemServiceData