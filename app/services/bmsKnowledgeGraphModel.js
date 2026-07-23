/**
 * Maps `bms_equip_coll` + `iaf_telemetry_timeseries` (and optional embedded equip.points grids)
 * into Cytoscape elements. Uses Haystack-style refs ({ _kind: 'ref', val, dis }) where present.
 */

/** Ref keys often used to link equipment; expand discovers neighbors by matching these to other equip ids. */
export const EQUIP_LINK_TAG_KEYS = [
  'equipRef',
  'parent',
  'airRef',
  'ductRef',
  'heatingRef',
  'coolingRef',
  'returnRef',
  'supplyRef',
  'extractRef',
  'ahuRef',
  'chillerRef',
  'boilerRef',
  'fanRef',
  'pumpRef',
]

export function haystackRefKey(v) {
  if (v == null) return ''
  if (typeof v === 'object' && v._kind === 'ref') {
    const id = v.val ?? v.value ?? v.id?.val ?? v.id?.value ?? ''
    return id !== '' ? String(id) : String(v.dis ?? v.display ?? '')
  }
  if (typeof v === 'object' && (v.val != null || v.value != null || v.display != null || v.dis != null)) {
    const keyPart = v.val ?? v.value
    if (keyPart != null && String(keyPart).trim()) return String(keyPart).trim()
    return String(v.dis ?? v.display ?? '')
  }
  if (typeof v === 'string' || typeof v === 'number') return String(v)
  return ''
}

/** Stable id for an equipment row (Haystack id.val preferred). */
export function equipRowId(row) {
  if (!row || typeof row !== 'object') return ''
  const id = haystackRefKey(row.id)
  if (id) return id
  return (
    haystackRefKey(row.componentId) ||
    String(row._id ?? row._userItemId ?? row.navName ?? row.dis ?? '').trim()
  )
}

export function equipLabel(row) {
  if (!row || typeof row !== 'object') return '(equipment)'
  const dis = row.dis
  if (typeof dis === 'string') return dis
  if (typeof dis === 'object' && dis != null) return String(dis.display ?? dis.val ?? '')
  const nav = row.navName
  if (typeof nav === 'string') return nav
  const idDisp = row.id && typeof row.id === 'object' ? row.id.display : ''
  if (idDisp) return idDisp
  return equipRowId(row) || '(equipment)'
}

export function pointRowId(row) {
  if (!row || typeof row !== 'object') return ''
  const id = haystackRefKey(row.id)
  if (id) return id
  return String(row._id ?? row._userItemId ?? '').trim()
}

export function pointLabel(row) {
  if (!row || typeof row !== 'object') return '(point)'
  const dis = row.dis
  if (typeof dis === 'string') return dis
  if (typeof dis === 'object' && dis != null) return String(dis.display ?? dis.val ?? '')
  return pointRowId(row) || '(point)'
}

/** Tags on telemetry rows that often point at owning / parent equipment (Haystack-style). */
const POINT_TO_EQUIP_KEYS = [
  'equipRef',
  'equip',
  'parent',
  'containedBy',
  'deviceRef',
  'componentRef',
  'ahuRef',
  'chillerRef',
  'boilerRef',
  'fanRef',
  'pumpRef',
  'heatPumpRef',
  'vavRef',
]

/** All non-empty linkage refs on a telemetry row (any may point at owning equipment). */
function pointEquipRefCandidates(point) {
  if (!point || typeof point !== 'object') return []
  const s = new Set()
  for (const k of POINT_TO_EQUIP_KEYS) {
    const r = haystackRefKey(point[k])
    if (r) s.add(r)
  }
  for (const [k, v] of Object.entries(point)) {
    if (typeof k !== 'string' || !k.endsWith('Ref')) continue
    if (k === 'siteRef' || k === 'floorRef' || k === 'spaceRef') continue
    const r = haystackRefKey(v)
    if (r) s.add(r)
  }
  return [...s]
}

function normalizeLinkToken(s) {
  if (s == null) return ''
  let t = String(s).trim()
  if (!t) return ''
  t = t.toLowerCase()
  if (t.startsWith('@')) t = t.slice(1)
  return t
}

/**
 * All ids we accept as “this equipment” when matching telemetry equipRef / parent / …
 * (Haystack id, platform ids, display tokens — data often mixes formats).
 */
export function equipLinkageTokens(equipRow) {
  const raw = new Set()
  if (!equipRow || typeof equipRow !== 'object') return raw

  const add = (v) => {
    if (v == null) return
    if (typeof v === 'object' && v._kind === 'ref') {
      const a = haystackRefKey(v)
      if (a) raw.add(a)
      if (v.dis != null) raw.add(String(v.dis))
      return
    }
    const s = haystackRefKey(v)
    if (s) raw.add(s)
  }

  add(equipRow.id)
  add(equipRow.componentId)
  if (equipRow._id != null) raw.add(String(equipRow._id))
  if (equipRow._userItemId != null) raw.add(String(equipRow._userItemId))
  if (typeof equipRow.navName === 'string' && equipRow.navName.trim()) raw.add(equipRow.navName.trim())

  const dis = equipRow.dis
  if (typeof dis === 'string' && dis.trim()) raw.add(dis.trim())
  if (dis && typeof dis === 'object') {
    if (dis.display) raw.add(String(dis.display))
    if (dis.val != null) raw.add(String(dis.val))
  }

  const normalized = new Set()
  for (const r of raw) {
    const t = normalizeLinkToken(r)
    if (t) normalized.add(t)
    if (r) normalized.add(String(r).trim())
  }
  return normalized
}

function pointLinksToEquipment(point, equipTokens) {
  if (!equipTokens || equipTokens.size === 0) return false
  for (const c of pointEquipRefCandidates(point)) {
    const cTrim = String(c).trim()
    const cNorm = normalizeLinkToken(c)
    if (equipTokens.has(cTrim) || equipTokens.has(cNorm)) return true
  }
  return false
}

/** Nested points grid on equipment rows (SkySpark eval). */
function embeddedPointRows(equipRow) {
  const pg = equipRow?.points
  if (!pg || typeof pg !== 'object') return []
  if (pg._kind === 'grid' && Array.isArray(pg.rows)) return pg.rows
  if (Array.isArray(pg)) return pg
  return []
}

/**
 * Points tied to an equipment: from telemetry collection (equipRef match) + embedded grid on the row.
 */
export function pointsForEquipment(equipRow, allTelemetryPoints) {
  const eid = equipRowId(equipRow)
  const equipTokens = equipLinkageTokens(equipRow)
  if (!eid && equipTokens.size === 0) return []
  const seen = new Set()
  const out = []

  const labelNorm = (s) => String(s || '').trim().toLowerCase()
  const equipName = labelNorm(equipLabel(equipRow))

  for (const p of allTelemetryPoints || []) {
    const pid = pointRowId(p)
    let matches = false
    if (eid) {
      for (const c of pointEquipRefCandidates(p)) {
        if (c === eid || normalizeLinkToken(c) === normalizeLinkToken(eid)) {
          matches = true
          break
        }
      }
    }
    if (!matches && equipTokens.size > 0) matches = pointLinksToEquipment(p, equipTokens)
    if (!matches && equipName) {
      for (const c of pointEquipRefCandidates(p)) {
        if (labelNorm(c) === equipName) {
          matches = true
          break
        }
      }
    }
    if (matches) {
      const key = pid || `anon:${seen.size}`
      if (!seen.has(key)) {
        seen.add(key)
        out.push({ source: 'telemetry', row: p })
      }
    }
  }

  for (const raw of embeddedPointRows(equipRow)) {
    const pid = pointRowId(raw)
    const key = pid || `embedded:${out.length}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push({ source: 'embedded', row: raw })
    }
  }

  return out
}

function edgeLabelForPoint(pointRow) {
  const tags = []
  if (pointRow?.air) tags.push(String(pointRow.air))
  if (pointRow?.fluid) tags.push(String(pointRow.fluid))
  const parts = [pointRow?.pointRole, pointRow?.navName].filter(Boolean)
  if (typeof pointRow?.dis === 'string') return pointRow.dis
  if (pointRow?.dis && typeof pointRow.dis === 'object')
    return String(pointRow.dis.display ?? pointRow.dis.val ?? tags.join(' ') ?? 'sensor')
  return parts.join(' ') || tags.join(' ') || 'sensor'
}

let elIdSeq = 0
function uniqueEdgeId() {
  elIdSeq += 1
  return `e:${elIdSeq}`
}

/**
 * Star graph: one equipment center + sensor point nodes + edges.
 * @returns {{ elements: import('cytoscape').ElementDefinition[], nodeIds: { center: string } }}
 */
export function buildEquipSensorStarElements(focusEquip, allTelemetryPoints) {
  const centerId = equipRowId(focusEquip)
  const centerLabel = equipLabel(focusEquip)
  if (!centerId) {
    return { elements: [], nodeIds: { center: '' } }
  }

  const elements = []
  elements.push({
    group: 'nodes',
    data: {
      id: `equip:${centerId}`,
      label: centerLabel,
      kind: 'equip',
      equipKey: centerId,
      role: 'center',
      expanded: 'true',
    },
  })

  const pairs = pointsForEquipment(focusEquip, allTelemetryPoints)
  for (const { row: p } of pairs) {
    const pid = pointRowId(p) || `anon-${elements.length}`
    const nid = `point:${centerId}:${pid}`
    elements.push({
      group: 'nodes',
      data: {
        id: nid,
        label: pointLabel(p),
        kind: 'point',
        parentEquipKey: centerId,
        pointKey: pid,
      },
    })
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: `equip:${centerId}`,
        target: nid,
        label: edgeLabelForPoint(p),
      },
    })
  }

  return { elements, nodeIds: { center: `equip:${centerId}` } }
}

function collectRefTargetsFromRow(row, keySet) {
  const keys = new Set(keySet)
  const targets = []
  if (!row || typeof row !== 'object') return targets
  for (const [k, v] of Object.entries(row)) {
    if (!keys.has(k)) continue
    const ref = haystackRefKey(v)
    if (ref) targets.push({ tag: k, refId: ref })
  }
  return targets
}

/**
 * Other equipment rows referenced from `fromEquip` via EQUIP_LINK_TAG_KEYS.
 */
export function findLinkedEquipment(fromEquip, allEquipRows) {
  const fromId = equipRowId(fromEquip)
  const refs = collectRefTargetsFromRow(fromEquip, EQUIP_LINK_TAG_KEYS)
  const byId = new Map()
  for (const r of allEquipRows || []) {
    const id = equipRowId(r)
    if (id) byId.set(id, r)
  }
  const out = []
  for (const { tag, refId } of refs) {
    if (!refId || refId === fromId) continue
    const other = byId.get(refId)
    if (other) out.push({ tag, equip: other })
  }
  return out
}

/**
 * Add related equipment nodes + edges from Haystack refs (does not add their points).
 */
export function elementsForRelatedEquipment(fromCenterId, fromEquipRow, linkedList, options = {}) {
  const expandedDefault = options.relatedExpanded === true ? 'true' : 'false'
  const elements = []
  const src = `equip:${fromCenterId}`
  for (const { tag, equip } of linkedList) {
    const oid = equipRowId(equip)
    if (!oid || oid === fromCenterId) continue
    const tid = `equip:${oid}`
    elements.push({
      group: 'nodes',
      data: {
        id: tid,
        label: equipLabel(equip),
        kind: 'equip',
        equipKey: oid,
        role: 'related',
        expanded: expandedDefault,
        viaTag: tag,
      },
    })
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: src,
        target: tid,
        label: tag,
      },
    })
  }
  return elements
}

function appendNew(into, seen, additions) {
  for (const el of additions) {
    if (el.data?.id && !seen.has(el.data.id)) {
      seen.add(el.data.id)
      into.push(el)
    }
  }
}

/**
 * From one equipment row: linked equip nodes + their points. Skips ids already in `seen` / adds new ids.
 */
export function appendLinkedEquipAndPoints(fromEquipRow, fromEquipKey, allEquipRows, allTelemetryPoints, seen, out) {
  const linked = findLinkedEquipment(fromEquipRow, allEquipRows)
  appendNew(out, seen, elementsForRelatedEquipment(fromEquipKey, fromEquipRow, linked, { relatedExpanded: true }))
  for (const { equip } of linked) {
    const ok = equipRowId(equip)
    if (!ok) continue
    appendNew(out, seen, elementsExpandEquipPoints(equip, ok, allTelemetryPoints, seen))
  }
}

/**
 * One center equipment (name in the middle) plus everything we treat as linked:
 * telemetry + embedded points for the center, Haystack-linked equipment from the same collection,
 * and those neighbors’ telemetry / embedded points (same rules as {@link pointsForEquipment}).
 */
export function buildEquipNeighborhoodElements(focusEquip, allEquipRows, allTelemetryPoints) {
  const centerId = equipRowId(focusEquip)
  if (!centerId) return { elements: [] }

  const star = buildEquipSensorStarElements(focusEquip, allTelemetryPoints)
  const seen = new Set()
  for (const el of star.elements) {
    if (el.data?.id) seen.add(el.data.id)
  }
  const out = [...star.elements]

  appendLinkedEquipAndPoints(focusEquip, centerId, allEquipRows, allTelemetryPoints, seen, out)

  return { elements: out }
}

/** Deterministic default: first equipment when sorted by display name (stable “pick one”). */
export function pickDefaultCenterEquipKey(equipRows) {
  const rows = (equipRows || [])
    .map((r) => ({ r, k: equipRowId(r), l: equipLabel(r) }))
    .filter((x) => x.k)
  rows.sort((a, b) => a.l.localeCompare(b.l, undefined, { sensitivity: 'base' }))
  return rows[0]?.k ?? ''
}

/**
 * Child sensor nodes for an equipment that is already on the graph as `equip:${equipKey}`.
 */
/** Mark equip nodes expanded after user opens sensors (Cytoscape style maps use string data). */
export function patchEquipExpandedFlags(elements, centerEquipKey, expandedKeys) {
  const ex = expandedKeys instanceof Set ? expandedKeys : new Set(expandedKeys || [])
  return (elements || []).map((el) => {
    if (el.group !== 'nodes' || el.data?.kind !== 'equip') return el
    const k = el.data.equipKey
    const expanded = k === centerEquipKey || ex.has(k) ? 'true' : 'false'
    return { ...el, data: { ...el.data, expanded } }
  })
}

export function elementsExpandEquipPoints(equipRow, equipKey, allTelemetryPoints, existingNodeIds) {
  const existing = existingNodeIds instanceof Set ? existingNodeIds : new Set(existingNodeIds)
  const centerNid = `equip:${equipKey}`
  const elements = []
  const pairs = pointsForEquipment(equipRow, allTelemetryPoints)
  for (const { row: p } of pairs) {
    const pid = pointRowId(p) || `anon-${elements.length}`
    const nid = `point:${equipKey}:${pid}`
    if (existing.has(nid)) continue
    existing.add(nid)
    elements.push({
      group: 'nodes',
      data: {
        id: nid,
        label: pointLabel(p),
        kind: 'point',
        parentEquipKey: equipKey,
        pointKey: pid,
      },
    })
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: centerNid,
        target: nid,
        label: edgeLabelForPoint(p),
      },
    })
  }
  return elements
}

/** Identity string for a row's `equipRef` (parent equipment), e.g. Haystack `value` / `val`. */
export function equipRefKeyFromRow(row) {
  if (!row || typeof row !== 'object') return ''
  return String(haystackRefKey(row.equipRef) ?? '').trim()
}

/** Human label for `equipRef` (display / dis, else key). */
export function equipRefDisplayFromRow(row) {
  const ref = row?.equipRef
  if (ref && typeof ref === 'object') {
    const dis = ref.display ?? ref.dis
    if (dis != null && String(dis).trim()) return String(dis).trim()
  }
  const k = equipRefKeyFromRow(row)
  return k || '(equipment)'
}

/** Distinct parent equipment refs from `bms_equip_coll` rows (center dropdown). */
export function distinctEquipRefOptions(equipItems) {
  const byKey = new Map()
  for (const row of equipItems || []) {
    const value = equipRefKeyFromRow(row)
    if (!value) continue
    if (!byKey.has(value)) byKey.set(value, equipRefDisplayFromRow(row))
  }
  return [...byKey.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
}

export function pickDefaultEquipRefValue(equipItems) {
  const opts = distinctEquipRefOptions(equipItems)
  return opts[0]?.value ?? ''
}

/** Row `id` value used to match `_equipmentId` on telemetry (Haystack ref id). */
export function collRowIdValue(row) {
  return String(haystackRefKey(row?.id) ?? '').trim()
}

/** Label for a collection row's own `id` (display + value when both differ). */
export function collRowLabel(row) {
  const id = row?.id
  if (id && typeof id === 'object') {
    const dis = id.display ?? id.dis
    const val = id.value ?? id.val ?? haystackRefKey(id)
    const ds = dis != null ? String(dis).trim() : ''
    const vs = val != null ? String(val).trim() : ''
    if (ds && vs && ds !== vs) return `${ds} (${vs})`
    return ds || vs || collRowIdValue(row) || '(row)'
  }
  return equipLabel(row)
}

/** UI label for a `bms_equip_coll` row: prefer `navName`, then Haystack `id` label. */
export function equipmentCollRowNavLabel(row) {
  if (!row || typeof row !== 'object') return '(equipment)'
  const nav = row.navName
  if (typeof nav === 'string' && nav.trim()) return nav.trim()
  if (nav && typeof nav === 'object') {
    const s = String(nav.display ?? nav.dis ?? nav.value ?? nav.val ?? '').trim()
    if (s) return s
  }
  return collRowLabel(row)
}

/**
 * Human-friendly tail of a Haystack ref for graph subtitles, e.g.
 * `p:iputExchange:r:2b08e322-a1911858` → `2b08e322-a1911858`.
 */
export function haystackRefShortSuffix(fullRef) {
  const s = String(fullRef ?? '').trim()
  if (!s) return ''
  const rMarker = ':r:'
  const idx = s.indexOf(rMarker)
  if (idx >= 0) {
    const tail = s.slice(idx + rMarker.length).trim()
    if (tail) return tail.length > 80 ? `${tail.slice(0, 79)}…` : tail
  }
  const last = s.lastIndexOf(':')
  if (last >= 0 && last < s.length - 1) {
    const tail = s.slice(last + 1).trim()
    if (tail) return tail.length > 80 ? `${tail.slice(0, 79)}…` : tail
  }
  return s.length > 80 ? `${s.slice(0, 79)}…` : s
}

/**
 * Two-line graph label: equipment name, then row `_sourceId` / `sourceId` (see {@link equipRowSourceId}) when set.
 */
export function equipmentGraphNodeLabel(row) {
  if (!row || typeof row !== 'object') return '(equipment)'
  const name = equipmentCollRowNavLabel(row)
  const sub = String(equipRowSourceId(row) ?? '').trim()
  if (!sub) return name
  if (name === sub || name.includes(sub)) return name
  return `${name}\n${sub}`
}

/** Telemetry row field used to attach sensors to center equip ref or coll row id. */
export function telemetryEquipmentId(point) {
  if (!point || typeof point !== 'object') return ''
  const raw = point._equipmentId ?? point._sourceId
  return raw != null ? String(raw).trim() : ''
}

export function telemetryTimeseriesLabel(point) {
  if (!point || typeof point !== 'object') return '(sensor)'
  const n = point.name
  if (typeof n === 'string' && n.trim()) return n.trim()
  if (n && typeof n === 'object') return String(n.display ?? n.value ?? n.val ?? pointRowId(point) ?? '')
  return pointRowId(point) || telemetryEquipmentId(point) || '(sensor)'
}

/** Subtitle for telemetry graph nodes: `_sourceId` (Haystack ref), not platform `_id`. */
function telemetryPointGraphIdSubtitle(point) {
  if (!point || typeof point !== 'object') return ''
  if (point._sourceId != null) {
    const s = String(point._sourceId).trim()
    if (s) return s
  }
  return haystackRefKey(point.id) || ''
}

function telemetryNodeLabel(point) {
  const name = telemetryTimeseriesLabel(point)
  const sub = telemetryPointGraphIdSubtitle(point)
  return sub ? `${name}\n${sub}` : name
}

function telemetryEquipRefId(point) {
  if (!point || typeof point !== 'object') return ''
  return String(haystackRefKey(point.equipRefId ?? point.equipRef) ?? '').trim()
}

export function equipRowSourceId(row) {
  if (!row || typeof row !== 'object') return ''
  const raw = row._sourceId ?? row.sourceId
  return raw != null ? String(raw).trim() : ''
}

/** Stable dropdown / graph key for one `bms_equip_coll` row (prefer platform `_id`). */
export function equipmentRowCenterKey(row) {
  if (!row || typeof row !== 'object') return ''
  if (row._id != null && String(row._id).trim()) return String(row._id).trim()
  const idv = collRowIdValue(row)
  if (idv) return idv
  const src = equipRowSourceId(row)
  if (src) return src
  const fallback = equipRowId(row)
  return fallback ? String(fallback).trim() : ''
}

export function findEquipmentCollRowByCenterKey(equipItems, selectedKey) {
  const k = String(selectedKey ?? '').trim()
  if (!k) return null
  return (equipItems || []).find((row) => equipmentRowCenterKey(row) === k) ?? null
}

/** Ids on the equipment row used to attach telemetry points (`_equipmentId`, `equipRefId`, `_sourceId`, …). */
export function equipmentCollRowPointMatchKeys(row) {
  const s = new Set()
  const add = (v) => {
    if (v == null) return
    const t = String(v).trim()
    if (!t) return
    s.add(t)
    const n = normalizeLinkToken(t)
    if (n) s.add(n)
  }
  if (!row || typeof row !== 'object') return s
  const src = equipRowSourceId(row)
  if (src) add(src)
  const idv = collRowIdValue(row)
  if (idv) {
    add(idv)
    const suf = haystackRefShortSuffix(idv)
    if (suf && suf !== idv) add(suf)
  }
  const ck = equipmentRowCenterKey(row)
  if (ck) add(ck)
  const nav = row.navName
  if (typeof nav === 'string') add(nav)
  else if (nav && typeof nav === 'object') add(nav.display ?? nav.dis ?? nav.value ?? nav.val ?? '')
  const dis = row.dis
  if (typeof dis === 'string') add(dis)
  else if (dis && typeof dis === 'object') add(String(dis.display ?? dis.val ?? ''))
  return s
}

/** One dropdown option per equipment collection row (`navName` label when present). */
export function distinctEquipmentCollRowOptions(equipItems) {
  const seen = new Set()
  const out = []
  for (const row of equipItems || []) {
    const value = equipmentRowCenterKey(row)
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push({ value, label: equipmentCollRowNavLabel(row) })
  }
  out.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
  return out
}

export function pickDefaultEquipmentCollRowKey(equipItems) {
  const opts = distinctEquipmentCollRowOptions(equipItems)
  return opts[0]?.value ?? ''
}

export function readingTsMillis(reading) {
  const t = reading?._ts
  if (typeof t !== 'string' || !t.trim()) return Number.NEGATIVE_INFINITY
  const ms = Date.parse(t)
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY
}

/** Rolling window for telemetry line chart and matching graph edge labels (see `KnowledgeGraph.jsx`). */
export const BMS_TELEMETRY_CHART_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Top-level / `ipa_data.properties` keys sometimes used instead of `val` (SkySpark, BACnet, custom sync).
 * Order: most common first. `haystackScalarNumber` unwraps Haystack quantity/number dicts.
 */
const READING_VALUE_KEY_CANDIDATES = [
  'val',
  'value',
  'curVal',
  'cur',
  'latestVal',
  'reading',
  'double',
  'float',
  'num',
  'numeric',
  'magnitude',
  'scalar',
  'sample',
  'numberValue',
  'valueNum',
  'data',
  'v',
]

/**
 * Same numeric rule as the client line chart so edge labels match the chart’s last plotted point.
 * Tries several field names on the row and under `ipa_data.properties`. If the payload only has
 * `_id` / `_ts` / `_tsMetadata` and no value-bearing keys, nothing here can invent a number — check
 * full `getItem` / sync.
 */
export function readingNumericValForChart(reading) {
  if (!reading || typeof reading !== 'object') return null
  for (const k of READING_VALUE_KEY_CANDIDATES) {
    if (reading[k] !== undefined && reading[k] !== null) {
      const n = haystackScalarNumber(reading[k])
      if (n != null) return n
    }
  }
  const props = reading.ipa_data?.properties
  if (props && typeof props === 'object') {
    for (const k of READING_VALUE_KEY_CANDIDATES) {
      if (props[k] !== undefined && props[k] !== null) {
        const n = haystackScalarNumber(props[k])
        if (n != null) return n
      }
    }
  }
  return null
}

/** Haystack / API scalar → finite number, or null. */
export function haystackScalarNumber(v) {
  if (v == null) return null
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const t = v.trim()
    if (!t) return null
    const n = Number(t)
    if (!Number.isNaN(n) && Number.isFinite(n)) return n
    const m = t.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/i)
    if (m) {
      const f = parseFloat(m[0])
      return Number.isFinite(f) ? f : null
    }
    return null
  }
  if (typeof v === 'object') {
    if (v._kind === 'number' || v._kind === 'quantity') {
      return haystackScalarNumber(v.val ?? v.value)
    }
    if (v.val != null) return haystackScalarNumber(v.val)
    if (v.value != null) return haystackScalarNumber(v.value)
    if (v.display != null && (v.val == null || v.val === '') && (v.value == null || v.value === '')) {
      return haystackScalarNumber(String(v.display))
    }
  }
  return null
}

/** String / Haystack scalar for status fields (curStatus, curErr, etc.) — not numeric parsing. */
function haystackStatusText(v) {
  if (v == null) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v === 'object') {
    const d = v.dis ?? v.display
    if (d != null && String(d).trim()) return String(d).trim()
    if (typeof v.val === 'string' && v.val.trim()) return v.val.trim()
    if (typeof v.value === 'string' && v.value.trim()) return v.value.trim()
    const rk = haystackRefKey(v)
    if (rk) return rk
    if (v.val != null && typeof v.val !== 'object') return String(v.val).trim()
    if (v.value != null && typeof v.value !== 'object') return String(v.value).trim()
  }
  return ''
}

function rowFieldStatusText(row, key) {
  if (!row || typeof row !== 'object' || typeof key !== 'string') return ''
  let v = row[key]
  if (v == null && row.ipa_data?.properties?.[key] != null) v = row.ipa_data.properties[key]
  return haystackStatusText(v)
}

/** SkySpark / BMS curStatus substrings that imply fault, range, or quality issues. */
const POINT_STATUS_ALARMISH_RE =
  /alarm|fault|\bdown\b|\bbad\b|warn|fail|out\s*of\s*range|outofrange|overrange|underrange|tripped?|off-?normal|\berror\b|stale|overrid|disabled|hi\s*alarm|lo\s*alarm|high\s*alarm|low\s*alarm|hialarm|loalarm|exceed/i

function isBenignCurStatusText(t) {
  const s = String(t || '').trim()
  if (!s) return true
  if (/^(ok|normal|good|fine|none)\b/i.test(s)) return true
  if (/\bno\s+fault\b/i.test(s)) return true
  if (/\bno\s+alarm\b/i.test(s)) return true
  return false
}

function curStatusIndicatesConcern(cs) {
  if (!cs || isBenignCurStatusText(cs)) return false
  return POINT_STATUS_ALARMISH_RE.test(cs)
}

function curErrIndicatesConcern(ce) {
  const s = String(ce || '').trim()
  if (!s) return false
  if (/^(ok|none|null|0|-|n\/?a)\b/i.test(s)) return false
  return /\berror\b|\bfault\b|alarm|\bbad\b|range|\bfail\b|invalid|exceed|stale|trip|overrange|underrange|out\s*of\s*range/i.test(
    s
  )
}

const BOOLEAN_POINT_ALARM_DEFS = [
  { keys: ['outOfRange', 'out_of_range', 'oor'], label: 'out of range' },
  { keys: ['alarm', 'isAlarm', 'is_alarm'], label: 'alarm' },
  { keys: ['bad', 'qualityBad', 'isBad'], label: 'bad quality' },
  { keys: ['stale', 'isStale'], label: 'stale' },
  { keys: ['tripped'], label: 'tripped' },
]

function rowBooleanAlarmLabels(row) {
  if (!row || typeof row !== 'object') return []
  const out = []
  const props = row.ipa_data?.properties
  for (const { keys, label } of BOOLEAN_POINT_ALARM_DEFS) {
    let hit = false
    for (const k of keys) {
      if (row[k] === true) {
        hit = true
        break
      }
      const c = props?.[k]
      if (c === true || (c && typeof c === 'object' && c.val === true)) {
        hit = true
        break
      }
    }
    if (hit) out.push(label)
  }
  return out
}

/** Distinct status fragments from limits row and/or telemetry point (curStatus, curErr, flags). */
function buildPointSituationSummary(skysparkRow, pointRow) {
  const parts = []
  const seen = new Set()
  const add = (s) => {
    const t = (s || '').trim()
    if (!t) return
    const k = t.toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    parts.push(t)
  }
  const scanRow = (row) => {
    if (!row || typeof row !== 'object') return
    for (const key of ['curStatus', 'curErr', 'curConvert']) {
      add(rowFieldStatusText(row, key))
    }
    for (const lab of rowBooleanAlarmLabels(row)) add(lab)
  }
  scanRow(skysparkRow)
  scanRow(pointRow)
  return parts.join(' — ')
}

function pointLimitNumber(row, keys) {
  if (!row || typeof row !== 'object') return null
  const props = row.ipa_data?.properties
  for (const k of keys) {
    const n = haystackScalarNumber(row[k])
    if (n != null) return n
    if (props && typeof props === 'object' && props[k] != null) {
      const n2 = haystackScalarNumber(props[k])
      if (n2 != null) return n2
    }
  }
  return null
}

/** Classify a key path (lowercased, may include dots) as limit / setpoint source. */
function limitKindFromKeyPath(pathLower) {
  const s = String(pathLower).toLowerCase().replace(/[^a-z0-9]/g, '')
  // SkySpark points often use bare `hi` / `lo` (high/low alarm limits) — too short for the regexes below.
  if (s === 'hi' || s === 'hialarm' || s === 'hib') return 'high'
  if (s === 'lo' || s === 'loalarm' || s === 'lob') return 'low'
  if (
    /highlimit|hilimit|maxlimit|effectivehighlimit|alarmhighlimit|triphigh|hishigh|maxval|alarmhigh/.test(s)
  ) {
    return 'high'
  }
  if (
    /lowlimit|lolimit|minlimit|effectivelowlimit|alarmlowlimit|triplow|hislow|minval|alarmlow/.test(s)
  ) {
    return 'low'
  }
  if (/effectivesp|coolingsp|heatingsp|setpoint|targetval/.test(s)) return 'sp'
  const lastSeg = String(pathLower).split(/[.[\]]/).filter(Boolean).pop() || ''
  const lastFlat = lastSeg.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (lastFlat === 'sp' || lastFlat === 'target' || lastFlat === 'setpoint') return 'sp'
  if (s === 'sp' || s === 'target' || s === 'setpoint') return 'sp'
  return null
}

/**
 * Last-resort: read limit-like numbers from flat row keys (SkySpark tag names vary by project).
 */
function scavengedLimitTripleFromRow(row) {
  const out = { low: null, high: null, sp: null }
  if (!row || typeof row !== 'object') return out
  for (const [k, v] of Object.entries(row)) {
    if (typeof k !== 'string') continue
    if (k === '_metadata' || k === 'ipa_data') continue
    const n = haystackScalarNumber(v)
    if (n == null || !Number.isFinite(n)) continue
    const kind = limitKindFromKeyPath(k)
    if (kind === 'sp' && out.sp == null) out.sp = n
    else if (kind === 'high' && out.high == null) out.high = n
    else if (kind === 'low' && out.low == null) out.low = n
  }
  return out
}

function isLikelyIpaPropertyCell(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  if (!Object.prototype.hasOwnProperty.call(v, 'val')) return false
  const allowed = new Set(['val', 'dName', 'type', 'display', 'dis', 'unit', '_ipaKind', 'readOnly'])
  return Object.keys(v).every((key) => allowed.has(key))
}

/**
 * Collect [keyPathLower, rawValue] from a row and shallow nesting (tags, etc.) and ipa_data.properties cells.
 */
function collectLimitEntryTuples(obj, prefix, depth, maxDepth, out, budget) {
  if (!obj || typeof obj !== 'object' || depth > maxDepth || budget.c > 320) return
  if (prefix === '' && obj.ipa_data?.properties && typeof obj.ipa_data.properties === 'object') {
    collectLimitEntryTuples(obj.ipa_data.properties, 'ipa_data.properties', depth + 1, maxDepth, out, budget)
  }
  for (const [k, v] of Object.entries(obj)) {
    if (budget.c > 320) break
    if (k === '_metadata') continue
    if (prefix === '' && k === 'ipa_data') continue
    const path = prefix ? `${prefix}.${k}` : k
    const pathLower = path.toLowerCase()

    if (v != null && typeof v === 'object' && !Array.isArray(v)) {
      if (isLikelyIpaPropertyCell(v)) {
        budget.c++
        out.push([pathLower, v.val])
        continue
      }
      if (v._kind === 'number' || v._kind === 'quantity') {
        budget.c++
        out.push([pathLower, v])
        continue
      }
      const nk = Object.keys(v).length
      if (nk > 0 && nk <= 72) {
        collectLimitEntryTuples(v, path, depth + 1, maxDepth, out, budget)
      }
    } else if (!Array.isArray(v)) {
      budget.c++
      out.push([pathLower, v])
    }
  }
}

function scavengedLimitTripleFromRowDeep(row) {
  const out = { low: null, high: null, sp: null }
  if (!row || typeof row !== 'object') return out
  const tuples = []
  const budget = { c: 0 }
  collectLimitEntryTuples(row, '', 0, 5, tuples, budget)
  for (const [pathLower, v] of tuples) {
    const n = haystackScalarNumber(v)
    if (n == null || !Number.isFinite(n)) continue
    const kind = limitKindFromKeyPath(pathLower)
    if (kind === 'sp' && out.sp == null) out.sp = n
    else if (kind === 'high' && out.high == null) out.high = n
    else if (kind === 'low' && out.low == null) out.low = n
  }
  return out
}

function limitNumberPreferSkysparkRow(limitsRow, pointRow, keys) {
  const fromLimits = limitsRow ? pointLimitNumber(limitsRow, keys) : null
  if (fromLimits != null) return fromLimits
  return pointRow ? pointLimitNumber(pointRow, keys) : null
}

/**
 * Haystack equip ref on the point row, else equipment id from graph context (`bms_equip_coll` row).
 * Aligns telemetry with `bms_point_limits_coll._equipRef` + nav when the point row omits `equipRef`.
 */
function equipRefTokenForPointLimits(telemetryPointRow, equipmentRow) {
  const fromPoint = telemetryPointRow?.equipRefId ?? haystackRefKey(telemetryPointRow?.equipRef) ?? ''
  if (String(fromPoint).trim()) return normalizeLinkToken(String(fromPoint))
  if (!equipmentRow || typeof equipmentRow !== 'object') return ''
  const raw =
    collRowIdValue(equipmentRow) ||
    haystackRefKey(equipmentRow.id) ||
    String(equipmentRow._id ?? equipmentRow._userItemId ?? '').trim() ||
    equipRowId(equipmentRow)
  return raw ? normalizeLinkToken(String(raw)) : ''
}

/**
 * Id tokens for matching a graph telemetry row to `bms_point_limits_coll` (SkySpark id, _sourceId, ipa id).
 * Stored limits items may only expose Haystack data under `ipa_data.properties` after platform round-trips.
 */
function haystackPointIdTokens(row) {
  const out = new Set()
  if (!row || typeof row !== 'object') return out
  const add = (v) => {
    const a = String(v ?? '').trim()
    if (!a) return
    out.add(a)
    const n = normalizeLinkToken(a)
    if (n) out.add(n)
  }
  add(haystackRefKey(row.id))
  add(row._sourceId)
  add(collRowIdValue(row))
  const pid = row.ipa_data?.properties?.id
  if (pid != null) {
    if (typeof pid === 'object') {
      add(pid.val ?? pid.value)
      add(haystackRefKey(pid))
    } else {
      add(String(pid))
    }
  }
  add(row.pointRef)
  add(row.pointId)
  add(row.bmsPointId)
  return out
}

function mergeIpaDataForTelemetryPoint(a, b) {
  if (!a && !b) return undefined
  if (!a) return b
  if (!b) return a
  const ap = a.properties
  const bp = b.properties
  if (typeof ap === 'object' && ap && typeof bp === 'object' && bp) {
    return { ...a, ...b, properties: { ...ap, ...bp } }
  }
  return { ...a, ...b }
}

/**
 * Merge a graph (Cytoscape) point payload with the canonical `iaf_telemetry_timeseries` row from the same KG points list
 * so Haystack limit fields on the collection item (`ipa_data.properties`, top-level tags) are available for zone bands
 * without relying on `bms_point_limits_coll`, rules catalog, or spark explain.
 */
export function mergeTelemetryPointWithBmsCollectionRow(graphRow, collectionRow) {
  if (!graphRow || typeof graphRow !== 'object') return graphRow
  if (!collectionRow || typeof collectionRow !== 'object') return graphRow
  return {
    ...graphRow,
    ...collectionRow,
    ipa_data: mergeIpaDataForTelemetryPoint(graphRow.ipa_data, collectionRow.ipa_data),
  }
}

/**
 * Find the full telemetry point document in an already-loaded points `items` list (same id matching as point limits).
 */
export function findBmsPointRowInList(pointRow, itemsList) {
  if (!pointRow || typeof pointRow !== 'object' || !Array.isArray(itemsList) || itemsList.length === 0) {
    return null
  }
  const ptTok = haystackPointIdTokens(pointRow)
  if (ptTok.size) {
    for (const it of itemsList) {
      if (!it || typeof it !== 'object') continue
      const itTok = haystackPointIdTokens(it)
      for (const t of itTok) {
        if (ptTok.has(t)) return it
      }
    }
  }
  const mid = pointRow._id != null ? String(pointRow._id) : ''
  if (mid) {
    for (const it of itemsList) {
      if (it && it._id != null && String(it._id) === mid) return it
    }
  }
  return null
}

/** Label token for limits matching — telemetry rows often use Haystack `dis` but not `navName`. */
function pointNavTokenForLimits(telemetryPointRow) {
  if (!telemetryPointRow || typeof telemetryPointRow !== 'object') return ''
  const fromNav = telemetryPointRow.navName ?? telemetryPointRow.name
  if (typeof fromNav === 'string' && fromNav.trim()) return normalizeLinkToken(fromNav)
  if (fromNav && typeof fromNav === 'object') {
    const d = fromNav.display ?? fromNav.dis ?? fromNav.val ?? fromNav.value
    if (d != null && String(d).trim()) return normalizeLinkToken(String(d))
  }
  const dis = telemetryPointRow.dis
  if (typeof dis === 'string' && dis.trim()) return normalizeLinkToken(dis)
  if (dis && typeof dis === 'object') {
    const d = dis.display ?? dis.dis ?? dis.val ?? dis.value
    if (d != null && String(d).trim()) return normalizeLinkToken(String(d))
  }
  return ''
}

/** Normalized equip-ref tokens for limits rows (`_equipRef` is equip id val from limits sync). */
function equipRefTokensForPointLimits(telemetryPointRow, equipmentRow) {
  const out = new Set()
  const add = (x) => {
    const n = normalizeLinkToken(x)
    if (n) out.add(n)
  }
  add(equipRefTokenForPointLimits(telemetryPointRow, equipmentRow))
  for (const c of pointEquipRefCandidates(telemetryPointRow)) add(c)
  if (equipmentRow && typeof equipmentRow === 'object') {
    for (const t of equipLinkageTokens(equipmentRow)) add(t)
  }
  return out
}

function findSkysparkPointLimitsRowByEquipAndNav(telemetryPointRow, limitsRows, equipmentRow) {
  if (!Array.isArray(limitsRows) || limitsRows.length === 0) return null

  const nNav = pointNavTokenForLimits(telemetryPointRow)
  const eqTok = equipRefTokensForPointLimits(telemetryPointRow, equipmentRow)

  if (nNav && eqTok.size > 0) {
    for (const lim of limitsRows) {
      if (!lim || typeof lim !== 'object') continue
      const disStr = typeof lim.dis === 'string' ? lim.dis : lim.dis != null ? String(lim.dis) : ''
      const lNav = normalizeLinkToken(lim.navName ?? disStr ?? '')
      const lEq = normalizeLinkToken(lim._equipRef ?? '')
      if (lNav && lEq && lNav === nNav && eqTok.has(lEq)) return lim
    }
  }

  const ptTok = haystackPointIdTokens(telemetryPointRow)
  if (ptTok.size) {
    for (const lim of limitsRows) {
      if (!lim || typeof lim !== 'object') continue
      const limTok = haystackPointIdTokens(lim)
      for (const t of limTok) {
        if (ptTok.has(t)) return lim
      }
    }
  }

  const ptId = telemetryPointRow._id != null ? String(telemetryPointRow._id) : ''
  if (ptId) {
    for (const lim of limitsRows) {
      if (!lim || typeof lim !== 'object') continue
      for (const k of [
        '_telemetryItemId',
        'telemetryItemId',
        'telemetryItem_id',
        '_sourceItemId',
        'pointId',
        'bmsPointId',
      ]) {
        if (lim[k] != null && String(lim[k]) === ptId) return lim
      }
    }
  }

  for (const lim of limitsRows) {
    if (!lim || typeof lim !== 'object') continue
    if (ptId && lim._id != null && String(lim._id) === ptId) return lim
  }

  return null
}

/**
 * Match a telemetry collection point item to a row from `bms_point_limits_coll` (SkySpark point limits sync).
 * Uses only equip ref + navName (`_equipRef` / `navName` on the limits row vs telemetry + optional graph equipment row).
 */
export function findSkysparkPointLimitsRow(telemetryPointRow, limitsRows, equipmentRow) {
  if (!telemetryPointRow || typeof telemetryPointRow !== 'object' || !limitsRows?.length) return null
  return findSkysparkPointLimitsRowByEquipAndNav(telemetryPointRow, limitsRows, equipmentRow)
}

const CHART_ZONE_LOW_KEYS = [
  'lo', // SkySpark / Haystack low limit tag (not "los" = history)
  'lowLimit',
  'effectiveLowLimit',
  'minVal',
  'minLimit',
  'loLimit',
  'loAlarm',
  'alarmLow',
  'alarmLowLimit',
  'tripLow',
  'min',
]
const CHART_ZONE_HIGH_KEYS = [
  'hi', // SkySpark / Haystack high limit tag
  'highLimit',
  'effectiveHighLimit',
  'maxVal',
  'maxLimit',
  'hiLimit',
  'hiAlarm',
  'alarmHigh',
  'alarmHighLimit',
  'tripHigh',
  'max',
]
const CHART_ZONE_SP_KEYS = ['sp', 'setpoint', 'targetVal', 'target', 'effectiveSp', 'coolingSp', 'heatingSp']

/**
 * Low/high band for line-chart zones from merged SkySpark-style limit fields and telemetry point tags.
 * Same field merge as {@link formatSensorReadingStatusSummary}.
 */
function zoneBandFromSkysparkOrPointRow(limitsRow, pointRow) {
  if (!pointRow || typeof pointRow !== 'object') return null
  const lr = limitsRow && typeof limitsRow === 'object' ? limitsRow : null
  let low = limitNumberPreferSkysparkRow(lr, pointRow, CHART_ZONE_LOW_KEYS)
  let high = limitNumberPreferSkysparkRow(lr, pointRow, CHART_ZONE_HIGH_KEYS)
  if (lr) {
    const scL = scavengedLimitTripleFromRow(lr)
    if (low == null && scL.low != null) low = scL.low
    if (high == null && scL.high != null) high = scL.high
    const scdL = scavengedLimitTripleFromRowDeep(lr)
    if (low == null && scdL.low != null) low = scdL.low
    if (high == null && scdL.high != null) high = scdL.high
  }
  const scP = scavengedLimitTripleFromRow(pointRow)
  if (low == null && scP.low != null) low = scP.low
  if (high == null && scP.high != null) high = scP.high
  const scdP = scavengedLimitTripleFromRowDeep(pointRow)
  if (low == null && scdP.low != null) low = scdP.low
  if (high == null && scdP.high != null) high = scdP.high
  if (low != null && high != null && Number.isFinite(low) && Number.isFinite(high) && low < high) {
    return { low, high, durationsMin: [] }
  }
  if (low == null && high != null && Number.isFinite(high) && high > 0) {
    return { low: 0, high, durationsMin: [] }
  }
  return null
}

/** When his/hi are missing but setpoint exists, ±5% band (min width) for three chart zones. */
function zoneBandFromSetpointMarginOnRow(pointRow, limitsRow) {
  if (!pointRow || typeof pointRow !== 'object') return null
  const lr = limitsRow && typeof limitsRow === 'object' ? limitsRow : null
  let sp = limitNumberPreferSkysparkRow(lr, pointRow, CHART_ZONE_SP_KEYS)
  if (sp == null) {
    const sc = scavengedLimitTripleFromRow(pointRow)
    if (sc.sp != null) sp = sc.sp
  }
  if (sp == null && lr) {
    const scL = scavengedLimitTripleFromRow(lr)
    if (scL.sp != null) sp = scL.sp
  }
  if (sp == null) {
    const scdP = scavengedLimitTripleFromRowDeep(pointRow)
    if (scdP.sp != null) sp = scdP.sp
  }
  if (sp == null && lr) {
    const scdL = scavengedLimitTripleFromRowDeep(lr)
    if (scdL.sp != null) sp = scdL.sp
  }
  if (sp == null || !Number.isFinite(sp)) return null
  const margin = Math.max(Math.abs(sp) * 0.05, 0.1, 1e-9)
  const low = sp - margin
  const high = sp + margin
  if (low < high) return { low, high, durationsMin: [] }
  return null
}

/** Normalized tokens for linking a telemetry point to rule sparks' `asset_ref` (equipment target). */
export function telemetryPointAssetMatchKeys(pointRow) {
  const keys = new Set()
  if (!pointRow || typeof pointRow !== 'object') return keys
  const add = (v) => {
    const n = normalizeLinkToken(v)
    if (n) keys.add(n)
  }
  for (const r of pointEquipRefCandidates(pointRow)) add(r)
  if (pointRow.equipRefId != null) add(String(pointRow.equipRefId))
  add(haystackRefKey(pointRow.id))
  if (pointRow._id != null) add(String(pointRow._id))
  if (pointRow._userItemId != null) add(String(pointRow._userItemId))
  if (pointRow._sourceId != null) add(String(pointRow._sourceId))
  if (pointRow._equipmentId != null) add(String(pointRow._equipmentId))
  return keys
}

function sparkRowAssetRef(sp) {
  if (!sp || typeof sp !== 'object') return ''
  const v =
    sp.asset_ref ??
    sp.assetRef ??
    sp.target_ref ??
    sp.targetRef ??
    sp.ipa_data?.properties?.asset_ref?.val ??
    sp.ipa_data?.properties?.asset_ref ??
    sp.ipa_data?.properties?.target_ref?.val ??
    sp.ipa_data?.properties?.targetRef?.val
  if (v == null) return ''
  if (typeof v === 'object') {
    const k = haystackRefKey(v)
    if (k) return k
    const rawVal = v.val ?? v.value
    if (rawVal != null) return String(rawVal).trim()
  }
  return String(v).trim()
}

function sparkRowAssetDis(sp) {
  if (!sp || typeof sp !== 'object') return ''
  const v = sp.asset_dis ?? sp.ipa_data?.properties?.asset_dis?.val ?? sp.ipa_data?.properties?.asset_dis
  if (v == null) return ''
  if (typeof v === 'object') {
    const d = v.display ?? v.dis ?? v.val ?? v.value
    if (d != null) return String(d).trim()
  }
  return String(v).trim()
}

function equipRefDisplayNormalized(pointRow) {
  const er = pointRow?.equipRef
  if (!er || typeof er !== 'object') return ''
  const d = er.display ?? er.dis
  if (d == null) return ''
  return normalizeLinkToken(String(d))
}

export function sparkRowRuleRef(sp) {
  if (!sp || typeof sp !== 'object') return ''
  const v = sp.rule_ref ?? sp.ipa_data?.properties?.rule_ref?.val ?? sp.ipa_data?.properties?.rule_ref
  if (v == null) return ''
  if (typeof v === 'object') {
    const k = haystackRefKey(v)
    if (k) return k
    const rawVal = v.val ?? v.value
    if (rawVal != null) return String(rawVal).trim()
  }
  return String(v).trim()
}

function preferredRuleRefMatchKeySet(preferredRuleRefKeys) {
  const set = new Set()
  if (!Array.isArray(preferredRuleRefKeys)) return set
  for (const k of preferredRuleRefKeys) {
    if (k == null || k === '') continue
    if (typeof k === 'object') {
      const hk = haystackRefKey(k)
      if (hk) set.add(normalizeLinkToken(hk))
      continue
    }
    set.add(normalizeLinkToken(String(k)))
  }
  return set
}

/**
 * When the UI has a SkySpark rule context (e.g. alert `ruleRef`), prefer spark/explain rows whose
 * `rule_ref` matches. If none match, returns the original rows so asset-only matches still show.
 */
export function filterRuleSparkRowsByPreferredRuleRef(rows, preferredRuleRefKeys) {
  const keyset = preferredRuleRefMatchKeySet(preferredRuleRefKeys)
  if (keyset.size === 0) return rows || []
  const matched = []
  for (const r of rows || []) {
    const rr = sparkRowRuleRef(r)
    if (!rr) continue
    const n = normalizeLinkToken(rr)
    if (n && keyset.has(n)) matched.push(r)
  }
  return matched.length ? matched : rows || []
}

function sparkRowRuleDis(sp) {
  if (!sp || typeof sp !== 'object') return ''
  const v = sp.rule_dis ?? sp.ipa_data?.properties?.rule_dis?.val ?? sp.ipa_data?.properties?.rule_dis
  if (v == null) return ''
  if (typeof v === 'object') {
    const d = v.display ?? v.dis ?? v.val ?? v.value
    if (d != null) return String(d).trim()
  }
  return String(v).trim()
}

/**
 * Label for rule-spark graph nodes: SkySpark `rule_dis`, else compact `rule_ref`, else a fallback.
 */
export function ruleSparkGraphNodeLabel(sp) {
  const d = sparkRowRuleDis(sp)
  if (d) return d
  const r = sparkRowRuleRef(sp)
  if (r) {
    return r.length > 56 ? `${r.slice(0, 55)}…` : r
  }
  return 'SkySpark rule'
}

/**
 * Raw `spark_explain` / `spark_trigger_explain` before display coercion (string, JSON string, or dict).
 * Used to parse SkySpark `ruleSparkExplain` dicts with `help` + `tuning`.
 */
export function sparkRowExplainRaw(sp) {
  return sparkRowExplainFieldRaw(sp, ['spark_explain', 'sparkExplain'], 'spark_explain')
}

export function sparkRowTriggerExplainRaw(sp) {
  return sparkRowExplainFieldRaw(sp, ['spark_trigger_explain', 'sparkTriggerExplain'], 'spark_trigger_explain')
}

function sparkRowExplainFieldRaw(sp, topKeys, ipaKey) {
  if (!sp || typeof sp !== 'object') return null
  for (const key of topKeys) {
    if (sp[key] == null) continue
    const top = sp[key]
    if (typeof top === 'object' && top !== null && !Array.isArray(top)) {
      if (top.val !== undefined || top.value !== undefined) {
        return top.val !== undefined ? top.val : top.value
      }
    }
    return top
  }
  const p = sp.ipa_data?.properties?.[ipaKey]
  if (p == null) return null
  if (typeof p === 'object' && (p.val !== undefined || p.value !== undefined)) {
    return p.val !== undefined ? p.val : p.value
  }
  return p
}

function formatParsedSparkExplainLine(parsed) {
  if (!parsed) return ''
  const { helpText, tuningSummary } = parsed
  if (helpText && tuningSummary) return `${helpText}\n${tuningSummary}`
  return helpText || tuningSummary || ''
}

/** Human-readable issue line from sync (`spark_explain` on `bms_rule_sparks_coll`), when the connector decoded it from `ruleSparkHis` meta/cells. */
export function sparkRowExplainText(sp) {
  const raw = normalizeSkySparkExplainRaw(sparkRowExplainRaw(sp))
  if (raw == null) return ''
  const parsed = parseRuleSparkExplainPayload(raw)
  const line = formatParsedSparkExplainLine(parsed)
  if (line) return line
  return typeof raw === 'string' ? raw.trim() : ''
}

/**
 * SkySpark `ruleSparkExplain(spark)`-style text when the sync used a custom `sparksQuery` that emits it as
 * `spark_trigger_explain` / `ruleSparkExplain` on each row (see bmsHelperTemplate `decodeSparkTriggerRowsPlain`).
 * Not available from the default `ruleSparkHis` chart grid alone.
 */
export function sparkRowTriggerExplainText(sp) {
  const raw = normalizeSkySparkExplainRaw(sparkRowTriggerExplainRaw(sp))
  if (raw == null) return ''
  const parsed = parseRuleSparkExplainPayload(raw)
  const line = formatParsedSparkExplainLine(parsed)
  if (line) return line
  return typeof raw === 'string' ? raw.trim() : ''
}

/** Normalized `asset_dis`-style tokens from an equipment row (graph context when the point lacks equipRef). */
function equipmentRowDisTokensForRuleSparks(equipmentRow) {
  const dis = new Set()
  if (!equipmentRow || typeof equipmentRow !== 'object') return dis
  const add = (v) => {
    const n = normalizeLinkToken(v)
    if (n) dis.add(n)
  }
  add(equipLabel(equipmentRow))
  const ido = equipmentRow.id
  if (ido && typeof ido === 'object') {
    add(ido.display)
    add(ido.dis)
  }
  if (typeof equipmentRow.dis === 'string') add(equipmentRow.dis)
  if (equipmentRow.navName != null) add(equipmentRow.navName)
  const idv = equipmentRow.ipa_data?.properties?.id?.val
  if (idv != null) add(String(idv))
  return dis
}

/**
 * Rule spark rows whose `asset_ref` matches the sensor's equipment (or the point id as fallback).
 * When `equipmentRow` is set (e.g. graph center / parent equip), its ids and display tokens are merged so sparks
 * still match telemetry rows that omit `equipRef` in the platform payload.
 */
export function ruleSparkRowsForTelemetryPoint(pointRow, sparkRows, equipmentRow) {
  const keys = telemetryPointAssetMatchKeys(pointRow)
  if (equipmentRow && typeof equipmentRow === 'object') {
    for (const k of equipmentRowAlertLookupKeys(equipmentRow)) {
      const n = normalizeLinkToken(k)
      if (n) keys.add(n)
    }
  }
  const pid = normalizeLinkToken(pointRowId(pointRow))
  const equipDis = equipRefDisplayNormalized(pointRow)
  const equipDisFromRow = equipmentRowDisTokensForRuleSparks(equipmentRow)
  const out = []
  const seen = new Set()
  const push = (sp) => {
    const id = sp?._id != null ? String(sp._id) : sparkRowAssetRef(sp) + '|' + sparkRowRuleRef(sp)
    if (seen.has(id)) return
    seen.add(id)
    out.push(sp)
  }
  for (const sp of sparkRows || []) {
    if (!sp || typeof sp !== 'object') continue
    const n = normalizeLinkToken(sparkRowAssetRef(sp))
    if (keys.size > 0 && n && keys.has(n)) {
      push(sp)
      continue
    }
    if (pid && n && n === pid) {
      push(sp)
      continue
    }
    const ad = normalizeLinkToken(sparkRowAssetDis(sp))
    if (ad) {
      if (equipDis && ad === equipDis) {
        push(sp)
        continue
      }
      if (equipDisFromRow.has(ad)) {
        push(sp)
        continue
      }
      const pName = telemetryPointRowDisOrNavToken(pointRow)
      if (pName && ad === pName) {
        push(sp)
        continue
      }
    }
  }
  return out
}

function ruleCatalogRowRefKey(ruleRow) {
  if (!ruleRow || typeof ruleRow !== 'object') return ''
  const id = haystackRefKey(ruleRow.id)
  if (id) return normalizeLinkToken(id)
  if (ruleRow._sourceId != null) return normalizeLinkToken(String(ruleRow._sourceId))
  return ''
}

function ruleCatalogRowHelp(ruleRow) {
  if (!ruleRow || typeof ruleRow !== 'object') return ''
  const h = ruleRow.help ?? ruleRow.ipa_data?.properties?.help?.val
  if (typeof h === 'string') return h.trim()
  return ''
}

function ruleCatalogRowDis(ruleRow) {
  if (!ruleRow || typeof ruleRow !== 'object') return ''
  if (typeof ruleRow.dis === 'string') return ruleRow.dis.trim()
  if (ruleRow.dis && typeof ruleRow.dis === 'object')
    return String(ruleRow.dis.display ?? ruleRow.dis.val ?? '').trim()
  if (typeof ruleRow.navName === 'string') return ruleRow.navName.trim()
  return ''
}

function ruleCatalogRowRuleOn(ruleRow) {
  if (!ruleRow || typeof ruleRow !== 'object') return ''
  const v =
    ruleRow.ruleOn ??
    ruleRow.ipa_data?.properties?.ruleOn?.val ??
    ruleRow.ipa_data?.properties?.ruleOn
  if (v == null) return ''
  if (typeof v === 'object') {
    return String(v.display ?? v.dis ?? v.val ?? v.value ?? '').trim()
  }
  return String(v).trim()
}

const RULE_ON_STOPWORDS = new Set([
  'and',
  'or',
  'not',
  'eq',
  'ne',
  'is',
  'in',
  'if',
  'then',
  'else',
  'true',
  'false',
  'null',
  'read',
  'readall',
  'his',
  'span',
])

/**
 * Split SkySpark `ruleOn` Axon text into word-like tokens for fuzzy matching to point/equip tags.
 */
export function tokenizeRuleOnForTagMatch(ruleOnStr) {
  const s = String(ruleOnStr || '').trim()
  if (!s) return []
  const raw = s.match(/[a-zA-Z][a-zA-Z0-9_-]*/g) || []
  const out = []
  const seen = new Set()
  for (const t of raw) {
    const low = t.toLowerCase()
    if (t.length < 2) continue
    if (RULE_ON_STOPWORDS.has(low)) continue
    if (seen.has(low)) continue
    seen.add(low)
    out.push(t)
  }
  return out
}

function addHaystackBlobTokens(tokens, blob) {
  if (blob == null) return
  const s =
    typeof blob === 'string'
      ? blob.trim()
      : typeof blob === 'number' && Number.isFinite(blob)
        ? String(blob)
        : ''
  if (!s) return
  const parts = s.split(/[^a-zA-Z0-9]+/).filter((p) => p.length >= 2)
  for (const p of parts) tokens.add(p.toLowerCase())
}

function harvestMarkerTokensFromRow(row, tokens) {
  if (!row || typeof row !== 'object') return
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('_')) continue
    if (v === true && /^[a-zA-Z]/.test(k)) tokens.add(k.toLowerCase())
  }
}

function harvestIpaPropertyTokens(row, tokens) {
  const props = row?.ipa_data?.properties
  if (!props || typeof props !== 'object') return
  for (const [k, pv] of Object.entries(props)) {
    if (pv === true) tokens.add(k.toLowerCase())
    else if (pv && typeof pv === 'object') {
      addHaystackBlobTokens(tokens, pv.val ?? pv.value ?? pv.display ?? pv.dis)
    } else addHaystackBlobTokens(tokens, pv)
  }
}

/**
 * Lowercase tokens derived from Haystack-ish fields on the telemetry point and optional equipment row
 * (markers, navName, name, dis, ipa_data.properties, etc.).
 */
export function haystackTagTokensForPointRow(pointRow, equipmentRow) {
  const tokens = new Set()

  const harvestPoint = (row) => {
    if (!row || typeof row !== 'object') return
    addHaystackBlobTokens(tokens, row.navName)
    addHaystackBlobTokens(tokens, row.name)
    if (typeof row.dis === 'string') addHaystackBlobTokens(tokens, row.dis)
    else if (row.dis && typeof row.dis === 'object')
      addHaystackBlobTokens(tokens, row.dis.display ?? row.dis.val ?? row.dis.dis)
    addHaystackBlobTokens(tokens, haystackRefKey(row.id))
    harvestMarkerTokensFromRow(row, tokens)
    harvestIpaPropertyTokens(row, tokens)
  }

  harvestPoint(pointRow)
  if (equipmentRow && typeof equipmentRow === 'object') {
    addHaystackBlobTokens(tokens, equipLabel(equipmentRow))
    harvestPoint(equipmentRow)
  }

  return tokens
}

/**
 * Rules from `bms_rules_coll` whose `ruleOn` contains at least one token that also appears on the
 * selected sensor (and optional parent equipment) tag corpus. For debugging / discovery when sparks
 * do not yet link the asset.
 *
 * @returns {{ matches: Array<{ dis: string, ruleOn: string, matchedTokens: string[], ruleRef: string }>, sensorTokens: string[] }}
 */
export function matchRulesCatalogRowsByRuleOnTags(pointRow, catalogRows, equipmentRow) {
  const sensorTokens = haystackTagTokensForPointRow(pointRow, equipmentRow)
  const matches = []
  const seenKey = new Set()

  for (const row of catalogRows || []) {
    if (!row || typeof row !== 'object') continue
    const ruleOn = ruleCatalogRowRuleOn(row)
    const rtoks = tokenizeRuleOnForTagMatch(ruleOn)
    const hit = rtoks.filter((t) => sensorTokens.has(t.toLowerCase()))
    if (!hit.length) continue
    const dis = ruleCatalogRowDis(row)
    const ruleRef = ruleCatalogRowRefKey(row)
    const dedupe =
      row._id != null ? String(row._id) : `${ruleRef}\u001f${dis}\u001f${ruleOn.slice(0, 40)}`
    if (seenKey.has(dedupe)) continue
    seenKey.add(dedupe)
    matches.push({
      dis: dis || ruleRef || '(no dis)',
      ruleOn,
      matchedTokens: hit,
      ruleRef,
    })
  }

  matches.sort((a, b) => a.dis.localeCompare(b.dis, undefined, { sensitivity: 'base' }))
  const sensorTokensArr = [...sensorTokens].sort()
  return { matches, sensorTokens: sensorTokensArr }
}

/**
 * Human-readable rule context for the sensor panel: titles from `bms_rule_sparks_coll` plus optional
 * `help` from `bms_rules_coll` when rule refs match.
 */
export function formatSensorLinkedRulesSummary(
  pointRow,
  sparkRows,
  catalogRows,
  { maxRules = 8, maxHelpLen = 420, equipmentRow } = {}
) {
  if (!pointRow || typeof pointRow !== 'object') return ''

  const catalogByRef = new Map()
  for (const cr of catalogRows || []) {
    const k = ruleCatalogRowRefKey(cr)
    if (k) catalogByRef.set(k, cr)
  }

  const merged = new Map()

  const pushRule = (refRaw, titleRaw, preferCatalogTitle = false) => {
    const refNorm = refRaw ? normalizeLinkToken(refRaw) : ''
    const cat = refNorm ? catalogByRef.get(refNorm) : null
    let title = (titleRaw || '').trim()
    if (preferCatalogTitle && cat) {
      const cd = ruleCatalogRowDis(cat)
      if (cd) title = cd
    }
    if (!title && cat) title = ruleCatalogRowDis(cat)
    const help = cat ? ruleCatalogRowHelp(cat) : ''
    let helpTrim = help
    if (helpTrim.length > maxHelpLen) helpTrim = `${helpTrim.slice(0, maxHelpLen).trim()}…`
    const key = refNorm || title.toLowerCase()
    if (!key) return
    if (!title && !helpTrim) return
    if (!merged.has(key)) merged.set(key, { title: title || 'SkySpark rule', help: helpTrim })
  }

  for (const sp of ruleSparkRowsForTelemetryPoint(pointRow, sparkRows, equipmentRow)) {
    pushRule(sparkRowRuleRef(sp), sparkRowRuleDis(sp), false)
  }

  const pointRuleRefs = [
    haystackRefKey(pointRow.ruleRef),
    haystackRefKey(pointRow.associatedRule),
    pointRow.rule_ref != null ? String(pointRow.rule_ref) : '',
  ].filter(Boolean)
  for (const pr of pointRuleRefs) pushRule(pr, '', true)

  const entries = [...merged.values()].filter((e) => e.title || e.help)
  if (!entries.length) return ''
  const slice = entries.slice(0, maxRules)
  const parts = slice.map((e) => (e.help ? `${e.title} — ${e.help}` : e.title))
  return `SkySpark rules linked to this equipment: ${parts.join(' \u2022 ')}`
}

const RULES_LINKED_SUMMARY_PREFIX = 'SkySpark rules linked to this equipment: '

function sparkRowDateTimeDisplay(sp) {
  if (!sp || typeof sp !== 'object') return ''
  const raw =
    sp.spark_dateTime ?? sp.ipa_data?.properties?.spark_dateTime?.val ?? sp.ipa_data?.properties?.spark_dateTime
  if (raw == null) return ''
  return typeof raw === 'object'
    ? String(raw.val ?? raw.value ?? raw.display ?? raw.dis ?? '').trim()
    : String(raw).trim()
}

function sparkRowDurationHrDisplay(sp) {
  if (!sp || typeof sp !== 'object') return null
  const d = Number(sp.spark_duration_hr ?? sp.ipa_data?.properties?.spark_duration_hr?.val)
  return Number.isFinite(d) ? d : null
}

/**
 * If the platform stored a JSON object as a string (or Haystack `val` unwrapped to string), parse to a dict.
 */
function normalizeSkySparkExplainRaw(raw) {
  if (raw == null) return null
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    const t = raw.trim()
    if (!t) return null
    if (t.startsWith('{')) {
      try {
        const o = JSON.parse(t)
        if (o && typeof o === 'object') return o
      } catch {
        return raw
      }
    }
    return raw
  }
  return raw
}

/** `help` / `msg` may be Haystack scalars (e.g. `{ val, dis }`), not plain strings. */
function explainHelpTextFromField(v) {
  if (v == null) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v === 'object') return haystackStatusText(v)
  return String(v).trim()
}

function parseTuningObjectMaybeString(tuning) {
  if (tuning == null) return null
  if (typeof tuning === 'object') return tuning
  if (typeof tuning === 'string') {
    const t = tuning.trim()
    if (t.startsWith('{')) {
      try {
        const o = JSON.parse(t)
        return o && typeof o === 'object' ? o : null
      } catch {
        return null
      }
    }
  }
  return null
}

/** Haystack / SkySpark keys sometimes appear on the explain dict instead of under `tuning`. */
const SPARK_EXPLAIN_TUNING_TOP_KEYS = [
  'loLimit',
  'hiLimit',
  'onDelay',
  'offDelay',
  'delayMin',
  'delay',
  'dur',
  'durationMin',
  'durMin',
  'duration',
  'lo',
  'hi',
  'sp',
  'setpoint',
]

function explainFieldFromRow(row, topKeys) {
  if (!row || typeof row !== 'object') return null
  for (const k of topKeys) {
    if (row[k] != null) return row[k]
  }
  const p = row.ipa_data?.properties
  if (!p || typeof p !== 'object') return null
  for (const k of topKeys) {
    if (p[k] != null) return p[k]
  }
  return null
}

function normalizeOneExplainField(val) {
  if (val == null) return null
  if (typeof val === 'object' && !Array.isArray(val)) {
    const inner = val.val ?? val.value
    if (inner != null && typeof inner === 'object') return normalizeSkySparkExplainRaw(inner)
    if (typeof inner === 'string' || typeof inner === 'number') return normalizeSkySparkExplainRaw(inner)
    return normalizeSkySparkExplainRaw(val)
  }
  return normalizeSkySparkExplainRaw(val)
}

/**
 * Merge multiple SkySpark explain fragments (e.g. trigger text in `rule_spark_explain` + tuning in `spark_explain`).
 * First object wins for `help`; `tuning` and top-level limit/delay keys are unioned (later fills gaps).
 */
function mergeSkySparkExplainFragments(normalizedObjs) {
  const objs = normalizedObjs.filter((o) => o != null && typeof o === 'object' && !Array.isArray(o))
  if (objs.length === 0) return null
  if (objs.length === 1) return objs[0]
  const tuning = {}
  for (const o of objs) {
    const nested = parseTuningObjectMaybeString(o.tuning)
    if (nested && typeof nested === 'object') Object.assign(tuning, nested)
    for (const k of SPARK_EXPLAIN_TUNING_TOP_KEYS) {
      if (o[k] != null && tuning[k] == null) tuning[k] = o[k]
    }
  }
  const out = {}
  for (const o of objs) {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'tuning' || k === 'help' || k === 'msg') continue
      if (out[k] == null) out[k] = v
    }
  }
  let help = ''
  for (const o of objs) {
    const h = explainHelpTextFromField(o.help) || explainHelpTextFromField(o.msg)
    if (h) {
      help = h
      break
    }
  }
  if (help) out.help = help
  if (Object.keys(tuning).length) out.tuning = tuning
  return out
}

/** Raw `rule_spark_explain` / `ruleSparkExplain` payload (string, JSON string, or nested Haystack dict). */
function ruleSparkExplainRawFromRow(row) {
  if (!row || typeof row !== 'object') return null
  const fieldGroups = [
    ['rule_spark_explain', 'ruleSparkExplain'],
    ['spark_explain', 'sparkExplain'],
    ['grid_explain', 'gridExplain'],
  ]
  const frags = []
  for (const keys of fieldGroups) {
    const val = explainFieldFromRow(row, keys)
    const n = normalizeOneExplainField(val)
    if (n != null && n !== '') frags.push(n)
  }
  if (frags.length === 0) return null
  const normalized = frags.map((f) => (typeof f === 'string' ? normalizeSkySparkExplainRaw(f) : f))
  const objects = normalized.filter((f) => f != null && typeof f === 'object' && !Array.isArray(f))
  if (objects.length === 0) return normalized[0] ?? null
  if (objects.length === 1) return objects[0]
  return mergeSkySparkExplainFragments(objects)
}

/**
 * Pull numeric limits / delay from SkySpark-style `tuning` (or top-level) dicts.
 * @returns {{ lo: number|null, hi: number|null, delayMin: number|null }}
 */
function extractSparkExplainTuningNumbers(tuning) {
  if (!tuning || typeof tuning !== 'object') return { lo: null, hi: null, delayMin: null }
  const takeNum = (o, keys) => {
    for (const k of keys) {
      if (o[k] == null) continue
      const n = haystackScalarNumber(o[k])
      if (n != null) return n
    }
    return null
  }
  // SkySpark often uses onDelay/offDelay (Haystack quantities with val/unit), not delayMin.
  let delayMin = takeNum(tuning, [
    'onDelay',
    'on_delay',
    'offDelay',
    'off_delay',
    'delayMin',
    'delay_min',
    'durMin',
    'durationMin',
    'delay',
  ])
  if (delayMin != null && delayMin > 10000) delayMin = delayMin / 60000
  else if (delayMin != null && delayMin > 500 && delayMin <= 10000) delayMin = delayMin / 60

  return {
    lo: takeNum(tuning, ['loLimit', 'lo_limit', 'lowLimit', 'lolimit', 'lo']),
    hi: takeNum(tuning, ['hiLimit', 'hi_limit', 'highLimit', 'hilimit', 'hi']),
    delayMin,
  }
}

/**
 * Parse SkySpark `ruleSparkExplain` dict (`help` + `tuning`) or plain string / JSON string.
 * @returns {{ helpText: string, tuning: { lo: number|null, hi: number|null, delayMin: number|null }, tuningSummary: string, tuningPayload: object|null }}
 */
export function parseRuleSparkExplainPayload(raw) {
  const emptyTuning = { lo: null, hi: null, delayMin: null }
  const empty = { helpText: '', tuning: { ...emptyTuning }, tuningSummary: '', tuningPayload: null }

  let obj = raw
  if (raw == null) return { ...empty }

  if (typeof raw === 'string') {
    const t = raw.trim()
    if (!t) return { ...empty }
    if (t.startsWith('{')) {
      try {
        obj = JSON.parse(t)
      } catch {
        return { helpText: t, tuning: { ...emptyTuning }, tuningSummary: '', tuningPayload: null }
      }
    } else {
      return { helpText: t, tuning: { ...emptyTuning }, tuningSummary: '', tuningPayload: null }
    }
  }

  if (!obj || typeof obj !== 'object') {
    const s = String(raw).trim()
    return { helpText: s, tuning: { ...emptyTuning }, tuningSummary: '', tuningPayload: null }
  }

  let helpText = explainHelpTextFromField(obj.help)
  if (!helpText) helpText = explainHelpTextFromField(obj.msg)
  if (!helpText) helpText = explainHelpTextFromField(obj.text)
  if (!helpText) helpText = explainHelpTextFromField(obj.dis)

  const tuningObj = parseTuningObjectMaybeString(obj.tuning)
  let tuningPayload = null
  if (tuningObj) {
    try {
      tuningPayload = JSON.parse(JSON.stringify(tuningObj))
    } catch {
      tuningPayload = null
    }
  }
  const fromTuning = tuningObj ? extractSparkExplainTuningNumbers(tuningObj) : null
  const direct = extractSparkExplainTuningNumbers(obj)
  const tuning = {
    lo: direct.lo ?? fromTuning?.lo ?? null,
    hi: direct.hi ?? fromTuning?.hi ?? null,
    delayMin: direct.delayMin ?? fromTuning?.delayMin ?? null,
  }

  const parts = []
  if (tuning.lo != null && tuning.hi != null && tuning.lo < tuning.hi) {
    parts.push(`Band ${tuning.lo}–${tuning.hi}`)
  } else {
    if (tuning.lo != null) parts.push(`Lo ${tuning.lo}`)
    if (tuning.hi != null) parts.push(`Hi ${tuning.hi}`)
  }
  if (tuning.delayMin != null && tuning.delayMin > 0) parts.push(`delay ${Math.round(tuning.delayMin)} min`)

  const tuningSummary = parts.join(' · ')

  if (!helpText) {
    const fallback = haystackStatusText(obj)
    if (fallback && !/^\[object/i.test(fallback)) helpText = fallback
  }

  return { helpText, tuning, tuningSummary, tuningPayload }
}

function sparkExplainCollRowText(row) {
  const raw = ruleSparkExplainRawFromRow(row)
  if (raw == null) return ''
  if (typeof raw === 'string') return raw.trim()
  const { helpText, tuningSummary } = parseRuleSparkExplainPayload(raw)
  if (helpText && tuningSummary) return `${helpText}\n${tuningSummary}`
  return helpText || tuningSummary || ''
}

/** Pretty-print SkySpark `tuning` object for the spark-explain detail panel (length-capped). */
function formatSparkExplainTuningPayloadJson(tuningPayload, maxChars = 12000) {
  if (!tuningPayload || typeof tuningPayload !== 'object') return ''
  try {
    const s = JSON.stringify(tuningPayload, null, 2)
    if (s.length <= maxChars) return s
    return `${s.slice(0, maxChars - 1).trim()}…`
  } catch {
    return ''
  }
}

/**
 * Build a plain object to show as tuning JSON: prefer `obj.tuning`, else top-level Haystack limit/delay fields
 * (SkySpark sometimes omits a `tuning` wrapper and puts `loLimit` / `onDelay` on the rule explain dict).
 */
function buildSparkExplainTuningDisplayPayload(parsed, raw) {
  if (parsed?.tuningPayload && typeof parsed.tuningPayload === 'object') {
    try {
      return JSON.parse(JSON.stringify(parsed.tuningPayload))
    } catch {
      return parsed.tuningPayload
    }
  }
  let obj = raw
  if (obj != null && typeof obj === 'string' && obj.trim().startsWith('{')) {
    try {
      obj = JSON.parse(obj)
    } catch {
      obj = null
    }
  }
  if (!obj || typeof obj !== 'object') return null
  const nested = parseTuningObjectMaybeString(obj.tuning)
  if (nested && typeof nested === 'object') return nested
  const keys = [
    'loLimit',
    'hiLimit',
    'onDelay',
    'offDelay',
    'delayMin',
    'delay',
    'dur',
    'durationMin',
    'durMin',
    'duration',
    'lo',
    'hi',
    'sp',
    'setpoint',
  ]
  const out = {}
  for (const k of keys) {
    if (obj[k] != null) out[k] = obj[k]
  }
  return Object.keys(out).length ? out : null
}

/** Ids for linking / locating a `bms_spark_explain_coll` grid row (platform item vs Haystack ref). */
function sparkExplainCollRowIds(row) {
  if (!row || typeof row !== 'object') return { platformItemId: '', refId: '' }
  const platformItemId =
    row._userItemId != null
      ? String(row._userItemId).trim()
      : row._id != null
        ? String(row._id).trim()
        : ''
  const refId = collRowIdValue(row) || ''
  return { platformItemId, refId }
}

/**
 * Content for the sensor panel block directly under the telemetry line chart: human-readable
 * `ruleSparkExplain(spark)`-style text from `bms_spark_explain_coll` (02b steps 12–13) when present,
 * else from `bms_rule_sparks_coll` (`spark_trigger_explain` / `spark_explain` from custom sparksQuery, 02b 8–9).
 *
 * @returns {{ hasContent: boolean, items: Array<{ source: 'explain_coll'|'rule_sparks', ruleDis: string, dateTime: string, triggerExplain: string, helpText: string, tuning: { lo: number|null, hi: number|null, delayMin: number|null }, tuningPayload: object|null, tuningSummary: string, gridExplain: string, tuningPayloadFormatted: string, sparkExplainCollIds: { platformItemId: string, refId: string } }>, hint: string }}
 * Only sparks whose event time falls on the **same local calendar day as the newest** matching spark are returned (latest-day slice).
 * @param [options.preferredRuleRefKeys] Haystack rule id(s) — when set (e.g. from alert `ruleRef`), spark/explain rows are filtered to matching `rule_ref` when possible; otherwise asset-matched rows are kept.
 */
export function buildSensorSparkExplainSectionModel(
  pointRow,
  sparkRows,
  equipmentRow,
  { maxItems = 8, explainCollRows = [], preferredRuleRefKeys = null } = {}
) {
  if (!pointRow || typeof pointRow !== 'object') {
    return { hasContent: false, items: [], hint: '' }
  }
  let matchedSparks = ruleSparkRowsForTelemetryPoint(pointRow, sparkRows || [], equipmentRow)
  let matchedExplainColl = ruleSparkRowsForTelemetryPoint(pointRow, explainCollRows || [], equipmentRow)
  if (Array.isArray(preferredRuleRefKeys) && preferredRuleRefKeys.length > 0) {
    matchedSparks = filterRuleSparkRowsByPreferredRuleRef(matchedSparks, preferredRuleRefKeys)
    matchedExplainColl = filterRuleSparkRowsByPreferredRuleRef(matchedExplainColl, preferredRuleRefKeys)
  }

  const logExplain =
    typeof console !== 'undefined' &&
    typeof console.log === 'function' &&
    (typeof window !== 'undefined' && window.localStorage?.getItem('DEBUG_BMS_SPARK_EXPLAIN') === '1'
      ? true
      : typeof process !== 'undefined' &&
        process.env &&
        process.env.NODE_ENV !== 'production')

  if (logExplain) {
    console.log(
      '[bms spark explain] buildSensorSparkExplainSectionModel — which source: ' +
        '`bms_spark_explain_coll` rows are merged first (field `rule_spark_explain` / parsed help+tuning); ' +
        'then `bms_rule_sparks_coll` rows add `spark_trigger_explain` (preferred) and `spark_explain` (grid). ' +
        'Both can appear; dedupe by rule+time+text prefix.',
      {
        explainCollInputCount: Array.isArray(explainCollRows) ? explainCollRows.length : 0,
        ruleSparksInputCount: Array.isArray(sparkRows) ? sparkRows.length : 0,
        matchedExplainCollCount: matchedExplainColl.length,
        matchedSparksForPointCount: matchedSparks.length,
      }
    )
  }

  const enriched = []
  const seen = new Set()

  for (const er of matchedExplainColl) {
    const raw = ruleSparkExplainRawFromRow(er)
    const parsed = parseRuleSparkExplainPayload(raw != null ? raw : '')
    const triggerExplain = parsed.helpText
    const tuningSummary = parsed.tuningSummary
    const fallbackText = !triggerExplain && !tuningSummary ? sparkExplainCollRowText(er) : ''
    if (logExplain) {
      console.log('[bms spark explain] source=bms_spark_explain_coll (rule_spark_explain payload → parseRuleSparkExplainPayload)', {
        row: er,
        rawRuleSparkExplain: raw,
        parsed,
        helpText: parsed.helpText,
        tuningNumbers: parsed.tuning,
        tuningPayload: parsed.tuningPayload,
        triggerExplainFromParsedHelp: triggerExplain,
        tuningSummary,
        fallbackTextWhenNoHelpOrTuning: fallbackText,
      })
    }
    if (!triggerExplain && !tuningSummary && !fallbackText) continue
    const primary = triggerExplain || fallbackText || tuningSummary
    const ruleDis = sparkRowRuleDis(er) || 'SkySpark rule'
    const dt = sparkRowDateTimeDisplay(er)
    const dedupe = `${ruleDis}|${dt}|${primary.slice(0, 96)}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    const collIds = sparkExplainCollRowIds(er)
    enriched.push({
      ruleDis,
      dateTime: dt,
      triggerExplain: triggerExplain || fallbackText || '',
      helpText: triggerExplain || '',
      tuning: parsed.tuning,
      tuningPayload: parsed.tuningPayload,
      tuningSummary: tuningSummary && tuningSummary !== (triggerExplain || fallbackText) ? tuningSummary : '',
      gridExplain: '',
      tuningPayloadFormatted: formatSparkExplainTuningPayloadJson(
        buildSparkExplainTuningDisplayPayload(parsed, raw != null ? raw : '')
      ),
      sparkExplainCollIds: collIds,
      sortKey: parseRuleSparkDateTimeMs(er),
      source: 'explain_coll'
    })
  }

  for (const sp of matchedSparks) {
    const rawTr = normalizeSkySparkExplainRaw(sparkRowTriggerExplainRaw(sp))
    const rawGr = normalizeSkySparkExplainRaw(sparkRowExplainRaw(sp))
    const pTr = parseRuleSparkExplainPayload(rawTr ?? '')
    const pGr = parseRuleSparkExplainPayload(rawGr ?? '')

    let triggerExplain = pTr.helpText || ''
    let tuningSummary = pTr.tuningSummary || ''
    const pTrAny = !!(pTr.helpText || pTr.tuningSummary)
    const pGrAny = !!(pGr.helpText || pGr.tuningSummary)

    if (!pTrAny && pGrAny) {
      triggerExplain = pGr.helpText || ''
      tuningSummary = pGr.tuningSummary || ''
    }

    let gridExplain = ''
    if (pTrAny && pGrAny) {
      const a = [pTr.helpText, pTr.tuningSummary].filter(Boolean).join('\n')
      const b = [pGr.helpText, pGr.tuningSummary].filter(Boolean).join('\n')
      if (b && b !== a) gridExplain = b
    }

    const tuningNums = pTrAny ? pTr.tuning : pGr.tuning
    const tuningPayloadOut = pTrAny ? pTr.tuningPayload : pGr.tuningPayload

    if (logExplain) {
      console.log('[bms spark explain] source=bms_rule_sparks_coll (spark_trigger_explain + spark_explain parsed as ruleSparkExplain dict when JSON)', {
        row: sp,
        raw_spark_trigger_explain: rawTr,
        raw_spark_explain: rawGr,
        parsed_trigger: pTr,
        parsed_grid: pGr,
        helpText: triggerExplain,
        tuningNumbers: tuningNums,
        tuningPayload: tuningPayloadOut,
        tuningSummary,
        gridExplain,
      })
    }

    if (!triggerExplain && !tuningSummary && !gridExplain) continue
    const ruleDis = sparkRowRuleDis(sp) || 'SkySpark rule'
    const dt = sparkRowDateTimeDisplay(sp)
    const primary = [triggerExplain, tuningSummary].filter(Boolean).join('\n') || gridExplain
    const dedupe = `${ruleDis}|${dt}|${primary.slice(0, 96)}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    enriched.push({
      ruleDis,
      dateTime: dt,
      triggerExplain,
      helpText: triggerExplain,
      tuning: tuningNums,
      tuningPayload: tuningPayloadOut,
      tuningSummary: tuningSummary && tuningSummary !== triggerExplain ? tuningSummary : '',
      gridExplain,
      tuningPayloadFormatted: '',
      sparkExplainCollIds: { platformItemId: '', refId: '' },
      sortKey: parseRuleSparkDateTimeMs(sp),
      source: 'rule_sparks'
    })
  }

  const enrichedLatestDay = filterSparkExplainEnrichedToLatestCalendarDay(enriched)

  enrichedLatestDay.sort((a, b) => b.sortKey - a.sortKey)
  const items = enrichedLatestDay
    .slice(0, maxItems)
    .map(({ sortKey: _sk, ...row }) => row)

  if (logExplain) {
    console.log('[bms spark explain] merged section items (latest calendar day only; dedupe/sort; UI strips `source`)', {
      enrichedCountBeforeDayFilter: enriched.length,
      enrichedCountAfterDayFilter: enrichedLatestDay.length,
      itemsShown: items,
      enrichedSourcesOrder: enrichedLatestDay.map((e) => e.source),
    })
  }

  let hint = ''
  if (!items.length) {
    if (matchedExplainColl.length > 0 || matchedSparks.length > 0) {
      hint =
        'Sparks match this sensor, but no explain text was found. Run spark explain sync (02b steps 12–13) with `cmd.sparkExplainQuery`, or rule sparks sync (8–9) with `cmd.sparksQuery` that includes `ruleSparkExplain`.'
    } else {
      hint =
        'No spark or explain rows match this sensor. Run rule sparks sync (02b steps 8–9) and optionally spark explain sync (12–13), or adjust equipment/point refs.'
    }
  }

  return { hasContent: items.length > 0, items, hint }
}

function buildSparkExplainAppendixForRulesPanel(matchedExplainRows, { maxItems = 4, maxChars = 880 } = {}) {
  const rows = [...(matchedExplainRows || [])]
    .map((er) => ({ er, t: parseRuleSparkDateTimeMs(er) }))
    .sort((a, b) => b.t - a.t)
    .slice(0, maxItems)
  const parts = []
  for (const { er } of rows) {
    const raw = ruleSparkExplainRawFromRow(er)
    const parsed = parseRuleSparkExplainPayload(raw != null ? raw : '')
    const dis = sparkRowRuleDis(er) || 'SkySpark rule'
    const dt = sparkRowDateTimeDisplay(er)
    const head = dt ? `${dis} · ${dt}` : dis
    const detail = [parsed.helpText, parsed.tuningSummary].filter(Boolean).join(' — ')
    if (!detail) {
      const leg = sparkExplainCollRowText(er)
      if (!leg) continue
      parts.push(`${head}: ${leg}`)
    } else {
      parts.push(`${head}: ${detail}`)
    }
  }
  let out = parts.join(' • ')
  if (out.length > maxChars) out = `${out.slice(0, maxChars - 1).trim()}…`
  return out
}

function mergeSparkExplainAppendixIntoRulesPanelModel(model, appendix) {
  if (!appendix || !String(appendix).trim()) return model
  const block = String(appendix).trim()
  const out = { ...model }
  const label = 'Spark explain (synced)'
  out.bodySummary = out.bodySummary ? `${out.bodySummary}\n\n${label}: ${block}` : `${label}: ${block}`
  if (out.emptyHint && (out.hasHeadline || out.bodySummary)) out.emptyHint = ''
  return out
}

/**
 * First-row highlight + remainder body for the Knowledge Graph "Rules linked to this sensor" panel.
 * Red headline: newest matching spark (rule + time + duration + catalog help) when sparks exist; else first catalog/point rule line.
 * Blue empty hint when nothing is linked.
 */
export function buildSensorRulesLinkedPanelModel(
  pointRow,
  sparkRows,
  catalogRows,
  equipmentRow,
  { maxHelpHeadline = 420, explainCollRows = [] } = {}
) {
  if (!pointRow || typeof pointRow !== 'object') {
    return {
      hasHeadline: false,
      headline: '',
      bodySummary: '',
      emptyHint:
        'No spark or linked rule text for this sensor yet. Run SkySpark rule sparks sync (02b steps 8–9) and rules catalog (10–11), or select equipment that matches spark `asset_ref` rows.',
    }
  }

  const matchedExplainColl = ruleSparkRowsForTelemetryPoint(pointRow, explainCollRows || [], equipmentRow)
  const sparkExplainAppendix = buildSparkExplainAppendixForRulesPanel(matchedExplainColl)
  const finish = (partial) => mergeSparkExplainAppendixIntoRulesPanelModel(partial, sparkExplainAppendix)

  const catalogByRef = new Map()
  for (const cr of catalogRows || []) {
    const k = ruleCatalogRowRefKey(cr)
    if (k) catalogByRef.set(k, cr)
  }

  const helpForRuleRef = (refRaw) => {
    const refNorm = refRaw ? normalizeLinkToken(refRaw) : ''
    const cat = refNorm ? catalogByRef.get(refNorm) : null
    let h = cat ? ruleCatalogRowHelp(cat) : ''
    if (h.length > maxHelpHeadline) h = `${h.slice(0, maxHelpHeadline).trim()}…`
    return h
  }

  const matchedSparks = ruleSparkRowsForTelemetryPoint(pointRow, sparkRows || [], equipmentRow)
  const newestSpark = [...matchedSparks]
    .map((sp) => ({ sp, t: parseRuleSparkDateTimeMs(sp) }))
    .sort((a, b) => b.t - a.t)[0]?.sp

  const fullSummary = formatSensorLinkedRulesSummary(pointRow, sparkRows, catalogRows, {
    equipmentRow,
    maxRules: 12,
  })

  const stripFirstBulletIfRedundant = (headline, summary) => {
    if (!summary || !summary.startsWith(RULES_LINKED_SUMMARY_PREFIX) || !headline) return summary
    const bullets = summary.slice(RULES_LINKED_SUMMARY_PREFIX.length).split(/\s*\u2022\s*/)
    if (bullets.length <= 1) return ''
    const first = bullets[0].trim()
    const headShort = headline.split(' — ')[0].trim()
    if (first && (headline.includes(first.slice(0, 48)) || first.includes(headShort.slice(0, 48)))) {
      return `${RULES_LINKED_SUMMARY_PREFIX}${bullets.slice(1).join(' • ')}`
    }
    return summary
  }

  if (newestSpark) {
    const rdis = sparkRowRuleDis(newestSpark) || 'SkySpark rule'
    const dt = sparkRowDateTimeDisplay(newestSpark)
    const dur = sparkRowDurationHrDisplay(newestSpark)
    const syncExplain = sparkRowExplainText(newestSpark)
    const triggerExplain = sparkRowTriggerExplainText(newestSpark)
    const catalogHelp = helpForRuleRef(sparkRowRuleRef(newestSpark))
    const explainShort = sparkExplainRollupSuffix(rdis, triggerExplain || syncExplain)
    const help = explainShort || catalogHelp
    const timePart = dt || 'time n/a'
    const durPart = dur != null ? ` · ${dur.toFixed(2)} hr` : ''
    const core = `${rdis} · ${timePart}${durPart}`
    const headline = help ? `${core} — ${help}` : core
    return finish({
      hasHeadline: true,
      headline,
      bodySummary: stripFirstBulletIfRedundant(headline, fullSummary),
      emptyHint: '',
    })
  }

  if (fullSummary && fullSummary.startsWith(RULES_LINKED_SUMMARY_PREFIX)) {
    const bullets = fullSummary.slice(RULES_LINKED_SUMMARY_PREFIX.length).split(/\s*\u2022\s*/)
    const first = bullets[0]?.trim()
    if (first) {
      return finish({
        hasHeadline: true,
        headline: first,
        bodySummary:
          bullets.length > 1 ? `${RULES_LINKED_SUMMARY_PREFIX}${bullets.slice(1).join(' • ')}` : '',
        emptyHint: '',
      })
    }
  }

  if (fullSummary) {
    return finish({
      hasHeadline: true,
      headline: fullSummary,
      bodySummary: '',
      emptyHint: '',
    })
  }

  return finish({
    hasHeadline: false,
    headline: '',
    bodySummary: '',
    emptyHint:
      'No spark or linked rule text for this sensor yet. Run SkySpark rule sparks sync (02b steps 8–9) and rules catalog (10–11), or check equipment/point refs against spark rows.',
  })
}

/**
 * Rule spark rows whose asset ref/dis/name mentions the equipment tag (e.g. `FCU-4-43`).
 *
 * @param {object[]} ruleSparkRows — `bms_rule_sparks_coll` rows
 * @param {string} equipmentTag — equipment id or display substring
 * @returns {object[]}
 */
export function filterRuleSparkRowsForEquipmentTag(ruleSparkRows, equipmentTag) {
  const raw = equipmentTag != null ? String(equipmentTag).trim() : ''
  if (!raw) return []
  const t = raw.toLowerCase()
  return (ruleSparkRows || []).filter((sp) => {
    if (!sp || typeof sp !== 'object') return false
    const ref = String(sparkRowAssetRef(sp) || '').toLowerCase()
    const dis = String(sparkRowAssetDis(sp) || '').toLowerCase()
    const nm = sp.name != null ? String(sp.name).toLowerCase() : ''
    return ref.includes(t) || dis.includes(t) || nm.includes(t)
  })
}

/**
 * Newest rule spark row for an equipment tag (by {@link parseRuleSparkDateTimeMs}), or `null`.
 *
 * @param {object[]} ruleSparkRows — `bms_rule_sparks_coll` rows
 * @param {string} equipmentTag
 * @returns {object|null}
 */
export function newestRuleSparkRowForEquipmentTag(ruleSparkRows, equipmentTag) {
  const rows = filterRuleSparkRowsForEquipmentTag(ruleSparkRows, equipmentTag)
  if (!rows.length) return null
  let best = rows[0]
  let bestMs = parseRuleSparkDateTimeMs(best)
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i]
    const ms = parseRuleSparkDateTimeMs(r)
    if (ms > bestMs) {
      bestMs = ms
      best = r
    }
  }
  return best
}

/**
 * One persisted “alert” per rule spark row (e.g. All Alerts / Knowledge Graph): merges `bms_rules_coll` (by `rule_ref`),
 * enriches copy from `bms_spark_explain_coll` when rule refs match (closest event time), and keeps the
 * Haystack `ruleRef` / `meta` shape expected by the Knowledge Graph.
 *
 * @param {object[]} ruleSparkRows — `bms_rule_sparks_coll`
 * @param {object[]} rulesCatalogRows — `bms_rules_coll`
 * @param {object[]} sparkExplainRows — `bms_spark_explain_coll`
 * @param {{ maxAlerts?: number }} [options]
 * @returns {object[]}
 */
export function buildSelectedAlertsFromRuleSparkCollections(
  ruleSparkRows,
  rulesCatalogRows,
  sparkExplainRows,
  { maxAlerts = 300 } = {}
) {
  const catalogByRef = new Map()
  for (const cr of rulesCatalogRows || []) {
    const k = ruleCatalogRowRefKey(cr)
    if (k) catalogByRef.set(k, cr)
  }

  const rows = (ruleSparkRows || []).filter((r) => r && typeof r === 'object')
  const sorted = [...rows].sort((a, b) => parseRuleSparkDateTimeMs(b) - parseRuleSparkDateTimeMs(a))
  const slice = sorted.slice(0, Math.max(0, maxAlerts))

  const mergeHelpChunks = (...chunks) => {
    const seen = new Set()
    const out = []
    for (const c of chunks) {
      const t = String(c || '').trim()
      if (!t || seen.has(t)) continue
      seen.add(t)
      out.push(t)
    }
    return out.join('\n\n')
  }

  const bestExplainCollLine = (sp) => {
    const rk = normalizeLinkToken(sparkRowRuleRef(sp))
    if (!rk) return ''
    const t0 = parseRuleSparkDateTimeMs(sp)
    let best = ''
    let bestDt = Infinity
    for (const er of sparkExplainRows || []) {
      if (!er || typeof er !== 'object') continue
      const erk = normalizeLinkToken(sparkRowRuleRef(er))
      if (erk !== rk) continue
      const txt = sparkExplainCollRowText(er)
      if (!txt || !String(txt).trim()) continue
      const dt = Math.abs(parseRuleSparkDateTimeMs(er) - t0)
      if (dt < bestDt) {
        bestDt = dt
        best = String(txt).trim()
      }
    }
    return best
  }

  const pointRefsFromSparkRow = (sp) => {
    const keys = ['cur', 'point', 'pointRef', 'targetPoint', 'spark_point']
    for (const k of keys) {
      const v = sp[k] ?? sp.ipa_data?.properties?.[k]?.val ?? sp.ipa_data?.properties?.[k]
      if (v == null) continue
      if (typeof v === 'object' && v._kind === 'ref') {
        const val = v.val ?? v.value ?? haystackRefKey(v)
        if (!val) continue
        const dis = String(v.dis ?? v.display ?? '').trim()
        return [{ val: String(val).trim(), dis, _kind: 'ref' }]
      }
      const hk = haystackRefKey(v)
      if (hk) return [{ val: hk, dis: String(v?.dis ?? v?.display ?? '').trim(), _kind: 'ref' }]
    }
    return []
  }

  const toRef = (rawKey, dis) => {
    const k = rawKey ? String(rawKey).trim() : ''
    if (!k) return null
    const d = dis != null ? String(dis).trim() : ''
    return { val: k, dis: d, _kind: 'ref' }
  }

  const out = []
  for (const sp of slice) {
    const rr = sparkRowRuleRef(sp)
    const refNorm = rr ? normalizeLinkToken(rr) : ''
    const cat = refNorm ? catalogByRef.get(refNorm) : null
    const ruleTitle = (cat ? ruleCatalogRowDis(cat) : '') || sparkRowRuleDis(sp) || 'SkySpark rule'
    const assetRef = sparkRowAssetRef(sp)
    const assetDis = sparkRowAssetDis(sp)
    const metaDis = assetDis ? `${assetDis} • ${ruleTitle}` : ruleTitle

    const catalogHelp = cat ? ruleCatalogRowHelp(cat) : ''
    const explainCollLine = bestExplainCollLine(sp)
    const gridExplain = mergeHelpChunks(sparkRowTriggerExplainText(sp), sparkRowExplainText(sp))
    const help = mergeHelpChunks(catalogHelp, explainCollLine, gridExplain)

    const ms = parseRuleSparkDateTimeMs(sp)
    const iso = ms > 0 ? new Date(ms).toISOString() : ''
    const durHr = sparkRowDurationHrDisplay(sp)
    const sparkShape = {
      ...(durHr != null && Number.isFinite(durHr)
        ? { dur: { val: durHr, unit: 'h', _kind: 'number' } }
        : {}),
      ...(iso ? { ts: { val: iso, tz: 'UTC', _kind: 'dateTime' } } : {}),
    }

    const ruleRefObj = toRef(rr, ruleTitle)
    const targetRefObj = assetRef ? toRef(assetRef, assetDis) : null
    const points = pointRefsFromSparkRow(sp)

    const id =
      sp._id != null
        ? String(sp._id)
        : `${assetRef || 'asset'}|${rr || 'rule'}|${ms || 0}`

    const alert = {
      _id: id,
      id,
      name: sp.name != null ? String(sp.name) : `spark|${ms || 'na'}`,
      sparks: [sparkShape],
      tuning: {},
      points,
      help: help || undefined,
      meta: {
        dis: metaDis,
        targetRef: targetRefObj || { _kind: 'marker' },
        spark: { _kind: 'marker' },
        ...(ruleRefObj ? { ruleRef: ruleRefObj } : {}),
      },
      ...(ruleRefObj ? { ruleRef: ruleRefObj } : {}),
      sparkRowSourceId: sp._sourceId != null ? String(sp._sourceId) : undefined,
    }
    out.push(alert)
  }

  return out
}

/**
 * Collects rule description blobs (title + help) for parsing thresholds — same merge keys as
 * {@link formatSensorLinkedRulesSummary}, plus `dis`/`help` from catalog rows matched by `ruleOn` tags.
 *
 * @returns {string[]}
 */
export function collectLinkedRuleTextChunksForChart(
  pointRow,
  sparkRows,
  catalogRows,
  { maxRules = 24, maxHelpLen = 600, equipmentRow } = {}
) {
  if (!pointRow || typeof pointRow !== 'object') return []

  const catalogByRef = new Map()
  for (const cr of catalogRows || []) {
    const k = ruleCatalogRowRefKey(cr)
    if (k) catalogByRef.set(k, cr)
  }

  const merged = new Map()

  const pushRule = (refRaw, titleRaw, preferCatalogTitle = false) => {
    const refNorm = refRaw ? normalizeLinkToken(refRaw) : ''
    const cat = refNorm ? catalogByRef.get(refNorm) : null
    let title = (titleRaw || '').trim()
    if (preferCatalogTitle && cat) {
      const cd = ruleCatalogRowDis(cat)
      if (cd) title = cd
    }
    if (!title && cat) title = ruleCatalogRowDis(cat)
    const help = cat ? ruleCatalogRowHelp(cat) : ''
    let helpTrim = help
    if (helpTrim.length > maxHelpLen) helpTrim = `${helpTrim.slice(0, maxHelpLen).trim()}…`
    const key = refNorm || title.toLowerCase()
    if (!key) return
    if (!title && !helpTrim) return
    if (!merged.has(key)) merged.set(key, { title: title || 'SkySpark rule', help: helpTrim })
  }

  for (const sp of ruleSparkRowsForTelemetryPoint(pointRow, sparkRows, equipmentRow)) {
    pushRule(sparkRowRuleRef(sp), sparkRowRuleDis(sp), false)
  }

  const pointRuleRefs = [
    haystackRefKey(pointRow.ruleRef),
    haystackRefKey(pointRow.associatedRule),
    pointRow.rule_ref != null ? String(pointRow.rule_ref) : '',
  ].filter(Boolean)
  for (const pr of pointRuleRefs) pushRule(pr, '', true)

  const seenTagBlob = new Set()
  const { matches } = matchRulesCatalogRowsByRuleOnTags(pointRow, catalogRows, equipmentRow)
  for (const m of matches || []) {
    const row = (catalogRows || []).find(
      (r) => ruleCatalogRowRefKey(r) === m.ruleRef || ruleCatalogRowDis(r) === m.dis
    )
    if (!row) continue
    const dis = ruleCatalogRowDis(row)
    const help = ruleCatalogRowHelp(row)
    const blob = [dis, help].filter(Boolean).join(' ')
    if (!blob || seenTagBlob.has(blob)) continue
    seenTagBlob.add(blob)
    merged.set(`tag:${m.ruleRef || m.dis}`, { title: dis || m.dis, help })
  }

  const entries = [...merged.values()].filter((e) => e.title || e.help)
  const slice = entries.slice(0, maxRules)
  return slice.map((e) => (e.help ? `${e.title} — ${e.help}` : e.title)).filter(Boolean)
}

/**
 * Like {@link collectLinkedRuleTextChunksForChart} but for **chart zone bands only**: does **not** add every
 * catalog row matched by generic `ruleOn` tags (that floods unrelated rules and makes every sensor share one band).
 * Optionally adds tag-matched rows only when text looks like HVAC supply/air temp (supply, SAT, AHU, °C, etc.).
 *
 * @returns {string[]}
 */
export function collectLinkedRuleTextChunksForZoneBand(
  pointRow,
  sparkRows,
  catalogRows,
  { maxRules = 24, maxHelpLen = 600, equipmentRow } = {}
) {
  if (!pointRow || typeof pointRow !== 'object') return []

  const catalogByRef = new Map()
  for (const cr of catalogRows || []) {
    const k = ruleCatalogRowRefKey(cr)
    if (k) catalogByRef.set(k, cr)
  }

  const merged = new Map()

  const pushRule = (refRaw, titleRaw, preferCatalogTitle = false) => {
    const refNorm = refRaw ? normalizeLinkToken(refRaw) : ''
    const cat = refNorm ? catalogByRef.get(refNorm) : null
    let title = (titleRaw || '').trim()
    if (preferCatalogTitle && cat) {
      const cd = ruleCatalogRowDis(cat)
      if (cd) title = cd
    }
    if (!title && cat) title = ruleCatalogRowDis(cat)
    const help = cat ? ruleCatalogRowHelp(cat) : ''
    let helpTrim = help
    if (helpTrim.length > maxHelpLen) helpTrim = `${helpTrim.slice(0, maxHelpLen).trim()}…`
    const key = refNorm || title.toLowerCase()
    if (!key) return
    if (!title && !helpTrim) return
    if (!merged.has(key)) merged.set(key, { title: title || 'SkySpark rule', help: helpTrim })
  }

  for (const sp of ruleSparkRowsForTelemetryPoint(pointRow, sparkRows, equipmentRow)) {
    pushRule(sparkRowRuleRef(sp), sparkRowRuleDis(sp), false)
  }

  const pointRuleRefs = [
    haystackRefKey(pointRow.ruleRef),
    haystackRefKey(pointRow.associatedRule),
    pointRow.rule_ref != null ? String(pointRow.rule_ref) : '',
  ].filter(Boolean)
  for (const pr of pointRuleRefs) pushRule(pr, '', true)

  const looksLikeHvacAirTempRule = (blob) => {
    const t = String(blob || '').toLowerCase()
    if (!t.trim()) return false
    const hasTempCue = /°|deg|celsius|\bc\b|temp|sat\b|supply|return|deck|air|discharge|dat\b|chw|hw\b|water/.test(t)
    const hasScope =
      /ahu|fcu|vav|hvac|supply|return|sat\b|discharge|discharge-air|dat\b|deck|unit|setpoint|after\s+\d+\s*min|maintain|chiller|boiler|heat|cool|evaporat|condenser|chw|hw\b|pump/.test(
        t
      )
    return hasTempCue && hasScope
  }

  const seenTagBlob = new Set()
  const { matches } = matchRulesCatalogRowsByRuleOnTags(pointRow, catalogRows, equipmentRow)
  for (const m of matches || []) {
    const row = (catalogRows || []).find(
      (r) => ruleCatalogRowRefKey(r) === m.ruleRef || ruleCatalogRowDis(r) === m.dis
    )
    if (!row) continue
    const dis = ruleCatalogRowDis(row)
    const help = ruleCatalogRowHelp(row)
    const blob = [dis, help].filter(Boolean).join(' ')
    if (!blob || seenTagBlob.has(blob)) continue
    if (!looksLikeHvacAirTempRule(blob)) continue
    seenTagBlob.add(blob)
    merged.set(`tag:${m.ruleRef || m.dis}`, { title: dis || m.dis, help })
  }

  const entries = [...merged.values()].filter((e) => e.title || e.help)
  const slice = entries.slice(0, maxRules)
  return slice.map((e) => (e.help ? `${e.title} — ${e.help}` : e.title)).filter(Boolean)
}

/**
 * Infers air/water stream keywords from point dis/navName/name (Haystack-style wording).
 * @returns {{ kinds: Set<string>, blob: string }}
 */
function sensorThermologyProfile(pointRow) {
  const kinds = new Set()
  if (!pointRow || typeof pointRow !== 'object') return { kinds, blob: '' }
  const parts = []
  if (pointRow.navName != null) parts.push(String(pointRow.navName))
  parts.push(pointLabel(pointRow))
  if (pointRow.name != null) parts.push(String(pointRow.name))
  const blob = parts.join(' ').toLowerCase()
  if (/discharge|disch\.?\s*air|discharge-air|\bdat\b|leaving\s+air|off-?coil/.test(blob)) kinds.add('discharge')
  if (/supply|entering\s+air|\bsat\b|\bsa\b|on-?coil|deck/.test(blob)) kinds.add('supply')
  if (/return|\brat\b|\bra\b|mixed\s+air/.test(blob)) kinds.add('return')
  if (/outside|\boa\b|osa|ambient|weather/.test(blob)) kinds.add('outside')
  if (/chw|chilled|chiller(?!\s+plant)|evaporator|evap\b/.test(blob)) kinds.add('chw')
  if (/hw\b|hot\s+water|heating\s+water|hws|lwt|ewt/.test(blob)) kinds.add('hw')
  if (/condenser|\bcdt\b|ct\s*water|cw\b|tower/.test(blob)) kinds.add('condenser')
  if (/water|wtr\b/.test(blob) && /temp|tmp/.test(blob)) kinds.add('water')
  if (/steam/.test(blob)) kinds.add('steam')
  if (!kinds.size && /(air|temp|tmp)/.test(blob)) kinds.add('air_generic')
  return { kinds, blob }
}

function terminologyOverlapScoreChunk(chunk, profile) {
  if (!chunk || !profile?.kinds?.size) return 0
  const t = chunk.toLowerCase()
  let s = 0
  for (const k of profile.kinds) {
    if (k === 'discharge' && /discharge|discharge-air|\bdat\b|leaving\s+air/.test(t)) s += 22
    if (k === 'supply' && /supply|\bsat\b|supply\s+air|entering/.test(t)) s += 22
    if (k === 'return' && /return|\brat\b|return\s+air/.test(t)) s += 18
    if (k === 'outside' && /outside|\boa\b|ambient/.test(t)) s += 16
    if (k === 'chw' && /chw|chilled|evaporator/.test(t)) s += 22
    if (k === 'hw' && /hot\s+water|\bhw\b|heating\s+water/.test(t)) s += 22
    if (k === 'condenser' && /condenser|tower|\bcdt\b/.test(t)) s += 18
    if (k === 'water' && /water/.test(t)) s += 12
    if (k === 'steam' && /steam/.test(t)) s += 14
    if (k === 'air_generic' && /air|temp/.test(t)) s += 4
  }
  return s
}

/** Prefer rule text that names the same stream as the point; downweight obvious cross-stream mentions. */
function terminologyStreamPenalty(chunk, profile) {
  if (!chunk || !profile?.kinds?.size) return 0
  const t = chunk.toLowerCase()
  let p = 0
  if (profile.kinds.has('discharge') && /\bsupply\s+temp|\bsat\b(?!\s*fan)/.test(t) && !/discharge|\bdat\b/.test(t)) p -= 14
  if (profile.kinds.has('supply') && /discharge|\bdat\b|discharge-air/.test(t) && !/supply|\bsat\b/.test(t)) p -= 14
  if (profile.kinds.has('chw') && /\bahu\b|supply\s+air/.test(t) && !/chw|chilled/.test(t)) p -= 10
  return p
}

function scoreChunkForPointLabel(chunk, pointRow) {
  if (!chunk) return 0
  const profile = pointRow && typeof pointRow === 'object' ? sensorThermologyProfile(pointRow) : { kinds: new Set() }
  const t = chunk.toLowerCase()
  let s = terminologyOverlapScoreChunk(chunk, profile) + terminologyStreamPenalty(chunk, profile)
  if (/supply|sat\b|return|discharge|\bdat\b/.test(t) && /temp|°|celsius|deg/.test(t)) s += 6
  if (/ahu|fcu|vav|chiller|boiler/.test(t)) s += 3
  if (/between\s+\d/.test(t) && /°|celsius|deg|c\b/.test(t)) s += 4
  if (pointRow && typeof pointRow === 'object') {
    const label = pointLabel(pointRow).toLowerCase()
    if (label.includes('supply') && /supply/.test(t)) s += 5
    if (label.includes('sat') && /sat\b/.test(t)) s += 5
    if (label.includes('return') && /return/.test(t)) s += 4
    if (label.includes('discharge') && /discharge|\bdat\b/.test(t)) s += 6
  }
  return s
}

/**
 * Extract (lo,hi) pairs with source indices for local terminology scoring (discharge vs supply vs water).
 * Uses temperature-specific patterns only (no bare N–M).
 */
function extractTemperatureRangesWithMeta(s) {
  if (!s || typeof s !== 'string') return []
  const out = []
  const pushPair = (a, b, start, end) => {
    const x = Number(a)
    const y = Number(b)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const lo = Math.min(x, y)
    const hi = Math.max(x, y)
    if (lo >= hi) return
    if (lo < -80 || hi > 200) return
    out.push({ lo, hi, start, end })
  }

  let m
  // "too high(~21°C) or too low(~12°C)" / discharge-air help style
  const reHighLowTilde =
    /too\s+high\s*\(\s*~\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)\s*(?:or|,)?\s*too\s+low\s*\(\s*~\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)/gi
  while ((m = reHighLowTilde.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  const reLowHighTilde =
    /too\s+low\s*\(\s*~\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)\s*(?:or|,)?\s*too\s+high\s*\(\s*~\s*(\d+(?:\.\d+)?)\s*°?\s*C\s*\)/gi
  while ((m = reLowHighTilde.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  const reBetweenAnd =
    /\b(?:between|from)\s+(\d+(?:\.\d+)?)\s*(?:°|deg(?:rees?)?)?\s*(?:celsius|C)?\s+(?:and|to)\s+(\d+(?:\.\d+)?)/gi
  while ((m = reBetweenAnd.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  const reBetweenDegDash =
    /\bbetween\s+(\d+(?:\.\d+)?)\s*°?\s*(?:C|celsius|deg(?:rees?)?)?\s*[-–—]\s*(\d+(?:\.\d+)?)\s*°?\s*(?:C|celsius|deg(?:rees?)?)?/gi
  while ((m = reBetweenDegDash.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  const reDegDashDeg =
    /(\d+(?:\.\d+)?)\s*°?\s*(?:C|celsius)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*°?\s*(?:C|celsius)/gi
  while ((m = reDegDashDeg.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  const reNumDashNumC = /(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)\s*°?\s*(?:C|celsius)\b/gi
  while ((m = reNumDashNumC.exec(s)) !== null) pushPair(m[1], m[2], m.index, m.index + m[0].length)

  return out
}

function rangeWindowTerminologyScore(fullText, rangeMeta, profile) {
  if (!profile?.kinds?.size) return 0
  const { start, end } = rangeMeta
  const lo = Math.max(0, start - 120)
  const hi = Math.min(fullText.length, end + 120)
  const win = fullText.slice(lo, hi).toLowerCase()
  let sc = terminologyOverlapScoreChunk(win, profile)
  if (profile.kinds.has('discharge') && /discharge|discharge-air|\bdat\b|leaving\s+air/.test(win)) sc += 28
  if (profile.kinds.has('supply') && /supply|\bsat\b|supply\s+air|ahu\s+on/.test(win)) sc += 28
  if (profile.kinds.has('return') && /return|\brat\b/.test(win)) sc += 22
  if (profile.kinds.has('chw') && /chw|chilled|evaporator/.test(win)) sc += 26
  if (profile.kinds.has('hw') && /hot\s+water|\bhw\b/.test(win)) sc += 26
  if (profile.kinds.has('discharge') && /\bsupply\s+temp\b|\b17\s*°?\s*c\s*[-–]\s*19/.test(win) && !/discharge|\bdat\b/.test(win))
    sc -= 22
  if (profile.kinds.has('supply') && /discharge-air|\bdat\b/.test(win) && !/supply|\bsat\b|ahu/.test(win)) sc -= 18
  return sc
}

function extractDurationsMinFromString(s) {
  const durationsMin = []
  const reMin = /(\d+(?:\.\d+)?)\s*min(?:ute)?s?\b/gi
  let m
  while ((m = reMin.exec(s)) !== null) {
    const n = Number(m[1])
    if (Number.isFinite(n) && n > 0 && n < 1e6) durationsMin.push(Math.round(n))
  }
  return [...new Set(durationsMin)].sort((a, b) => a - b)
}

/**
 * Parses free-text SkySpark rule strings for a Celsius band (low/high) and optional duration minutes.
 * Used when structured limits are unavailable — best-effort only.
 *
 * Picks **one** band per sensor: prefers the highest-scoring rule chunk (supply/SAT/AHU + temp), then the
 * **narrowest** explicit range in that chunk (not global min/max across unrelated rules).
 *
 * @param {string[]} textChunks
 * @param {object} [pointRow] optional — improves chunk scoring vs point dis/navName
 * @returns {{ low: number, high: number, durationsMin: number[] } | null}
 */
function pickBestRangeMetaFromChunks(chunks, pointRow) {
  const profile = pointRow && typeof pointRow === 'object' ? sensorThermologyProfile(pointRow) : { kinds: new Set() }
  const candidates = []
  for (const ch of chunks) {
    for (const r of extractTemperatureRangesWithMeta(ch)) {
      const span = r.hi - r.lo
      if (span <= 0 || span > 100) continue
      const local = rangeWindowTerminologyScore(ch, r, profile)
      candidates.push({ lo: r.lo, hi: r.hi, span, local })
    }
  }
  if (!candidates.length) return null
  const maxLocal = Math.max(...candidates.map((c) => c.local))
  if (maxLocal > 0) {
    const tier = candidates.filter((c) => c.local === maxLocal)
    tier.sort((a, b) => a.span - b.span)
    return tier[0]
  }
  candidates.sort((a, b) => a.span - b.span)
  return candidates[0]
}

export function parseTemperatureBandFromRuleTextChunks(textChunks, pointRow = null) {
  const chunks = (textChunks || []).filter(Boolean)
  if (!chunks.length) return null

  const scored = chunks.map((chunk) => ({
    chunk,
    score: scoreChunkForPointLabel(chunk, pointRow),
  }))
  scored.sort((a, b) => b.score - a.score)
  const bestScore = scored[0]?.score ?? 0
  const topChunks = scored.filter((x) => x.score === bestScore && bestScore > 0)
  const useChunks =
    topChunks.length && bestScore > 0
      ? topChunks.map((x) => x.chunk)
      : scored.map((x) => x.chunk)

  let picked = pickBestRangeMetaFromChunks(useChunks, pointRow)

  if (!picked) {
    picked = pickBestRangeMetaFromChunks(chunks, pointRow)
  }

  if (!picked) return null

  const durationsMin = extractDurationsMinFromString(chunks.join('\n'))

  return {
    low: picked.lo,
    high: picked.hi,
    durationsMin,
  }
}

/**
 * Prefer `ruleSparkExplain` tuning (`loLimit` / `hiLimit`, delay) from `bms_spark_explain_coll` rows
 * matched to this sensor (newest first).
 * @returns {{ low: number, high: number, durationsMin: number[] } | null}
 */
function zoneBandFromSparkExplainColl(pointRow, explainCollRows, equipmentRow) {
  const matched = ruleSparkRowsForTelemetryPoint(pointRow, explainCollRows || [], equipmentRow)
  const sorted = [...matched].sort((a, b) => parseRuleSparkDateTimeMs(b) - parseRuleSparkDateTimeMs(a))
  for (const row of sorted) {
    const raw = ruleSparkExplainRawFromRow(row)
    const parsed = parseRuleSparkExplainPayload(raw != null ? raw : '')
    const { lo, hi, delayMin } = parsed.tuning
    if (lo != null && hi != null && lo < hi && hi - lo <= 120 && lo >= -80 && hi <= 200) {
      const durationsMin = []
      if (delayMin != null && delayMin > 0 && delayMin < 1e6) durationsMin.push(Math.round(delayMin))
      return { low: lo, high: hi, durationsMin }
    }
  }
  return null
}

function numFromTuningValue(v) {
  const n = haystackScalarNumber(v)
  return n != null && Number.isFinite(n) ? n : null
}

/**
 * Parse low/high band from rule titles and help (e.g. "supply temp between 17 °C - 19.5°C").
 */
function parseBandFromFreeformAlertText(text) {
  if (text == null) return null
  const raw = String(text)
  if (!raw.trim()) return null
  const s = raw.replace(/\u2022/g, ' ').replace(/\s+/g, ' ')

  const pairFromNums = (a, b) => {
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    if (Number.isFinite(lo) && Number.isFinite(hi) && lo < hi) {
      return { low: lo, high: hi, durationsMin: [] }
    }
    return null
  }

  let m = s.match(
    /\bbetween\s+(\d+(?:[.,]\d+)?)\s*(?:°?\s*[cf]\b|degrees?\s*c\b)?\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*(?:°?\s*[cf]\b)?/i
  )
  if (m) {
    const p = pairFromNums(
      parseFloat(String(m[1]).replace(',', '.')),
      parseFloat(String(m[2]).replace(',', '.'))
    )
    if (p) return p
  }

  m = s.match(
    /(\d+(?:[.,]\d+)?)\s*°?\s*c\b\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*°?\s*c\b/i
  )
  if (m) {
    const p = pairFromNums(
      parseFloat(String(m[1]).replace(',', '.')),
      parseFloat(String(m[2]).replace(',', '.'))
    )
    if (p) return p
  }

  m = s.match(
    /(\d+(?:[.,]\d+)?)\s*(?:-|–|to|…|\.\.)\s*(\d+(?:[.,]\d+)?)\s*(ppm|ppb|°?\s*c|°c|°?f|pa|%|rh|mb|psi)?/i
  )
  if (m) {
    const p = pairFromNums(
      parseFloat(String(m[1]).replace(',', '.')),
      parseFloat(String(m[2]).replace(',', '.'))
    )
    if (p) return p
  }

  const over = s.match(
    /(?:>|\bover\b|\babove\b|\bgreater\s+than\b)\s*(\d+(?:[.,]\d+)?)\s*(ppm|ppb|°?\s*c|°c|°?f|pa|%|rh)?/i
  )
  if (over) {
    const hi = parseFloat(String(over[1]).replace(',', '.'))
    if (Number.isFinite(hi) && hi > 0) {
      return { low: 0, high: hi, durationsMin: [] }
    }
  }
  const under = s.match(
    /(?:<|\bunder\b|\bbelow\b|\bless\s+than\b)\s*(\d+(?:[.,]\d+)?)\s*(ppm|ppb|°?\s*c|°c|°?f|pa|%|rh)?/i
  )
  if (under) {
    const cap = parseFloat(String(under[1]).replace(',', '.'))
    if (Number.isFinite(cap) && cap > 0) {
      return { low: 0, high: cap, durationsMin: [] }
    }
  }
  return null
}

/**
 * Rule title / meta.dis / help — prefers {@link meta.ruleRef.dis} (SkySpark rule prose with ranges).
 */
function tryZoneBandFromAlertMetaRuleHelpDis(alert) {
  if (!alert || typeof alert !== 'object') return null
  const chunks = []
  const rr = alert.meta?.ruleRef ?? alert.ruleRef
  if (rr && typeof rr === 'object') {
    const d = rr.dis ?? rr.display
    if (d != null && String(d).trim()) chunks.push(String(d))
  }
  if (alert.meta?.dis != null && String(alert.meta.dis).trim()) {
    chunks.push(String(alert.meta.dis))
  }
  if (typeof alert.dis === 'string' && alert.dis.trim()) {
    chunks.push(alert.dis)
  }
  if (alert.help != null && String(alert.help).trim()) {
    chunks.push(String(alert.help))
  }
  const seen = new Set()
  for (const c of chunks) {
    const sig = c.slice(0, 200)
    if (seen.has(sig)) continue
    seen.add(sig)
    const band = parseBandFromFreeformAlertText(c)
    if (band) return band
  }
  return null
}

/**
 * Prefer tuning numbers, then meta/rule display strings (same order as All Alerts payload).
 */
function zoneBandFromSelectedAlert(alert) {
  if (!alert || typeof alert !== 'object') return null
  const tune = tryZoneBandFromAlertTuning(alert)
  if (
    tune &&
    typeof tune.low === 'number' &&
    typeof tune.high === 'number' &&
    Number.isFinite(tune.low) &&
    Number.isFinite(tune.high) &&
    tune.low < tune.high
  ) {
    return tune
  }
  const fromMeta = tryZoneBandFromAlertMetaRuleHelpDis(alert)
  if (
    fromMeta &&
    typeof fromMeta.low === 'number' &&
    typeof fromMeta.high === 'number' &&
    fromMeta.low < fromMeta.high
  ) {
    return fromMeta
  }
  if (tune) return tune
  return null
}

/**
 * SkySpark / alert `tuning` object: lolimit, hilimit, loLimit, hiLimit, lo, hi, etc.
 * Hi-only yields `{ low: 0, high }`; lo-only yields `{ low, high: low + span }` (5% or 0.5 minimum) for chart zones.
 * @returns {{ low: number, high: number, durationsMin: number[] } | null}
 */
function tryZoneBandFromAlertTuning(alert) {
  const t = alert?.tuning
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null
  let lo = null
  let hi = null
  for (const [k, v] of Object.entries(t)) {
    const n = numFromTuningValue(v)
    if (n == null || !Number.isFinite(n)) continue
    const kl = k.toLowerCase().replace(/[_\s-]/g, '')
    if (
      lo == null &&
      (/^lolimit$|^lowlimit$|^lolo$|^minlimit$/.test(kl) || kl === 'lo' || kl === 'low' || kl === 'min')
    ) {
      lo = n
    }
    if (
      hi == null &&
      (/^hilimit$|^highlimit$|^hihi$|^maxlimit$/.test(kl) || kl === 'hi' || kl === 'high' || kl === 'max')
    ) {
      hi = n
    }
  }
  if (lo != null && hi != null && lo < hi) return { low: lo, high: hi, durationsMin: [] }
  if (lo == null && hi != null && Number.isFinite(hi)) return { low: 0, high: hi, durationsMin: [] }
  if (hi == null && lo != null && Number.isFinite(lo)) {
    const span = Math.max(Math.abs(lo) * 0.05, 0.5)
    const high = lo + span
    if (high > lo) return { low: lo, high, durationsMin: [] }
  }
  return null
}

/**
 * Heuristic limits from `help` and `meta.dis` (legacy single-pass). Prefer {@link zoneBandFromSelectedAlert}.
 */
function tryZoneBandFromAlertHelpOrDis(alert) {
  const h = parseBandFromFreeformAlertText(alert?.help)
  if (h) return h
  if (typeof alert?.dis === 'string') {
    const d = parseBandFromFreeformAlertText(alert.dis)
    if (d) return d
  } else if (alert?.dis && typeof alert.dis === 'object') {
    const s = String(alert.dis.display ?? alert.dis.val ?? alert.dis.value ?? '')
    const d = parseBandFromFreeformAlertText(s)
    if (d) return d
  }
  const m =
    alert?.meta != null && typeof alert.meta === 'object' && alert.meta.dis != null
      ? String(alert.meta.dis)
      : ''
  return parseBandFromFreeformAlertText(m) || null
}

/**
 * Zone low/high for the sensor line chart: selected alert (`tuning`, `meta.ruleRef.dis`, `meta.dis`, `help`),
 * optionally the same from another alert with matching `ruleRef` + equipment when the open alert has no band,
 * then (when `tuning` is empty) from another alert on the same equipment / `equipRef` as the chart point,
 * then Haystack limit tags on the telemetry point row, then a setpoint ±5% heuristic.
 * Does not derive bands from plotted readings (no Y-value percentiles).
 * @param {object[]|null|undefined} platformAlerts — e.g. `getAlerts()` list for peer fallback
 * @returns {{ low: number, high: number, durationsMin?: number[] } | null}
 */
export function computeTemperatureZoneBandForTelemetryPoint(
  pointRow,
  selectedAlert = null,
  platformAlerts = null
) {
  if (!pointRow || typeof pointRow !== 'object') return null

  if (selectedAlert && typeof selectedAlert === 'object') {
    const fromAlert = zoneBandFromSelectedAlertOrPeers(selectedAlert, platformAlerts, pointRow)
    if (fromAlert) return fromAlert
  }

  const fromPointTags = zoneBandFromSkysparkOrPointRow(null, pointRow)
  if (fromPointTags) return fromPointTags

  const fromSp = zoneBandFromSetpointMarginOnRow(pointRow, null)
  if (fromSp) return fromSp

  return null
}

function seriesLatestAndValuesForStatus(readingsRows, lineChartData, endMs, windowMs) {
  const start = endMs - windowMs
  const fromReadings = (readingsRows || [])
    .map((r) => ({ t: readingTsMillis(r), y: readingNumericValForChart(r) }))
    .filter((x) => x.t >= start && x.t <= endMs && x.y !== null && Number.isFinite(x.y))
    .sort((a, b) => a.t - b.t)
  if (fromReadings.length) {
    return {
      latest: fromReadings[fromReadings.length - 1].y,
      values: fromReadings.map((x) => x.y),
    }
  }
  const ds = lineChartData?.datasets?.[0]?.data
  if (Array.isArray(ds) && ds.length) {
    const nums = ds.filter((y) => typeof y === 'number' && Number.isFinite(y))
    if (nums.length) return { latest: nums[nums.length - 1], values: nums }
  }
  return { latest: null, values: [] }
}

function formatNumericForStatus(n) {
  if (!Number.isFinite(n)) return ''
  if (Math.abs(n) >= 1000) return n.toFixed(1)
  const s = n.toFixed(4)
  return String(Number(s))
}

/**
 * One-line summary: latest reading vs limit fields on the telemetry `pointRow` (and optional `limitsRow` merge).
 * Does not derive limits from recent readings.
 * Returns `''` when there is a numeric latest reading but no hi/lo/setpoint on the point (callers skip the banner).
 */
export function formatSensorReadingStatusSummary(
  pointRow,
  {
    readingsRows = [],
    lineChartData = null,
    nowMs,
    limitsRow = null,
  } = {}
) {
  const end = nowMs != null && Number.isFinite(nowMs) ? nowMs : Date.now()
  const { latest } = seriesLatestAndValuesForStatus(
    readingsRows,
    lineChartData,
    end,
    BMS_TELEMETRY_CHART_WINDOW_MS
  )
  if (latest == null || !Number.isFinite(latest)) return ''

  const unit = pointRow?.unit != null ? String(pointRow.unit).trim() : ''
  const uSfx = unit ? ` ${unit}` : ''
  const vStr = formatNumericForStatus(latest)

  const skysparkRow = limitsRow && typeof limitsRow === 'object' ? limitsRow : null

  const statusSrc = skysparkRow ? 'limits row' : 'point record'
  const earlyAlarmParts = []
  const seenAlarm = new Set()
  const pushAlarm = (p) => {
    const t = String(p || '').trim()
    if (!t) return
    const k = t.toLowerCase()
    if (seenAlarm.has(k)) return
    seenAlarm.add(k)
    earlyAlarmParts.push(t)
  }
  for (const lab of rowBooleanAlarmLabels(skysparkRow)) pushAlarm(lab)
  for (const lab of rowBooleanAlarmLabels(pointRow)) pushAlarm(lab)
  const cs =
    rowFieldStatusText(skysparkRow, 'curStatus') || rowFieldStatusText(pointRow, 'curStatus')
  if (cs && curStatusIndicatesConcern(cs)) pushAlarm(cs)
  const ce =
    rowFieldStatusText(skysparkRow, 'curErr') || rowFieldStatusText(pointRow, 'curErr')
  if (ce && curErrIndicatesConcern(ce)) pushAlarm(ce)
  if (earlyAlarmParts.length) {
    return `Latest reading: ${vStr}${uSfx} (from ${statusSrc}: ${earlyAlarmParts.join(' — ')}).`
  }

  const lowKeys = [
    'lowLimit',
    'effectiveLowLimit',
    'minVal',
    'minLimit',
    'loLimit',
    'alarmLow',
    'alarmLowLimit',
    'tripLow',
    'min',
  ]
  const highKeys = [
    'highLimit',
    'effectiveHighLimit',
    'maxVal',
    'maxLimit',
    'hiLimit',
    'alarmHigh',
    'alarmHighLimit',
    'tripHigh',
    'max',
  ]
  const spKeys = ['sp', 'setpoint', 'targetVal', 'target', 'effectiveSp', 'coolingSp', 'heatingSp']

  let low = limitNumberPreferSkysparkRow(skysparkRow, pointRow, lowKeys)
  let high = limitNumberPreferSkysparkRow(skysparkRow, pointRow, highKeys)
  let sp = limitNumberPreferSkysparkRow(skysparkRow, pointRow, spKeys)

  if (skysparkRow) {
    const sc = scavengedLimitTripleFromRow(skysparkRow)
    if (low == null && sc.low != null) low = sc.low
    if (high == null && sc.high != null) high = sc.high
    if (sp == null && sc.sp != null) sp = sc.sp
    const scd = scavengedLimitTripleFromRowDeep(skysparkRow)
    if (low == null && scd.low != null) low = scd.low
    if (high == null && scd.high != null) high = scd.high
    if (sp == null && scd.sp != null) sp = scd.sp
  }
  if (pointRow && typeof pointRow === 'object') {
    const scP = scavengedLimitTripleFromRowDeep(pointRow)
    if (low == null && scP.low != null) low = scP.low
    if (high == null && scP.high != null) high = scP.high
    if (sp == null && scP.sp != null) sp = scP.sp
  }

  if (low != null && high != null) {
    if (latest < low)
      return `Latest reading ${vStr}${uSfx} is low — below the low limit (${low}${uSfx}).`
    if (latest > high)
      return `Latest reading ${vStr}${uSfx} is high — above the high limit (${high}${uSfx}).`
    return `Latest reading ${vStr}${uSfx} is normal — within limits (${low}–${high}${uSfx}).`
  }
  if (high != null) {
    if (latest > high)
      return `Latest reading ${vStr}${uSfx} is high — above the high threshold (${high}${uSfx}).`
    return `Latest reading ${vStr}${uSfx} is normal — at or below the high threshold (${high}${uSfx}).`
  }
  if (low != null) {
    if (latest < low)
      return `Latest reading ${vStr}${uSfx} is low — below the low threshold (${low}${uSfx}).`
    return `Latest reading ${vStr}${uSfx} is normal — at or above the low threshold (${low}${uSfx}).`
  }
  if (sp != null && Number.isFinite(sp)) {
    const band = Math.max(Math.abs(sp) * 0.05, 1e-9)
    if (Math.abs(latest - sp) <= band)
      return `Latest reading ${vStr}${uSfx} is normal — on setpoint (${sp}${uSfx}, ±5%).`
    if (latest > sp) return `Latest reading ${vStr}${uSfx} is high — above setpoint (${sp}${uSfx}).`
    return `Latest reading ${vStr}${uSfx} is low — below setpoint (${sp}${uSfx}).`
  }

  if (skysparkRow && low == null && high == null && sp == null) {
    const sit = buildPointSituationSummary(skysparkRow, pointRow)
    if (sit) {
      return `Latest reading ${vStr}${uSfx}. ${sit}.`
    }
    return ''
  }

  return ''
}

function parseRuleSparkDateTimeMs(sp) {
  if (!sp || typeof sp !== 'object') return 0
  const raw =
    sp.spark_dateTime ??
    sp.sparkDateTime ??
    sp.ts ??
    sp.ipa_data?.properties?.spark_dateTime?.val ??
    sp.ipa_data?.properties?.spark_dateTime ??
    sp.ipa_data?.properties?.sparkDateTime?.val ??
    sp.ipa_data?.properties?.sparkDateTime
  if (raw == null) return 0
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 1e12) return raw
    if (raw >= 1e9 && raw < 1e12) return raw * 1000
    return 0
  }
  const s = typeof raw === 'object' ? String(raw.val ?? raw.value ?? raw.display ?? raw.dis ?? '') : String(raw)
  const t = Date.parse(s.trim())
  return Number.isFinite(t) ? t : 0
}

/** YYYY-MM-DD in local time — used to keep only sparks from the latest calendar day in the explain panel. */
function calendarDayKeyFromLocalMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function calendarDayKeyFromDateTimeDisplay(dt) {
  if (dt == null || typeof dt !== 'string') return ''
  const m = dt.trim().match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : ''
}

/**
 * "Why the rule fired" lists only events from the **latest** calendar day present (local date of newest spark).
 * Older days are omitted so the panel is not a multi-day history dump.
 */
function filterSparkExplainEnrichedToLatestCalendarDay(enriched) {
  if (!Array.isArray(enriched) || enriched.length <= 1) return enriched
  let maxMs = 0
  for (const e of enriched) {
    const t = e.sortKey
    if (typeof t === 'number' && Number.isFinite(t) && t > maxMs) maxMs = t
  }
  if (maxMs <= 0) return enriched
  const latestDay = calendarDayKeyFromLocalMs(maxMs)
  if (!latestDay) return enriched
  const filtered = enriched.filter((e) => {
    if (typeof e.sortKey === 'number' && e.sortKey > 0) {
      return calendarDayKeyFromLocalMs(e.sortKey) === latestDay
    }
    const fromDisplay = calendarDayKeyFromDateTimeDisplay(e.dateTime)
    return fromDisplay === latestDay
  })
  return filtered
}

/**
 * Grid decode often sets `spark_explain` to the column `dis` ("EXB AHU-R01 • &lt;rule title&gt;"), which repeats
 * {@link sparkRowRuleDis}. For the 48h rollup line, keep only text that adds information (e.g. site/equip before `•`).
 */
function sparkExplainRollupSuffix(ruleDis, explain) {
  if (!explain) return ''
  const ex = explain.trim()
  const rd = (ruleDis || '').trim()
  if (!rd) return ex.length > 160 ? `${ex.slice(0, 157)}…` : ex
  if (ex.toLowerCase() === rd.toLowerCase()) return ''
  const parts = ex.split(/\s*[•·]\s*/u).map((s) => s.trim()).filter(Boolean)
  if (parts.length >= 2) {
    const last = parts[parts.length - 1]
    if (last.toLowerCase() === rd.toLowerCase()) {
      const prefix = parts.slice(0, -1).join(' · ').trim()
      if (!prefix) return ''
      return prefix.length > 160 ? `${prefix.slice(0, 157)}…` : prefix
    }
  }
  const idx = ex.toLowerCase().lastIndexOf(rd.toLowerCase())
  if (idx >= 0 && idx + rd.length === ex.length) {
    const prefix = ex.slice(0, idx).replace(/\s*[•·]\s*$/u, '').trim()
    if (!prefix) return ''
    return prefix.length > 160 ? `${prefix.slice(0, 157)}…` : prefix
  }
  return ex.length > 160 ? `${ex.slice(0, 157)}…` : ex
}

/**
 * Sums `spark_duration_hr` for rule-spark rows that match this point/equipment (same rules as
 * {@link ruleSparkRowsForTelemetryPoint}), limited to the rolling window. Uses data from
 * `ruleSparkHis(ruleSparks(...))` sync. When the helper decodes explain text into `spark_explain`,
 * it is appended to each rollup line (distinct from on-demand `ruleSparkExplain(handle)` in SkySpark).
 *
 * Default rolling window matches {@link BMS_TELEMETRY_CHART_WINDOW_MS} (7 days), same as the sensor line chart.
 */
export function summarizeSparkHistoryForTelemetryEquipment(pointRow, sparkRows, equipmentRow, opts = {}) {
  const windowMs = opts.windowMs ?? BMS_TELEMETRY_CHART_WINDOW_MS
  const matched = ruleSparkRowsForTelemetryPoint(pointRow, sparkRows || [], equipmentRow)
  const cutoff = Date.now() - windowMs
  let totalHr = 0
  const lines = []
  for (const sp of matched) {
    let ts = parseRuleSparkDateTimeMs(sp)
    const dur = Number(
      sp.spark_duration_hr ??
        sp.ipa_data?.properties?.spark_duration_hr?.val ??
        sp.ipa_data?.properties?.spark_duration_hr
    )
    if (!Number.isFinite(dur) || dur <= 0) continue
    if (!Number.isFinite(ts) || ts <= 0) {
      ts = Date.now()
    }
    if (ts < cutoff) continue
    totalHr += dur
    const rdis = sparkRowRuleDis(sp)
    const ex = sparkExplainRollupSuffix(rdis, sparkRowTriggerExplainText(sp) || sparkRowExplainText(sp))
    if (rdis) {
      const base = `${rdis}: ${dur.toFixed(3)} hr`
      lines.push(ex ? `${base} — ${ex}` : base)
    }
  }
  if (totalHr <= 0) return { totalHr: 0, status: 0, lines: [] }
  const status = totalHr >= 1 ? 2 : 1
  return { totalHr, status, lines }
}

export function inferSensorTelemetryBannerSeverity(limitsSummaryLine, sparkStatus) {
  if (sparkStatus >= 2) return 'error'
  if (sparkStatus === 1) {
    const lower = (limitsSummaryLine || '').toLowerCase()
    if (lower.includes('is normal') || lower.includes('within limits')) return 'warning'
    if (lower.includes(' is low') || lower.includes(' is high') || lower.includes('from limits row'))
      return 'error'
    return 'warning'
  }
  const lower = (limitsSummaryLine || '').toLowerCase()
  if (!limitsSummaryLine) return 'info'
  if (lower.includes('is normal') || lower.includes('within limits')) return 'success'
  if (lower.includes(' is low') || lower.includes(' is high')) return 'error'
  if (lower.includes('from limits row:')) return 'error'
  return 'info'
}

/**
 * Combined banner: latest reading vs limits (`formatSensorReadingStatusSummary`) plus optional
 * SkySpark spark-duration rollup for the parent equipment (48h window).
 */
export function buildSensorTelemetryStatusBanner(pointRow, opts = {}) {
  const {
    readingsRows = [],
    lineChartData = null,
    nowMs,
    limitsRow = null,
    sparkRows = [],
    equipmentRow = null,
  } = opts
  const limitsLine = formatSensorReadingStatusSummary(pointRow, {
    readingsRows,
    lineChartData,
    nowMs,
    limitsRow,
  })
  const agg = summarizeSparkHistoryForTelemetryEquipment(pointRow, sparkRows, equipmentRow)
  const parts = []
  if (limitsLine) parts.push(limitsLine)
  if (agg.totalHr > 0) {
    const sev = agg.status === 2 ? 'Alert' : 'Warning'
    parts.push(
      `${sev} (SkySpark sparks, last 7 days): total ${agg.totalHr.toFixed(2)} hr on this equipment`
    )
  }
  const text = parts.filter(Boolean).join(' | ')
  const severity = inferSensorTelemetryBannerSeverity(limitsLine, agg.status)
  return { text, severity }
}

/** All index keys for one reading row so points can resolve by telemetry item id or Haystack point ref. */
function readingIndexAliasKeys(reading) {
  const md = reading?._tsMetadata
  if (!md || typeof md !== 'object') return []
  const keys = []
  const tel = md._telItemId != null ? String(md._telItemId).trim() : ''
  if (tel) keys.push(`tid:${tel}`)
  const src = md._sourceId != null ? String(md._sourceId).trim() : ''
  if (src) keys.push(`sid:${src}`)
  const pt = md.pointId != null ? String(md.pointId).trim() : ''
  if (pt && pt !== src) keys.push(`sid:${pt}`)
  return keys
}

function latestReadingsIndex(readingsRows) {
  const idx = new Map()
  for (const r of readingsRows || []) {
    const aliases = readingIndexAliasKeys(r)
    if (!aliases.length) continue
    for (const k of aliases) {
      const prev = idx.get(k)
      if (!prev || readingTsMillis(r) >= readingTsMillis(prev)) idx.set(k, r)
    }
  }
  return idx
}

/**
 * Latest reading per telemetry key, restricted to the same rolling window and numeric filter as the
 * client telemetry line chart (so Cytoscape edge labels match the chart endpoint).
 */
function latestReadingsIndexForTelemetryChart(
  readingsRows,
  endMs = Date.now(),
  windowMs = BMS_TELEMETRY_CHART_WINDOW_MS
) {
  const start = endMs - windowMs
  const filtered = (readingsRows || []).filter((r) => {
    const t = readingTsMillis(r)
    if (!Number.isFinite(t) || t < start || t > endMs) return false
    return readingNumericValForChart(r) !== null
  })
  return latestReadingsIndex(filtered)
}

function readingForPoint(point, readingIdx) {
  if (!point || !(readingIdx instanceof Map)) return null
  const byPointId = point?._id != null ? readingIdx.get(`tid:${String(point._id).trim()}`) : null
  if (byPointId) return byPointId
  const src = point?._sourceId != null ? String(point._sourceId).trim() : ''
  if (src) {
    const bySrc = readingIdx.get(`sid:${src}`)
    if (bySrc) return bySrc
  }
  const pr = pointRowId(point)
  if (pr) {
    const byHaystack = readingIdx.get(`sid:${pr}`)
    if (byHaystack) return byHaystack
  }
  return null
}

/**
 * True if a telemetry point row belongs to `bms_equip_coll` row `matchKeys`.
 * Handles `equipRefId` / `equipRef` as plain Haystack strings (common in API payloads), not only `{ value, val }` refs.
 */
/** Haystack / platform id strings from a telemetry row used to link it to equipment (see {@link equipmentCollRowPointMatchKeys}). */
export function telemetryPointEquipLinkCandidates(point) {
  if (!point || typeof point !== 'object') return []
  const candidates = []
  const push = (v) => {
    if (v == null) return
    const fromHay = (haystackRefKey(v) || '').trim()
    if (fromHay) {
      candidates.push(fromHay)
      return
    }
    const s = String(v).trim()
    if (s) candidates.push(s)
  }
  push(point?.equipRefId)
  push(point?.equipRef)
  push(point?._equipmentId)
  push(point?._sourceId)
  return candidates
}

export function telemetryPointMatchesEquipmentCollRow(point, matchKeys) {
  if (!matchKeys || matchKeys.size === 0) return false
  return telemetryPointEquipLinkCandidates(point).some((c) => matchKeys.has(c))
}

/** Label text for a readings row: hyphen/underscore tokens → space-separated words. */
export function readingsInfoPanelFieldLabelFromSensorName(raw) {
  return String(raw || '')
    .split(/[-–—_]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ')
}

/**
 * Short card title from a sensor `name` token (e.g. `Water-Equip-Power` → `Water Equip`).
 */
export function readingsInfoPanelCardTitleFromSensorName(raw) {
  const s = String(raw || '').trim()
  if (!s) return 'Reading'
  const parts = s.split(/[-–—]/).map((p) => p.trim()).filter(Boolean)
  if (parts.length >= 2) return parts.slice(0, -1).join(' ')
  return readingsInfoPanelFieldLabelFromSensorName(s)
}

function readingScalarVal(reading) {
  if (!reading || typeof reading !== 'object') return null
  if (reading.val !== undefined && reading.val !== null) return reading.val
  if (reading.value !== undefined && reading.value !== null) return reading.value
  return null
}

function readingHasValOrUnit(reading) {
  if (!reading || typeof reading !== 'object') return false
  const v = readingScalarVal(reading)
  const hasVal = v !== null && v !== '' && !(typeof v === 'string' && !v.trim())
  const hasUnit = reading.unit != null && String(reading.unit).trim() !== ''
  return hasVal || hasUnit
}

function formatReadingValOrUnit(reading) {
  if (!reading) return ''
  const v = readingScalarVal(reading)
  const hasVal = v !== null && v !== '' && !(typeof v === 'string' && !v.trim())
  const hasUnit = reading.unit != null && String(reading.unit).trim() !== ''
  if (hasVal && hasUnit) return `${v} ${reading.unit}`
  if (hasVal) return String(v)
  if (hasUnit) return String(reading.unit)
  return ''
}

/**
 * All telemetry points linked to any of the alert’s equipment rows (deduped), regardless of graph expand state.
 */
export function collectPointsForAlertEquipmentKeys(alertEquipKeys, equipItems, pointItems) {
  const keys = alertEquipKeys || []
  if (!keys.length) return []

  const seen = new Set()
  const out = []

  for (const equipKey of keys) {
    const row = findEquipmentCollRowByCenterKey(equipItems, equipKey)
    if (!row) continue
    const matchKeys = equipmentCollRowPointMatchKeys(row)
    for (const p of pointItems || []) {
      if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue
      const pid = p?._id != null ? String(p._id).trim() : ''
      const src = p?._sourceId != null ? String(p._sourceId).trim() : ''
      let dedupeKey = pid ? `id:${pid}` : src ? `src:${src}` : ''
      if (!dedupeKey) dedupeKey = `anon:${equipKey}:${pointRowId(p) || out.length}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      out.push(p)
    }
  }

  return out
}

/**
 * One UI panel per alert-linked `bms_equip_coll` row. Each panel lists every sensor on that equipment
 * that has a latest reading with `val` and/or `unit` (sorted by sensor label).
 */
export function collectAlertEquipmentReadingPanels(alertEquipKeys, equipItems, pointItems, readingItems) {
  const keys = alertEquipKeys || []
  if (!keys.length) return []

  const chartLatest = latestReadingsIndexForTelemetryChart(readingItems)
  const looseLatest = latestReadingsIndex(readingItems || [])
  const panels = []

  for (const equipKey of keys) {
    const row = findEquipmentCollRowByCenterKey(equipItems, equipKey)
    if (!row) continue
    const matchKeys = equipmentCollRowPointMatchKeys(row)
    const rows = []
    const seenPoint = new Set()

    for (const p of pointItems || []) {
      if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue
      const pid = p?._id != null ? String(p._id).trim() : ''
      const src = p?._sourceId != null ? String(p._sourceId).trim() : ''
      let dedupeKey = pid ? `id:${pid}` : src ? `src:${src}` : ''
      if (!dedupeKey) dedupeKey = `anon:${equipKey}:${pointRowId(p) || rows.length}`
      if (seenPoint.has(dedupeKey)) continue

      const reading = readingForPoint(p, chartLatest) || readingForPoint(p, looseLatest)
      if (!readingHasValOrUnit(reading)) continue
      seenPoint.add(dedupeKey)

      const rawName = telemetryTimeseriesLabel(p)
      const baseLabel = readingsInfoPanelFieldLabelFromSensorName(rawName)
      const rType = reading?._tsMetadata?.type
      const typeStr = rType != null ? String(rType).trim() : ''
      const label =
        typeStr && !baseLabel.toLowerCase().includes(typeStr.toLowerCase())
          ? `${baseLabel} (${typeStr})`
          : baseLabel

      rows.push({ label, value: formatReadingValOrUnit(reading) })
    }

    rows.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
    if (!rows.length) continue

    panels.push({
      key: String(equipKey),
      cardTitle: equipmentCollRowNavLabel(row),
      rows,
    })
  }

  return panels
}

function readingValueLabel(reading) {
  if (!reading || typeof reading !== 'object' || reading.val == null) return ''
  const v = String(reading.val)
  const u = reading.unit != null ? String(reading.unit).trim() : ''
  return u ? `${v} ${u}` : v
}

function pointEdgeLabelWithReading(point, reading) {
  const n = telemetryTimeseriesLabel(point)
  const rv = readingValueLabel(reading)
  return rv ? `${n}: ${rv}` : n
}

function includesAny(text, tokens) {
  if (!text) return false
  const t = String(text).toLowerCase()
  return tokens.some((x) => t.includes(x))
}

/**
 * Heuristic flow direction for styling:
 * - terminal+supply signals => 'terminalSupply' (inbound to equipment)
 * - exhaust-like signals => 'exhaust'
 * - return-like signals (return/ret) => 'return'
 * - supply-like signals (supply/send/discharge) => 'supply'
 * - unknown defaults to supply style (blue)
 */
function inferPointFlow(point, reading) {
  const name = telemetryTimeseriesLabel(point)
  const eqId = telemetryEquipmentId(point)
  const src = point?._sourceId
  const rType = reading?._tsMetadata?.type
  const all = [name, eqId, src, rType].filter(Boolean).join(' | ')

  const exhaustTokens = ['exhaust', 'extract']
  const returnTokens = [
    ' return ',
    'return',
    'ret ',
    'ret-',
    'ret_',
    'ra ',
    ' ra',
    'rat',
    'chwr',
    'chw return',
    'lthwr',
    'hhwr',
    'hw return',
  ]
  const supplyTokens = [
    ' supply ',
    'supply',
    'sup ',
    'sup-',
    'send',
    'discharge',
    'sa ',
    ' sa',
    'sat',
    'chws',
    'chw supply',
    'lthws',
    'hhws',
    'hw supply',
  ]
  const terminalTokens = ['terminal', 'air terminal']

  if (includesAny(all, terminalTokens) && includesAny(all, supplyTokens)) return 'terminalSupply'
  if (includesAny(all, exhaustTokens)) return 'exhaust'
  if (includesAny(all, returnTokens)) return 'return'
  if (includesAny(all, supplyTokens)) return 'supply'
  return 'supply'
}

function telemetryGraphNodeId(point) {
  if (point?._id != null) return `tel:m:${String(point._id)}`
  const pid = pointRowId(point)
  if (pid) return `tel:${pid}`
  elIdSeq += 1
  return `tel:anon:${elIdSeq}`
}

const HS_EDGE_TAG_SKIP = new Set(['equip', 'meter', 'entering', 'actuator'])

function ipaHaystackTagsList(row) {
  const arr = row?.ipa_data?.['Haystack Tags']
  if (!Array.isArray(arr)) return []
  return arr.filter((t) => typeof t === 'string' && t.trim() && !HS_EDGE_TAG_SKIP.has(t.trim().toLowerCase()))
}

function refDisplayOnly(ref) {
  if (!ref || typeof ref !== 'object') return ''
  const d = ref.display ?? ref.dis
  return d != null ? String(d).trim() : ''
}

/**
 * Edge label center → member row: closest to “Mechanical Supply Air 57” style.
 * Uses `systemRef` / `spaceRef` name, Haystack tags (role / medium), optional `order`, else `navName`.
 */
export function collMemberEdgeLabel(row) {
  if (!row || typeof row !== 'object') return 'member'
  const chunks = []
  const system = refDisplayOnly(row.systemRef)
  const space = refDisplayOnly(row.spaceRef)
  if (system) chunks.push(system)
  else if (space) chunks.push(space)

  const tags = ipaHaystackTagsList(row)
  if (tags.length) {
    const phrase = tags
      .slice(0, 6)
      .map((t, i) => (i === 0 ? t.charAt(0).toUpperCase() + t.slice(1) : t))
      .join(' ')
    chunks.push(phrase)
  }

  if (row.order != null && row.order !== '' && Number.isFinite(Number(row.order))) chunks.push(String(row.order))

  let out = chunks.filter(Boolean).join(' · ')
  if (!out) {
    const nav = typeof row.navName === 'string' ? row.navName.trim() : ''
    out = nav || 'member'
  }
  if (out.length > 72) out = `${out.slice(0, 71)}…`
  return out
}

/**
 * Equip-ref–centric graph: one center per distinct `equipRef`, member rows, telemetry by `_equipmentId`.
 * Telemetry links to a coll row when `_equipmentId` matches that row's `id` value; otherwise to center when
 * it matches the selected `equipRef` key. Coll match wins when both apply.
 */
export function buildEquipRefKnowledgeGraph(selectedEquipRefValue, equipItems, telemetryPoints, readingsRows = []) {
  const key = String(selectedEquipRefValue ?? '').trim()
  if (!key) return { elements: [] }

  const elements = []
  let centerLabel = key
  for (const row of equipItems || []) {
    if (equipRefKeyFromRow(row) === key) {
      centerLabel = equipRefDisplayFromRow(row)
      break
    }
  }

  const centerId = `center:${key}`
  elements.push({
    group: 'nodes',
    data: {
      id: centerId,
      label: centerLabel,
      kind: 'center',
      role: 'center',
      equipRefValue: key,
    },
  })

  const collRows = (equipItems || []).filter((row) => equipRefKeyFromRow(row) === key)
  const idValueToCollNodeId = new Map()
  const sourceIdToCollNodeId = new Map()

  for (const row of collRows) {
    const idv = collRowIdValue(row)
    if (!idv) continue
    const nid = `coll:${idv}`
    if (!idValueToCollNodeId.has(idv)) {
      idValueToCollNodeId.set(idv, nid)
      const srcId = equipRowSourceId(row)
      if (srcId) sourceIdToCollNodeId.set(srcId, nid)
      elements.push({
        group: 'nodes',
        data: {
          id: nid,
          label: collRowLabel(row),
          kind: 'collEquip',
          collIdValue: idv,
        },
      })
      elements.push({
        group: 'edges',
        data: {
          id: uniqueEdgeId(),
          source: centerId,
          target: nid,
          label: collMemberEdgeLabel(row),
        },
      })
    }
  }

  const readingIdx = latestReadingsIndexForTelemetryChart(readingsRows)
  const readingIdxLoose = latestReadingsIndex(readingsRows || [])
  const telSeen = new Set()
  for (const p of telemetryPoints || []) {
    const pointMatches = telemetryPointEquipLinkCandidates(p)
    const teq = telemetryEquipmentId(p)

    let source = null
    for (const mk of pointMatches) {
      if (sourceIdToCollNodeId.has(mk)) {
        source = sourceIdToCollNodeId.get(mk)
        break
      }
    }
    if (!source) {
      for (const mk of pointMatches) {
        if (idValueToCollNodeId.has(mk)) {
          source = idValueToCollNodeId.get(mk)
          break
        }
      }
    }
    if (!source && pointMatches.includes(key)) source = centerId
    if (!source) continue

    const tid = telemetryGraphNodeId(p)
    if (telSeen.has(tid)) continue
    telSeen.add(tid)

    const mongoId = p._id != null ? String(p._id) : ''
    const matchedReading = readingForPoint(p, readingIdx) || readingForPoint(p, readingIdxLoose)
    const flow = inferPointFlow(p, matchedReading)
    elements.push({
      group: 'nodes',
      data: {
        id: tid,
        label: telemetryNodeLabel(p),
        kind: 'telemetry',
        flow,
        telemetryMongoId: mongoId,
        equipmentLinkId: teq,
      },
    })
    const pointsTowardCenter = flow === 'return' || flow === 'terminalSupply'
    const edgeSource = pointsTowardCenter ? tid : source
    const edgeTarget = pointsTowardCenter ? source : tid
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: edgeSource,
        target: edgeTarget,
        flow,
        label: pointEdgeLabelWithReading(p, matchedReading),
      },
    })
  }

  return { elements }
}

/**
 * One central node per `bms_equip_coll` row; telemetry + readings attach only to that row (no `equipRef` hub).
 */
export function buildEquipmentCollRowKnowledgeGraph(
  selectedCenterKey,
  equipItems,
  telemetryPoints,
  readingsRows = []
) {
  const row = findEquipmentCollRowByCenterKey(equipItems, selectedCenterKey)
  if (!row) return { elements: [] }

  const centerKey = equipmentRowCenterKey(row)
  const centerId = `equip:center:${centerKey}`
  const centerLabel = equipmentGraphNodeLabel(row)
  const matchKeys = equipmentCollRowPointMatchKeys(row)

  const elements = []
  elements.push({
    group: 'nodes',
    data: {
      id: centerId,
      label: centerLabel,
      kind: 'center',
      role: 'center',
      equipmentRowKey: centerKey,
    },
  })

  const readingIdx = latestReadingsIndexForTelemetryChart(readingsRows)
  const readingIdxLoose = latestReadingsIndex(readingsRows || [])
  const telSeen = new Set()

  for (const p of telemetryPoints || []) {
    if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue

    const tid = telemetryGraphNodeId(p)
    if (telSeen.has(tid)) continue
    telSeen.add(tid)

    const mongoId = p._id != null ? String(p._id) : ''
    const teq = telemetryEquipmentId(p)
    const matchedReading = readingForPoint(p, readingIdx) || readingForPoint(p, readingIdxLoose)
    const flow = inferPointFlow(p, matchedReading)
    elements.push({
      group: 'nodes',
      data: {
        id: tid,
        label: telemetryNodeLabel(p),
        kind: 'telemetry',
        flow,
        telemetryMongoId: mongoId,
        equipmentLinkId: teq,
      },
    })
    const pointsTowardCenter = flow === 'return' || flow === 'terminalSupply'
    const edgeSource = pointsTowardCenter ? tid : centerId
    const edgeTarget = pointsTowardCenter ? centerId : tid
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: edgeSource,
        target: edgeTarget,
        flow,
        label: pointEdgeLabelWithReading(p, matchedReading),
      },
    })
  }

  return { elements }
}

/** All string keys on an equipment row that may appear in `alert.equipmentIds` (Haystack val, display, Mongo id, etc.). */
function equipmentRowAlertLookupKeys(row) {
  const keys = new Set()
  const add = (v) => {
    if (v == null) return
    const s = String(v).trim()
    if (!s) return
    keys.add(s)
    const n = normalizeLinkToken(s)
    if (n) keys.add(n)
  }
  if (!row || typeof row !== 'object') return keys
  const idv = collRowIdValue(row)
  if (idv) {
    add(idv)
    const suf = haystackRefShortSuffix(idv)
    if (suf && suf !== idv) add(suf)
  }
  add(equipRowId(row))
  add(equipmentRowCenterKey(row))
  add(haystackRefKey(row.componentId))
  const nav = row.navName
  if (typeof nav === 'string') add(nav)
  else if (nav && typeof nav === 'object') add(nav.display ?? nav.dis ?? nav.value ?? nav.val ?? '')
  const dis = row.dis
  if (typeof dis === 'string') add(dis)
  else if (dis && typeof dis === 'object') add(String(dis.display ?? dis.val ?? ''))
  const id = row.id
  if (id && typeof id === 'object') {
    add(id.val)
    add(id.value)
    add(id.display)
    add(id.dis)
    add(haystackRefKey(id))
  }
  return keys
}

/**
 * Haystack ref string from an alert `points[]` entry (ref object or string). Prefer
 * {@link alertPointRefMatchCandidates} for matching: alerts often send a full `ref` dict, not a plain id.
 */
export function extractAlertPointRef(entry) {
  const c = alertPointRefMatchCandidates(entry)
  return c[0] || ''
}

/**
 * All id / display / ref strings to try when resolving `alert.points[]` entries to telemetry collection rows
 * (Haystack `val` + `dis`, nested `id`, etc.).
 */
export function alertPointRefMatchCandidates(entry) {
  const seen = new Set()
  const out = []
  const add = (s) => {
    if (s == null) return
    const t = String(s).trim()
    if (!t) return
    if (seen.has(t)) return
    seen.add(t)
    out.push(t)
  }
  if (entry == null) return out
  if (typeof entry === 'string' || typeof entry === 'number') {
    add(entry)
    return out
  }
  if (typeof entry === 'object') {
    if (entry._kind === 'ref') add(haystackRefKey(entry))
    add(entry.val)
    add(entry.value)
    add(entry.ref)
    if (entry.dis != null) add(typeof entry.dis === 'object' ? entry.dis?.display ?? entry.dis?.val : entry.dis)
    if (entry.display != null) add(entry.display)
    if (entry.id != null) {
      if (typeof entry.id === 'object') add(haystackRefKey(entry.id))
      else add(entry.id)
    }
  }
  return out
}

/** Normalized dis / nav for matching a human string from the alert to a point row. */
function telemetryPointRowDisOrNavToken(row) {
  if (!row || typeof row !== 'object') return ''
  if (typeof row.navName === 'string') return normalizeLinkToken(row.navName)
  if (row.navName && typeof row.navName === 'object') {
    const t = String(row.navName.display ?? row.navName.dis ?? '').trim()
    if (t) return normalizeLinkToken(t)
  }
  if (typeof row.dis === 'string') return normalizeLinkToken(row.dis)
  if (row.dis && typeof row.dis === 'object') {
    const t = String(row.dis.display ?? row.dis.val ?? '').trim()
    if (t) return normalizeLinkToken(t)
  }
  return ''
}

/**
 * Resolve a telemetry / timeseries row by Haystack id, Mongo / source id, id suffix, or (last resort) dis / nav
 * that matches a non-empty `ref` from the alert.
 */
export function findTelemetryPointRowByRef(ref, pointItems) {
  const r0 = String(ref ?? '').trim()
  if (!r0) return null
  for (const row of pointItems || []) {
    if (!row || typeof row !== 'object') continue
    if (haystackRefKey(row.id) === r0) return row
    if (row._id != null && String(row._id).trim() === r0) return row
    if (row._sourceId != null && String(row._sourceId).trim() === r0) return row
  }
  const rn = normalizeLinkToken(r0)
  if (rn) {
    for (const row of pointItems || []) {
      if (!row || typeof row !== 'object') continue
      const k = haystackRefKey(row.id)
      if (k && normalizeLinkToken(k) === rn) return row
      if (row._id != null && normalizeLinkToken(String(row._id)) === rn) return row
      if (row._sourceId != null && normalizeLinkToken(String(row._sourceId)) === rn) return row
    }
  }
  const rShort = haystackRefShortSuffix(r0)
  if (rShort) {
    for (const row of pointItems || []) {
      if (!row || typeof row !== 'object') continue
      const k = haystackRefKey(row.id)
      if (!k) continue
      if (k === r0) return row
      if (haystackRefShortSuffix(k) === rShort) return row
    }
  }
  if (rn.length >= 4) {
    for (const row of pointItems || []) {
      if (telemetryPointRowDisOrNavToken(row) === rn) return row
    }
  }
  return null
}

/**
 * Point rows (telemetry collection) referenced by `alert.points`, in list order, deduplicated.
 */
export function alertImplicatedTelemetryPointRows(alert, pointItems) {
  const out = []
  const seen = new Set()
  const pts = Array.isArray(alert?.points) ? alert.points : []
  for (const entry of pts) {
    const cands = alertPointRefMatchCandidates(entry)
    if (!cands.length) continue
    let prow = null
    for (const c of cands) {
      prow = findTelemetryPointRowByRef(c, pointItems)
      if (prow) break
    }
    if (!prow) continue
    const dedup = String(prow._id ?? pointRowId(prow))
    if (seen.has(dedup)) continue
    seen.add(dedup)
    out.push(prow)
  }
  return out
}

/**
 * Cytoscape telemetry node ids for implicated point rows. When non-empty, rule-spark graph nodes
 * should attach only to these sensors, not to every point on the equipment.
 */
export function alertImplicatedTelemetryGraphNodeIds(alert, pointItems) {
  const out = new Set()
  for (const row of alertImplicatedTelemetryPointRows(alert, pointItems)) {
    out.add(telemetryGraphNodeId(row))
  }
  return out
}

/**
 * Unique equipment Haystack ref keys (order = first appearance in `alert.points`) from point rows’ `equipRefId` /
 * `equipRef`, for linking to `bms_equip_coll`.
 */
function orderedUniqueEquipRefsFromAlertPoints(alert, pointItems) {
  const pts = Array.isArray(alert?.points) ? alert.points : []
  const seen = new Set()
  const out = []
  for (const entry of pts) {
    const cands = alertPointRefMatchCandidates(entry)
    if (!cands.length) continue
    let prow = null
    for (const c of cands) {
      prow = findTelemetryPointRowByRef(c, pointItems)
      if (prow) break
    }
    if (!prow) continue
    const eqRef = telemetryEquipRefId(prow)
    const normalized = String(eqRef || '').trim()
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    out.push(normalized)
  }
  return out
}

/**
 * Haystack id from `alert.meta.targetRef` when it is a ref (equipment / asset), for alert-centric layout when
 * `points` is empty (e.g. rule sparks that only carry `asset_ref`).
 */
export function metaTargetRefHaystackIdForAlertGraph(alert) {
  const tr = alert?.meta?.targetRef
  if (!tr || typeof tr !== 'object' || tr._kind !== 'ref') return ''
  const k = haystackRefKey(tr)
  if (k) return k
  const raw = tr.val ?? tr.value
  return raw != null ? String(raw).trim() : ''
}

/**
 * Haystack-style equipment ids for the alert graph: from `alert.points` (via timeseries `equipRefId`) when
 * `points` is non-empty; otherwise legacy `alert.equipmentIds`; otherwise `meta.targetRef` (same as mock alerts
 * that center on equipment without listing points).
 */
export function alertEquipmentHaystackIdsForGraph(alert, pointItems = []) {
  const hasPointsArray = Array.isArray(alert?.points) && alert.points.length > 0
  if (hasPointsArray) {
    const fromPoints = orderedUniqueEquipRefsFromAlertPoints(alert, pointItems)
    if (fromPoints.length) return fromPoints
  }
  const legacy = Array.isArray(alert?.equipmentIds)
    ? alert.equipmentIds.map((x) => String(x || '').trim()).filter(Boolean)
    : []
  if (legacy.length) return legacy
  const fromMeta = metaTargetRefHaystackIdForAlertGraph(alert)
  return fromMeta ? [fromMeta] : []
}

/**
 * Ordered `{ haystackId, row, equipKey }` for each `alert.equipmentIds` entry that resolves to `equipItems`.
 */
export function resolveAlertEquipmentRows(equipmentIds, equipItems) {
  const wantedOrder = (equipmentIds || []).map((x) => String(x || '').trim()).filter(Boolean)
  if (!wantedOrder.length) return []
  const byHaystack = new Map()
  for (const row of equipItems || []) {
    for (const k of equipmentRowAlertLookupKeys(row)) {
      if (!byHaystack.has(k)) byHaystack.set(k, row)
    }
  }
  const out = []
  for (const hid of wantedOrder) {
    const row =
      byHaystack.get(hid) ||
      (normalizeLinkToken(hid) ? byHaystack.get(normalizeLinkToken(hid)) : null)
    if (!row) continue
    const equipKey = equipmentRowCenterKey(row)
    if (!equipKey) continue
    out.push({ haystackId: hid, row, equipKey })
  }
  return out
}

/** Stable string id for alert graph (`id` or `_id`). */
export function canonicalBmsAlertId(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const raw = alert.id != null ? alert.id : alert._id
  if (raw == null) return ''
  return String(raw).trim()
}

/** @returns {Set<string>} `id`, `_id`, and canonical, for same-document identity checks (list vs open alert). */
function bmsAlertIdReferenceSet(alert) {
  const s = new Set()
  if (!alert || typeof alert !== 'object') return s
  for (const k of ['id', '_id']) {
    const v = alert[k]
    if (v != null) { const t = String(v).trim(); if (t) s.add(t) }
  }
  const c = canonicalBmsAlertId(alert)
  if (c) s.add(c)
  return s
}

function alertsShareSameBmsIdentity(a, b) {
  if (!a || !b) return false
  const sa = bmsAlertIdReferenceSet(a)
  for (const x of bmsAlertIdReferenceSet(b)) {
    if (sa.has(x)) return true
  }
  return false
}

/**
 * Normalized equipment key for borrowing chart limits from another alert: `meta.targetRef` Haystack id when
 * present, else first legacy `equipmentIds` entry.
 */
export function alertBorrowEquipmentMatchKey(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const m = metaTargetRefHaystackIdForAlertGraph(alert)
  if (m) {
    const n = normalizeLinkToken(m)
    return n || m
  }
  const legacy = Array.isArray(alert.equipmentIds)
    ? alert.equipmentIds.map((x) => String(x || '').trim()).filter(Boolean)
    : []
  if (!legacy.length) return ''
  const x = legacy[0]
  const n = normalizeLinkToken(x)
  return n || x
}

function pushHaystackLikeRefToEquipmentBorrowSet(ref, /** @type {Set<string>} */ s) {
  if (ref == null || typeof s !== 'object') return
  if (typeof ref === 'string' || typeof ref === 'number') {
    const t = String(ref).trim()
    if (!t) return
    s.add(normalizeLinkToken(t) || t)
    return
  }
  if (typeof ref === 'object') {
    const k = haystackRefKey(ref)
    if (k) {
      s.add(normalizeLinkToken(k) || k)
      return
    }
    const v = ref.val ?? ref.value
    if (v != null) {
      const t = String(v).trim()
      if (t) s.add(normalizeLinkToken(t) || t)
    }
  }
}

/**
 * Normalized Haystack equipment ids for matching alerts to the same plant asset: `meta.targetRef`, all
 * `equipmentIds`, optional `equipRef` / `meta.equipRef`, plus any extra tokens (e.g. selected sensor `equipRef`).
 */
export function normalizedEquipmentKeysForAlertBorrowing(alert, extraEquipTokens = []) {
  const s = new Set()
  for (const x of extraEquipTokens || []) pushHaystackLikeRefToEquipmentBorrowSet(x, s)
  if (!alert || typeof alert !== 'object') return s
  const m = metaTargetRefHaystackIdForAlertGraph(alert)
  if (m) s.add(normalizeLinkToken(m) || m)
  const legacy = Array.isArray(alert.equipmentIds) ? alert.equipmentIds : []
  for (const id of legacy) pushHaystackLikeRefToEquipmentBorrowSet(id, s)
  pushHaystackLikeRefToEquipmentBorrowSet(alert.equipRef, s)
  pushHaystackLikeRefToEquipmentBorrowSet(alert.meta?.equipRef, s)
  return s
}

function equipmentBorrowKeySetsOverlap(a, b) {
  if (!a?.size || !b?.size) return false
  for (const x of a) {
    if (b.has(x)) return true
  }
  return false
}

function alertTuningObjectEmpty(alert) {
  const t = alert?.tuning
  if (t == null) return true
  if (typeof t !== 'object' || Array.isArray(t)) return true
  return Object.keys(t).length === 0
}

/**
 * Other alerts with the same SkySpark `ruleRef` and same equipment (`meta.targetRef` / legacy `equipmentIds`),
 * excluding the selected document (matches on `id` / `_id` / canonical).
 */
export function peerAlertsForZoneBandBorrowing(selectedAlert, allAlerts) {
  if (!selectedAlert || typeof selectedAlert !== 'object' || !Array.isArray(allAlerts) || !allAlerts.length) {
    return []
  }
  const rk = alertPrimaryRuleRefMatchKey(selectedAlert)
  if (!rk) return []
  const ek = alertBorrowEquipmentMatchKey(selectedAlert)
  if (!ek) return []
  const out = []
  for (const a of allAlerts) {
    if (!a || typeof a !== 'object') continue
    if (alertsShareSameBmsIdentity(selectedAlert, a)) continue
    if (alertPrimaryRuleRefMatchKey(a) !== rk) continue
    if (alertBorrowEquipmentMatchKey(a) !== ek) continue
    out.push(a)
  }
  return out
}

/**
 * Alerts on overlapping equipment (any `ruleRef`), excluding the open alert and optional canonical ids
 * (e.g. strict same-rule peers already tried).
 */
export function peerAlertsForZoneBandBorrowingSameEquipmentLoose(
  selectedAlert,
  allAlerts,
  selectedEquipKeySet,
  excludeCanonIds = null
) {
  if (!selectedAlert || typeof selectedAlert !== 'object' || !Array.isArray(allAlerts) || !allAlerts.length) {
    return []
  }
  if (!selectedEquipKeySet || selectedEquipKeySet.size === 0) return []
  const ex = excludeCanonIds instanceof Set ? excludeCanonIds : new Set()
  const out = []
  for (const a of allAlerts) {
    if (!a || typeof a !== 'object') continue
    if (alertsShareSameBmsIdentity(selectedAlert, a)) continue
    const id = canonicalBmsAlertId(a)
    if (id && ex.has(id)) continue
    const aKeys = normalizedEquipmentKeysForAlertBorrowing(a)
    if (!equipmentBorrowKeySetsOverlap(selectedEquipKeySet, aKeys)) continue
    out.push(a)
  }
  return out
}

function tryZoneBandFromAlertTuningNonNull(alert) {
  const t = tryZoneBandFromAlertTuning(alert)
  return t != null ? 1 : 0
}

function zoneBandFromSortedPeers(peers) {
  if (!peers?.length) return null
  const copy = [...peers]
  copy.sort((a, b) => {
    const dt = tryZoneBandFromAlertTuningNonNull(b) - tryZoneBandFromAlertTuningNonNull(a)
    if (dt !== 0) return dt
    const ta = bmsAlertTriggerTimeMs(a) || 0
    const tb = bmsAlertTriggerTimeMs(b) || 0
    return tb - ta
  })
  for (const p of copy) {
    const z = zoneBandFromSelectedAlert(p)
    if (z) return z
  }
  return null
}

/**
 * @param {object|null|undefined} telemetryPointRow — merged point row for the chart; adds `equipRef` to the
 *   selected alert’s equipment key set so loose matching works when the alert only lists points, not `targetRef`.
 */
function zoneBandFromSelectedAlertOrPeers(selectedAlert, platformAlerts, telemetryPointRow = null) {
  const own = zoneBandFromSelectedAlert(selectedAlert)
  if (own) return own
  if (!Array.isArray(platformAlerts) || !platformAlerts.length) return null

  const extraHint = []
  if (telemetryPointRow && typeof telemetryPointRow === 'object') {
    const eq = telemetryEquipRefId(telemetryPointRow)
    if (eq) extraHint.push(eq)
  }
  const selectedEquipKeys = normalizedEquipmentKeysForAlertBorrowing(selectedAlert, extraHint)

  const strictPeers = peerAlertsForZoneBandBorrowing(selectedAlert, platformAlerts)
  const zStrict = zoneBandFromSortedPeers(strictPeers)
  if (zStrict) return zStrict

  if (!alertTuningObjectEmpty(selectedAlert)) return null

  const strictIds = new Set(strictPeers.map((p) => canonicalBmsAlertId(p)).filter(Boolean))
  const loosePeers = peerAlertsForZoneBandBorrowingSameEquipmentLoose(
    selectedAlert,
    platformAlerts,
    selectedEquipKeys,
    strictIds
  )
  return zoneBandFromSortedPeers(loosePeers)
}

/**
 * @param {string|number|object|undefined} exclude
 * @returns {Set<string>}
 */
function bmsGraphRuleLinkedExcludeIdSet(exclude) {
  if (exclude == null) return new Set()
  if (typeof exclude === 'string' || typeof exclude === 'number') {
    const t = String(exclude).trim()
    return t ? new Set([t]) : new Set()
  }
  if (typeof exclude === 'object') return bmsAlertIdReferenceSet(exclude)
  return new Set()
}

/**
 * Haystack / SkySpark rule ref on an alert, normalized the same way as `sparkRowRuleRef` on a spark row.
 * Used to match “other” alerts in the knowledge graph to a selected rule node.
 */
export function alertPrimaryRuleRefMatchKey(alert) {
  if (!alert || typeof alert !== 'object') return ''
  const rr = alert.ruleRef ?? alert.meta?.ruleRef
  if (rr == null) return ''
  if (typeof rr === 'string') {
    return normalizeLinkToken(String(rr).trim()) || String(rr).trim()
  }
  if (typeof rr === 'object') {
    const hk = haystackRefKey(rr)
    if (hk) return normalizeLinkToken(hk) || hk
    const v = rr.val ?? rr.value
    if (v != null) {
      return normalizeLinkToken(String(v)) || String(v)
    }
  }
  return ''
}

/**
 * Latest spark time string (ISO-ish) for a BMS alert, aligned with All Alerts: `sparks` (latest) →
 * `sparkDetail.ts` → `sparkDate` noon.
 * @param {object | null | undefined} alert
 * @returns {string | undefined}
 */
function bmsAlertLatestSparkTsString(alert) {
  if (!alert || typeof alert !== 'object') return undefined
  const pickLatestFromArray = (arr) => {
    if (!Array.isArray(arr) || !arr.length) return undefined
    let max = Number.NEGATIVE_INFINITY
    let best
    for (const s of arr) {
      const v = s?.ts?.val
      if (v == null) continue
      const t = new Date(String(v)).getTime()
      if (!Number.isNaN(t) && t >= max) {
        max = t
        best = v
      }
    }
    return best
  }
  const sparks = alert.sparks
  let fromSparks
  if (sparks != null) {
    if (Array.isArray(sparks) && sparks.length > 0) {
      fromSparks = pickLatestFromArray(sparks)
    } else if (typeof sparks === 'object' && !Array.isArray(sparks)) {
      const keys = Object.keys(sparks)
      if (keys.length > 0) {
        let max = Number.NEGATIVE_INFINITY
        let best
        for (const k of keys) {
          const s = sparks[k]
          const v = s?.ts?.val
          if (v == null) continue
          const t = new Date(String(v)).getTime()
          if (!Number.isNaN(t) && t >= max) {
            max = t
            best = v
          }
        }
        fromSparks = best
      }
    }
  }
  if (fromSparks != null) return fromSparks
  if (alert.sparkDetail?.ts?.val != null) return alert.sparkDetail.ts.val
  if (alert.sparkDate != null) {
    const d = String(alert.sparkDate).slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return `${d}T12:00:00`
  }
  return undefined
}

/**
 * Best-effort when the rule last triggered / became active, as epoch ms (for sorting & duration).
 * Tries: explicit alarm times → latest spark time → `sparkDate` / Haystack `ts` → `meta` → `ipa_data` → row timestamps.
 * @param {object | null | undefined} alert
 * @returns {number | null}
 */
export function bmsAlertTriggerTimeMs(alert) {
  if (!alert || typeof alert !== 'object') return null
  const tryVal = (v) => {
    if (v == null) return null
    if (typeof v === 'object' && v !== null) {
      const w = v.val != null ? v.val : v.value
      if (w != null) v = w
    }
    const t = new Date(String(v)).getTime()
    return Number.isNaN(t) ? null : t
  }
  for (const k of ['activeSince', 'triggeredAt', 'triggerTime', 'alarmTime']) {
    const t = tryVal(alert[k])
    if (t != null) return t
  }
  if (alert.ts) {
    const t = tryVal(alert.ts)
    if (t != null) return t
  }
  const m = alert.meta
  if (m && typeof m === 'object') {
    for (const k of ['ts', 'activeSince', 'triggerTime', 'sparkTime']) {
      if (m[k] != null) {
        const t = tryVal(m[k])
        if (t != null) return t
      }
    }
  }
  const p = alert.ipa_data?.properties
  if (p && typeof p === 'object') {
    for (const k of ['ts', 'activeSince', 'triggerTime', 'lastAlarmTime', 'time', 'activeSinceTime']) {
      const raw = p[k]
      if (raw == null) continue
      const t = tryVal(typeof raw === 'object' && raw.val != null ? raw.val : raw)
      if (t != null) return t
    }
  }
  const sparkS = bmsAlertLatestSparkTsString(alert)
  if (sparkS) {
    const t = tryVal(sparkS)
    if (t != null) return t
  }
  for (const k of ['_createdAt', 'createdAt', 'updatedAt']) {
    if (alert[k] != null) {
      const t = tryVal(alert[k])
      if (t != null) return t
    }
  }
  return null
}

/**
 * @param {number} msAgo
 * @returns {string} e.g. "3d 2h", "4h 12m", "45m", "<1m"
 */
function formatDurationMsActive(ms) {
  if (ms < 0 || !Number.isFinite(ms)) return ''
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const d = Math.floor(h / 24)
  if (d > 0) return `${d}d ${h % 24}h`
  if (h > 0) return `${h}h ${m % 60}m`
  if (m > 0) return `${m}m`
  return s > 0 ? '<1m' : '0m'
}

/**
 * @param {number} t
 * @returns {string} Short local time for graph labels
 */
function formatBmsGraphTriggerTime(t) {
  if (t == null || !Number.isFinite(t)) return ''
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/**
 * Short display label for an alert (title / meta.dis / name) for graph nodes, plus a second line:
 * **triggered** time and **time active** when we can resolve `bmsAlertTriggerTimeMs(alert)`.
 */
export function graphLinkedAlertNodeLabel(alert) {
  if (!alert) return 'Alert'
  const named = [
    alert?.meta && typeof alert.meta === 'object' && alert.meta.dis != null && String(alert.meta.dis).trim()
      ? String(alert.meta.dis).trim()
      : null,
    typeof alert.name === 'string' && alert.name.trim() ? alert.name.trim() : null,
    typeof alert.title === 'string' && alert.title.trim() ? alert.title.trim() : null,
  ].find(Boolean)
  const line = named != null ? String(named) : ''
  let title = line || canonicalBmsAlertId(alert) || 'Alert'
  if (title.length > 64) {
    title = `${title.slice(0, 62)}…`
  }
  const trig = bmsAlertTriggerTimeMs(alert)
  if (trig == null) {
    return title.length > 100 ? `${title.slice(0, 98)}…` : title
  }
  const wh = formatBmsGraphTriggerTime(trig)
  const dur = formatDurationMsActive(Date.now() - trig)
  const sub = wh ? `Triggered: ${wh}\nActive: ${dur}` : `Active: ${dur}`
  return `${title}\n${sub}`
}

/**
 * All alerts in `allAlerts` whose `ruleRef` matches `ruleRefKey` (normalized), excluding the open alert.
 * @param {string|number|object|undefined} excludeAlert — id string, or the alert row; row matches on `id`, `_id`, and canonical
 *   so the viewed alert is never duplicated as a purple `ruleLinkedAlert` when list vs selected use different id fields.
 */
export function graphOtherAlertsByRuleRef(ruleRefKey, allAlerts, excludeAlert) {
  const k = String(ruleRefKey || '').trim()
  if (!k) return []
  const ex = bmsGraphRuleLinkedExcludeIdSet(excludeAlert)
  return (allAlerts || []).filter((a) => {
    const id = canonicalBmsAlertId(a)
    if (!id) return false
    if (ex.size) {
      const refs = bmsAlertIdReferenceSet(a)
      for (const r of refs) { if (ex.has(r)) return false }
    }
    return alertPrimaryRuleRefMatchKey(a) === k
  })
}

/**
 * Whether the graph should use alert-centric layout (alert in the centre, linked equipment, then sensors).
 * Matches payloads that only set `meta.targetRef` and no `points`, as well as `points` / `equipmentIds`.
 */
export function alertSupportsAlertCentricGraph(alert) {
  if (!canonicalBmsAlertId(alert)) return false
  if (Array.isArray(alert?.points) && alert.points.length > 0) return true
  if (Array.isArray(alert?.equipmentIds) && alert.equipmentIds.length > 0) return true
  return !!metaTargetRefHaystackIdForAlertGraph(alert)
}

/**
 * Alert graph core: alert node + equipment + alert–equipment edges only (no telemetry).
 * @param {string[]} [extraEquipCenterKeys] — `equipmentRowCenterKey` values to link to the alert for UI testing
 *   (e.g. chosen from the full `bms_equip_coll` list); skipped if already present from resolved alert equipment.
 * @param {object[]} [pointItems] — timeseries rows; used with `alert.points` to derive equipment via `equipRefId`.
 */
export function buildAlertCentricCoreElements(alert, equipItems, extraEquipCenterKeys = [], pointItems = []) {
  const alertId = canonicalBmsAlertId(alert)
  if (!alertId) return { elements: [] }

  const equipmentIds = alertEquipmentHaystackIdsForGraph(alert, pointItems)
  const named = [
    alert?.meta && typeof alert.meta === 'object' && alert.meta.dis != null && String(alert.meta.dis).trim()
      ? String(alert.meta.dis).trim()
      : null,
    alert?.name,
    alert?.title,
  ].find((x) => x != null && String(x).trim())
  const head = named != null ? String(named).trim() : 'Alert'
  const label = `${head}\n${alertId}`

  const centerId = `alert:${alertId}`
  const elements = []
  elements.push({
    group: 'nodes',
    data: {
      id: centerId,
      label,
      kind: 'alert',
      role: 'center',
      alertId,
    },
  })

  const resolved = resolveAlertEquipmentRows(equipmentIds, equipItems)
  const equipKeysOnGraph = new Set()
  const wantedOrder = equipmentIds.map((x) => String(x || '').trim()).filter(Boolean)
  for (const hid of wantedOrder) {
    const pair = resolved.find((p) => p.haystackId === hid)
    if (pair) {
      const { row, equipKey } = pair
      const ek = String(equipKey ?? '').trim()
      if (!ek) continue
      equipKeysOnGraph.add(ek)
      const equipNodeId = `equip:alert:${ek}`
      elements.push({
        group: 'nodes',
        data: {
          id: equipNodeId,
          label: equipmentGraphNodeLabel(row),
          kind: 'collEquip',
          equipKey: ek,
          alertLinked: 'true',
        },
      })
      elements.push({
        group: 'edges',
        data: {
          id: uniqueEdgeId(),
          source: centerId,
          target: equipNodeId,
          label: 'equipment',
        },
      })
    } else {
      const orphanId = `equip:orphan:${elIdSeq + 1}`
      elIdSeq += 1
      const orphanShort = haystackRefShortSuffix(hid)
      const orphanLine2 =
        orphanShort && orphanShort !== hid
          ? orphanShort
          : hid.length > 64
            ? `${hid.slice(0, 63)}…`
            : hid
      elements.push({
        group: 'nodes',
        data: {
          id: orphanId,
          label: `Not in collection\n${orphanLine2}`,
          kind: 'collEquip',
          equipKey: hid,
          alertLinked: 'true',
          unresolved: 'true',
        },
      })
      elements.push({
        group: 'edges',
        data: {
          id: uniqueEdgeId(),
          source: centerId,
          target: orphanId,
          label: 'equipment (unresolved)',
        },
      })
    }
  }

  const extras = (Array.isArray(extraEquipCenterKeys) ? extraEquipCenterKeys : [...extraEquipCenterKeys])
    .map((k) => String(k ?? '').trim())
    .filter(Boolean)
  for (const ek of extras) {
    if (equipKeysOnGraph.has(ek)) continue
    const row = findEquipmentCollRowByCenterKey(equipItems, ek)
    if (!row) continue
    equipKeysOnGraph.add(ek)
    const equipNodeId = `equip:alert:${ek}`
    elements.push({
      group: 'nodes',
      data: {
        id: equipNodeId,
        label: equipmentGraphNodeLabel(row),
        kind: 'collEquip',
        equipKey: ek,
        alertLinked: 'true',
        testAttached: 'true',
      },
    })
    elements.push({
      group: 'edges',
      data: {
        id: uniqueEdgeId(),
        source: centerId,
        target: equipNodeId,
        label: 'equipment (test)',
      },
    })
  }

  return { elements }
}

/**
 * Telemetry nodes + edges for alert graph, only for expanded equipment keys.
 */
export function buildAlertCentricTelemetryElements(
  alert,
  equipItems,
  telemetryPoints,
  readingsRows = [],
  expandedEquipKeys
) {
  const alertId = canonicalBmsAlertId(alert)
  if (!alertId) return { elements: [] }

  const rawEx =
    expandedEquipKeys instanceof Set ? [...expandedEquipKeys] : expandedEquipKeys || []
  const exNorm = new Set(
    rawEx.map((k) => String(k ?? '').trim()).filter(Boolean)
  )
  if (exNorm.size === 0) return { elements: [] }

  const equipmentIds = alertEquipmentHaystackIdsForGraph(alert, telemetryPoints)
  const resolved = resolveAlertEquipmentRows(equipmentIds, equipItems)
  const readingIdx = latestReadingsIndexForTelemetryChart(readingsRows)
  const readingIdxLoose = latestReadingsIndex(readingsRows || [])
  const telSeen = new Set()
  const edgeSeen = new Set()
  const elements = []

  const rowForExpandedEquipKey = (ek) => {
    const hit = resolved.find((p) => String(p.equipKey ?? '').trim() === ek)
    if (hit) return hit.row
    return findEquipmentCollRowByCenterKey(equipItems, ek)
  }

  for (const ekRaw of exNorm) {
    const ek = String(ekRaw ?? '').trim()
    if (!ek) continue
    const row = rowForExpandedEquipKey(ek)
    if (!row) continue
    const equipNodeId = `equip:alert:${ek}`
    const matchKeys = equipmentCollRowPointMatchKeys(row)

    for (const p of telemetryPoints || []) {
      // Must match {@link collectPointsForAlertEquipmentKeys} / {@link telemetryPointMatchesEquipmentCollRow} —
      // a narrow equipRefId/teq/source check dropped sensors that still link via `equipRef` vs `equipRefId`, etc.
      if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue

      const tid = telemetryGraphNodeId(p)
      const mongoId = p._id != null ? String(p._id) : ''
      const teq = telemetryEquipmentId(p)
      const matchedReading = readingForPoint(p, readingIdx) || readingForPoint(p, readingIdxLoose)
      const flow = inferPointFlow(p, matchedReading)
      const pointsTowardCenter = flow === 'return' || flow === 'terminalSupply'
      const edgeSource = pointsTowardCenter ? tid : equipNodeId
      const edgeTarget = pointsTowardCenter ? equipNodeId : tid

      if (!telSeen.has(tid)) {
        telSeen.add(tid)
        elements.push({
          group: 'nodes',
          data: {
            id: tid,
            label: telemetryNodeLabel(p),
            kind: 'telemetry',
            flow,
            telemetryMongoId: mongoId,
            equipmentLinkId: teq,
            parentEquipKey: ek,
          },
        })
      }

      const edgeDedupKey = `${edgeSource}|${edgeTarget}|${flow}`
      if (edgeSeen.has(edgeDedupKey)) continue
      edgeSeen.add(edgeDedupKey)
      elements.push({
        group: 'edges',
        data: {
          id: uniqueEdgeId(),
          source: edgeSource,
          target: edgeTarget,
          flow,
          label: pointEdgeLabelWithReading(p, matchedReading),
        },
      })
    }
  }

  return { elements }
}

/**
 * When `alert.points` is empty, allow a rule only if the spark’s `asset_ref` clearly targets the sensor
 * (same tokens as {@link telemetryPointAssetMatchKeys}) or the point id — not equipment-scoped–only history
 * that would paint every point on the asset.
 * When the alert has implicated points, {@link buildAlertCentricRuleSparkElements} skips this filter
 * and uses {@link ruleSparkRowsForTelemetryPoint} alone for candidates.
 */
function sparkRowTargetsPointForGraphOverlay(sp, pointRow) {
  if (!sp || !pointRow || typeof pointRow !== 'object') return false
  const n = normalizeLinkToken(sparkRowAssetRef(sp))
  if (!n) return false
  const keys = telemetryPointAssetMatchKeys(pointRow)
  if (keys.has(n)) return true
  const pid = normalizeLinkToken(pointRowId(pointRow))
  if (pid && n === pid) return true
  if (pointRow._id != null && n === normalizeLinkToken(String(pointRow._id))) return true
  return false
}

/** Best-effort instant for a spark (ruleSparkHis / collection row), for picking the newest duplicate. */
function ruleSparkRowEventTimeMs(sp) {
  if (!sp || typeof sp !== 'object') return 0
  const tsv = sp.ts?.val ?? sp.ts
  if (tsv) {
    const t = new Date(String(tsv)).getTime()
    if (!Number.isNaN(t)) return t
  }
  for (const k of ['_createdAt', 'createdAt', 'updatedAt', 'sparkDate']) {
    if (sp[k] != null) {
      const t = new Date(sp[k]).getTime()
      if (!Number.isNaN(t)) return t
    }
  }
  if (sp._id != null) {
    return String(sp._id)
      .split('')
      .reduce((h, c) => h + c.charCodeAt(0), 0)
  }
  return 0
}

/**
 * One logical "rule on this point" = same SkySpark `rule_ref`, else same display name
 * (merges many history rows for the same rule with identical labels).
 */
function ruleSparkGraphDedupGroupKey(sp) {
  const rrk = normalizeLinkToken(String(sparkRowRuleRef(sp) || ''))
  if (rrk) return `r|${rrk}`
  const lab = String(
    sparkRowRuleDis(sp) || ruleSparkGraphNodeLabel(sp) || ''
  )
    .trim()
    .toLowerCase()
  if (lab) {
    const n = normalizeLinkToken(lab)
    return `l|${n || lab.slice(0, 120)}`
  }
  if (sp._id != null) return `i|${String(sp._id)}`
  return `i|${normalizeLinkToken(String(sparkRowRuleRef(sp)))}|${normalizeLinkToken(String(sparkRowAssetRef(sp)))}|${ruleSparkRowEventTimeMs(sp)}`
}

/**
 * When several collection rows are the same rule+label, keep one: prefer the alert's `ruleRef` match,
 * then the most recent by timestamp.
 */
function pickSingleRuleSparkForGraph(sparks, preferredRuleRefKeys) {
  if (!sparks.length) return null
  if (sparks.length === 1) return sparks[0]
  const pref = preferredRuleRefMatchKeySet(preferredRuleRefKeys)
  const scored = sparks.map((sp) => {
    const rrk = normalizeLinkToken(String(sparkRowRuleRef(sp) || ''))
    const matchesAlertRule = rrk && pref.size > 0 && pref.has(rrk) ? 1 : 0
    return { sp, matchesAlertRule, t: ruleSparkRowEventTimeMs(sp) }
  })
  scored.sort((a, b) => b.matchesAlertRule - a.matchesAlertRule || b.t - a.t)
  return scored[0].sp
}

/**
 * SkySpark rule-spark nodes + edges: one orange rule node per deduplicated `rule_ref` (or name) per sensor.
 * Sparks are matched to sensors via {@link ruleSparkRowsForTelemetryPoint} (asset ref/dis vs point + parent equip).
 * If `alert.points` resolves, only those implicated sensors get rules. If the alert has no implicated set,
 * {@link sparkRowTargetsPointForGraphOverlay} requires the spark to target the specific point (avoids
 * equipment-only history applying to every sensor on the row).
 */
export function buildAlertCentricRuleSparkElements(
  alert,
  equipItems,
  telemetryPoints,
  ruleSparkRows,
  expandedEquipKeys,
  preferredRuleRefKeys
) {
  const alertId = canonicalBmsAlertId(alert)
  if (!alertId) return { elements: [] }

  const rawEx =
    expandedEquipKeys instanceof Set ? [...expandedEquipKeys] : expandedEquipKeys || []
  const exNorm = new Set(
    rawEx.map((k) => String(k ?? '').trim()).filter(Boolean)
  )
  if (exNorm.size === 0) return { elements: [] }

  const equipmentIds = alertEquipmentHaystackIdsForGraph(alert, telemetryPoints)
  const resolved = resolveAlertEquipmentRows(equipmentIds, equipItems)
  const baseSparks = Array.isArray(ruleSparkRows) ? ruleSparkRows : []
  const sparksForMatch = filterRuleSparkRowsByPreferredRuleRef(
    baseSparks,
    preferredRuleRefKeys
  )
  const implicatedTids = alertImplicatedTelemetryGraphNodeIds(alert, telemetryPoints)
  const onlyImplicatedPoints = implicatedTids.size > 0

  const nodeSeen = new Set()
  const elements = []

  const rowForExpandedEquipKey = (ek) => {
    const hit = resolved.find((p) => String(p.equipKey ?? '').trim() === ek)
    if (hit) return hit.row
    return findEquipmentCollRowByCenterKey(equipItems, ek)
  }

  for (const ekRaw of exNorm) {
    const ek = String(ekRaw ?? '').trim()
    if (!ek) continue
    const row = rowForExpandedEquipKey(ek)
    if (!row) continue
    const matchKeys = equipmentCollRowPointMatchKeys(row)

    for (const p of telemetryPoints || []) {
      if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue
      const tid = telemetryGraphNodeId(p)
      if (onlyImplicatedPoints && !implicatedTids.has(tid)) continue
      const sparks = ruleSparkRowsForTelemetryPoint(p, sparksForMatch, row)
      const candidates = []
      for (const sp of sparks) {
        if (!onlyImplicatedPoints && !sparkRowTargetsPointForGraphOverlay(sp, p)) continue
        candidates.push(sp)
      }
      const byGroup = new Map()
      for (const sp of candidates) {
        const gk = ruleSparkGraphDedupGroupKey(sp)
        if (!byGroup.has(gk)) byGroup.set(gk, [])
        byGroup.get(gk).push(sp)
      }
      for (const group of byGroup.values()) {
        const sp = pickSingleRuleSparkForGraph(group, preferredRuleRefKeys)
        if (!sp) continue
        const gk = ruleSparkGraphDedupGroupKey(sp)
        const rid = `ruleSpark:${ek}:grp:${normalizeLinkToken(gk) || 'x'}::${tid}`
        const rrk = normalizeLinkToken(String(sparkRowRuleRef(sp) || ''))
        if (!nodeSeen.has(rid)) {
          nodeSeen.add(rid)
          elements.push({
            group: 'nodes',
            data: {
              id: rid,
              label: ruleSparkGraphNodeLabel(sp),
              kind: 'ruleSpark',
              parentEquipKey: ek,
              anchorTelemetryId: tid,
              ruleRefKey: rrk,
            },
          })
        }
        elements.push({
          group: 'edges',
          data: {
            id: uniqueEdgeId(),
            source: rid,
            target: tid,
            edgeKind: 'ruleSpark',
          },
        })
      }
    }
  }

  return { elements }
}

function alertRuleDisFromAlertRow(alert) {
  if (!alert || typeof alert !== 'object') return 'Rule'
  const rr = alert.ruleRef ?? alert.meta?.ruleRef
  if (rr == null) return 'Rule'
  if (typeof rr === 'string') {
    const s = rr.trim()
    return s || 'Rule'
  }
  if (typeof rr === 'object') {
    const d = refDisplayOnly(rr)
    if (d) return d.length > 96 ? `${d.slice(0, 94)}…` : d
    const hk = haystackRefKey(rr)
    if (hk) return hk.length > 96 ? `${hk.slice(0, 94)}…` : hk
  }
  return 'Rule'
}

function pickFirstTelemetryAnchorForAlertRule(alert, equipItems, telemetryPoints, exNorm) {
  const equipmentIds = alertEquipmentHaystackIdsForGraph(alert, telemetryPoints)
  const resolved = resolveAlertEquipmentRows(equipmentIds, equipItems)

  const rowForExpandedEquipKey = (ek) => {
    const hit = resolved.find((p) => String(p.equipKey ?? '').trim() === ek)
    if (hit) return hit.row
    return findEquipmentCollRowByCenterKey(equipItems, ek)
  }

  const pointMatchesEquip = (p, ek) => {
    const row = rowForExpandedEquipKey(ek)
    if (!row) return false
    const matchKeys = equipmentCollRowPointMatchKeys(row)
    return telemetryPointMatchesEquipmentCollRow(p, matchKeys)
  }

  for (const p of alertImplicatedTelemetryPointRows(alert, telemetryPoints)) {
    for (const ek of exNorm) {
      const ekStr = String(ek ?? '').trim()
      if (!ekStr) continue
      if (pointMatchesEquip(p, ekStr)) {
        return { ek: ekStr, tid: telemetryGraphNodeId(p) }
      }
    }
  }

  for (const ekRaw of exNorm) {
    const ek = String(ekRaw ?? '').trim()
    if (!ek) continue
    const row = rowForExpandedEquipKey(ek)
    if (!row) continue
    const matchKeys = equipmentCollRowPointMatchKeys(row)
    for (const p of telemetryPoints || []) {
      if (!telemetryPointMatchesEquipmentCollRow(p, matchKeys)) continue
      return { ek, tid: telemetryGraphNodeId(p) }
    }
  }
  return null
}

/**
 * One orange `ruleSpark` node derived only from the alert’s `ruleRef` (no `bms_rule_sparks_coll` row).
 * Anchored to the first implicated sensor on expanded equipment when possible, else the first sensor on those rows.
 * Same `kind` / `ruleRefKey` as spark-built nodes so {@link graphOtherAlertsByRuleRef} and tap-to-link behaviour match.
 */
export function buildAlertCentricRuleNodeFromAlert(alert, equipItems, telemetryPoints, expandedEquipKeys) {
  const alertId = canonicalBmsAlertId(alert)
  const rrk = alertPrimaryRuleRefMatchKey(alert)
  if (!alertId || !rrk) return { elements: [] }

  const rawEx =
    expandedEquipKeys instanceof Set ? [...expandedEquipKeys] : expandedEquipKeys || []
  const exNorm = new Set(
    rawEx.map((k) => String(k ?? '').trim()).filter(Boolean)
  )
  if (exNorm.size === 0) return { elements: [] }

  const anchor = pickFirstTelemetryAnchorForAlertRule(alert, equipItems, telemetryPoints, exNorm)
  if (!anchor) return { elements: [] }

  const rid = `ruleSpark:alertRule:${alertId}::${anchor.tid}`
  const label = alertRuleDisFromAlertRow(alert)

  return {
    elements: [
      {
        group: 'nodes',
        data: {
          id: rid,
          label,
          kind: 'ruleSpark',
          parentEquipKey: anchor.ek,
          anchorTelemetryId: anchor.tid,
          ruleRefKey: rrk,
          alertDerivedRule: true,
        },
      },
      {
        group: 'edges',
        data: {
          id: uniqueEdgeId(),
          source: rid,
          target: anchor.tid,
          edgeKind: 'ruleSpark',
        },
      },
    ],
  }
}

/**
 * Merges spark-synced rule nodes with {@link buildAlertCentricRuleNodeFromAlert}: keeps one node per
 * `(parentEquipKey, anchorTelemetryId, ruleRefKey)`.
 */
export function mergeAlertCentricRuleSparkElementsDedup(sparkElements, alertDerivedElements) {
  const keyFromRuleNodeData = (d) =>
    `${String(d?.parentEquipKey ?? '')}|${String(d?.anchorTelemetryId ?? '')}|${String(d?.ruleRefKey ?? '')}`
  const covered = new Set()
  for (const e of sparkElements) {
    if (e.group === 'nodes' && e.data?.kind === 'ruleSpark') {
      covered.add(keyFromRuleNodeData(e.data))
    }
  }
  const extraNodes = []
  const extraIds = new Set()
  for (const e of alertDerivedElements) {
    if (e.group !== 'nodes' || e.data?.kind !== 'ruleSpark') continue
    const k = keyFromRuleNodeData(e.data)
    if (covered.has(k)) continue
    covered.add(k)
    extraNodes.push(e)
    if (e.data?.id != null) extraIds.add(String(e.data.id))
  }
  const extraEdges = []
  for (const e of alertDerivedElements) {
    if (e.group !== 'edges') continue
    const src = e.data?.source != null ? String(e.data.source) : ''
    if (src && extraIds.has(src)) extraEdges.push(e)
  }
  return [...sparkElements, ...extraNodes, ...extraEdges]
}

/**
 * Alert-centered graph: center = alert; equipment from `points`→equip refs or legacy `equipmentIds`;
 * telemetry/readings only for `expandedEquipKeys` (equipmentRowCenterKey), linked to each equipment node.
 */
export function buildAlertCentricKnowledgeGraph(
  alert,
  equipItems,
  telemetryPoints,
  readingsRows = [],
  expandedEquipKeys,
  extraEquipCenterKeys = []
) {
  const core = buildAlertCentricCoreElements(alert, equipItems, extraEquipCenterKeys, telemetryPoints)
  const tel = buildAlertCentricTelemetryElements(
    alert,
    equipItems,
    telemetryPoints,
    readingsRows,
    expandedEquipKeys
  )
  return { elements: [...core.elements, ...tel.elements] }
}
