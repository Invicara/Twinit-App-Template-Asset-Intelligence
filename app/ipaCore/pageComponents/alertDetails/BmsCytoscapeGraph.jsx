import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AppContext } from '@invicara/ipa-core/modules/IpaUtils'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import cytoscape from 'cytoscape'

import {
  alertEquipmentHaystackIdsForGraph,
  alertImplicatedTelemetryPointRows,
  alertSupportsAlertCentricGraph,
  buildAlertCentricCoreElements,
  buildAlertCentricRuleNodeFromAlert,
  buildAlertCentricRuleSparkElements,
  buildAlertCentricTelemetryElements,
  mergeAlertCentricRuleSparkElementsDedup,
  buildEquipmentCollRowKnowledgeGraph,
  alertPrimaryRuleRefMatchKey,
  canonicalBmsAlertId,
  collectAlertEquipmentReadingPanels,
  collectPointsForAlertEquipmentKeys,
  graphLinkedAlertNodeLabel,
  graphOtherAlertsByRuleRef,
  distinctEquipmentCollRowOptions,
  equipmentCollRowNavLabel,
  equipmentCollRowPointMatchKeys,
  findEquipmentCollRowByCenterKey,
  pickDefaultEquipmentCollRowKey,
  pointRowId,
  resolveAlertEquipmentRows,
  telemetryPointMatchesEquipmentCollRow,
} from '../../../services/bmsKnowledgeGraphModel'
import { loadBmsRuleSparksCollection } from '../../../services/bmsEquipmentData'
import { getAlerts } from '../utils/AIServices/AlertService'
import { navigateToKnowledgeGraph, persistSelectedAlert } from '../../../services/selectedAlertNavigation'
import AlertInfoCard from './AlertInfoCard'
import ReadingsInfoPanel from './ReadingsInfoPanel'

const defaultStylesheet = [
  {
    selector: 'node',
    style: {
      label: 'data(label)',
      'text-wrap': 'wrap',
      'text-max-width': '160px',
      'font-size': '11px',
      'background-color': '#90caf9',
      shape: 'roundrectangle',
      width: 'label',
      height: 'label',
      padding: '10px',
      'text-valign': 'center',
      'text-halign': 'center',
    },
  },
  {
    selector: 'node[kind = "center"]',
    style: {
      'background-color': '#42a5f5',
      'border-width': 4,
      'border-color': '#ff9800',
      color: '#fff',
    },
  },
  {
    selector: 'node[kind = "alert"]',
    style: {
      'background-color': '#6a1b9a',
      'border-width': 4,
      'border-color': '#ff9800',
      color: '#fff',
      // Above telemetry / rule / linked-alert nodes that are added later; otherwise their hits steal taps meant for the center.
      'z-index': 9999,
    },
  },
  {
    selector: 'node[kind = "collEquip"]',
    style: {
      'background-color': '#64b5f6',
      color: '#fff',
    },
  },
  {
    selector: 'node[kind = "telemetry"]',
    style: {
      'background-color': '#64b5f6',
      color: '#fff',
      shape: 'roundrectangle',
    },
  },
  {
    selector: 'node[kind = "telemetry"][flow = "supply"]',
    style: {
      'background-color': '#64b5f6',
      'border-width': 2,
      'border-color': '#1565c0',
      color: '#fff',
    },
  },
  {
    selector: 'node[kind = "telemetry"][flow = "terminalSupply"]',
    style: {
      'background-color': '#66bb6a',
      'border-width': 2,
      'border-color': '#2e7d32',
      color: '#fff',
    },
  },
  {
    selector: 'node[kind = "telemetry"][flow = "return"]',
    style: {
      'background-color': '#ef5350',
      'border-width': 2,
      'border-color': '#c62828',
      color: '#fff',
    },
  },
  {
    selector: 'node[kind = "telemetry"][flow = "exhaust"]',
    style: {
      'background-color': '#c8a600',
      'border-width': 2,
      'border-color': '#8d6e00',
      color: '#1b1b1b',
    },
  },
  {
    selector: 'node[kind = "ruleSpark"]',
    style: {
      'background-color': '#ff9800',
      'border-width': 2,
      'border-color': '#e65100',
      color: '#1a1a1a',
      /* Match default `node` text metrics so `width: label` / `height: label` minima align with collEquip/telemetry. */
      'font-size': '11px',
      'text-wrap': 'wrap',
      'text-max-width': '160px',
      padding: '10px',
      /* Cytoscape: floor when label is very short — align with a typical 2-line chip at 160px max text width + 10px pad. */
      'min-width': 180,
      'min-height': 68,
    },
  },
  {
    selector: 'node[kind = "ruleLinkedAlert"]',
    style: {
      'background-color': '#9c6cb0',
      'border-width': 2,
      'border-color': '#4a0072',
      color: '#fff',
      'font-size': '11px',
      'text-wrap': 'wrap',
      'text-max-width': '180px',
      padding: '10px',
      'min-width': 180,
      'min-height': 68,
      cursor: 'pointer',
    },
  },
  {
    selector: 'edge',
    style: {
      opacity: 1,
      'line-opacity': 1,
      width: 2,
      'line-color': '#78909c',
      'target-arrow-color': '#78909c',
      'target-arrow-shape': 'triangle',
      'curve-style': 'straight',
      label: 'data(label)',
      'font-size': '9px',
      color: '#455a64',
      'text-background-color': '#fff',
      'text-background-opacity': 0.85,
      'text-background-padding': '3px',
    },
  },
  {
    selector: 'edge[flow = "supply"]',
    style: {
      'line-color': '#42a5f5',
      'target-arrow-color': '#42a5f5',
    },
  },
  {
    selector: 'edge[flow = "terminalSupply"]',
    style: {
      'line-color': '#66bb6a',
      'target-arrow-color': '#66bb6a',
    },
  },
  {
    selector: 'edge[flow = "return"]',
    style: {
      'line-color': '#ef5350',
      'target-arrow-color': '#ef5350',
    },
  },
  {
    selector: 'edge[flow = "exhaust"]',
    style: {
      'line-color': '#c8a600',
      'target-arrow-color': '#c8a600',
    },
  },
  {
    selector: 'edge[edgeKind = "ruleSpark"]',
    style: {
      'line-color': '#f57c00',
      'target-arrow-color': '#f57c00',
      width: 2.5,
      label: '',
    },
  },
  {
    selector: 'edge[edgeKind = "ruleLinkedAlert"]',
    style: {
      'line-color': '#7b1fa2',
      'target-arrow-color': '#7b1fa2',
      width: 2,
      'line-style': 'dashed',
      'target-arrow-shape': 'triangle',
      label: '',
    },
  },
]

/** `linkedAlertId` on Cytoscape nodes is {@link canonicalBmsAlertId}; find the list row to open the same as All Alerts “Open Alert”. */
function findBmsAlertRowByLinkedId(linkedId, allAlerts) {
  const w = String(linkedId || '').trim()
  if (!w) return null
  for (const a of allAlerts || []) {
    if (!a || typeof a !== 'object') continue
    if (canonicalBmsAlertId(a) === w) return a
    if (a._id != null && String(a._id).trim() === w) return a
    if (a.id != null && String(a.id).trim() === w) return a
  }
  return null
}

/** Minimum graph radius for the equipment ring (px); grows with equipment count so rings stay separated. */
const ALERT_EQUIP_RING_BASE_R = 240
const ALERT_EQUIP_RING_PER_EQUIP = 40

/**
 * Telemetry satellites: local ring radius around each equipment hub (before outward bias).
 * For large sensor counts, radius also grows from {@link telemetryMinRingRadiusForSensorCount} so nodes stay spaced.
 */
const TELEMETRY_LOCAL_RING_BASE = 108
const TELEMETRY_LOCAL_RING_PER_POINT = 22
/** Upper bound on orbit radius (px); very large fan-outs may still approach this — graph zoom/fit still applies. */
const TELEMETRY_LOCAL_RING_MAX = 960

/**
 * Minimum straight-line gap between adjacent sensor nodes on the orbit (px).
 * Used to derive radius ≈ chord / (2·sin(π/m)) so 20+ nodes do not pile on top of each other.
 */
const TELEMETRY_ORBIT_MIN_NODE_CHORD_PX = 90

/**
 * For m sensors on a circle, minimum radius so neighbouring nodes are ~{@link TELEMETRY_ORBIT_MIN_NODE_CHORD_PX} apart (chord length).
 */
function telemetryMinRingRadiusForSensorCount(m) {
  if (m <= 1) return TELEMETRY_LOCAL_RING_BASE
  const sinHalf = Math.sin(Math.PI / m)
  if (sinHalf < 1e-6) return TELEMETRY_LOCAL_RING_MAX
  return TELEMETRY_ORBIT_MIN_NODE_CHORD_PX / (2 * sinHalf)
}

/** Shift the center of each telemetry mini-ring away from the graph origin so fans open outward, not over the alert. */
const TELEMETRY_RING_OUTWARD_BIAS_PX = 88

/**
 * Minimum desired gap (px) between the parent equipment node and any sensor on the local orbit (worst case:
 * sensor on the ring toward the alert). Orbit radius r must satisfy r ≥ outwardBias + this so |r − outwardBias|
 * along the radial is not tiny when m is small.
 */
const TELEMETRY_MIN_CLEAR_EQUIP_TO_SENSOR_PX = 118

/**
 * Minimum straight-line distance (px) from the **equipment** node to sensors that sit to the **sides**
 * (perpendicular to alert→equipment). For hub offset `o` and orbit radius `r`, side distance ≈ √(o² + r²);
 * this sets a floor on `r` so side nodes extend far enough from the parent.
 */
const TELEMETRY_MIN_DISTANCE_SIDE_SENSOR_FROM_EQUIP_PX = 278

/**
 * Minimum hub→sensor orbit radius (px) from radial clearance, side clearance, and an absolute floor.
 * Side constraint: r ≥ √(sideMin² − outwardBias²) when sideMin > outwardBias.
 */
function telemetryMinOrbitRadiusFloorPx() {
  const ow = TELEMETRY_RING_OUTWARD_BIAS_PX
  const radialFloor = Math.max(172, ow + TELEMETRY_MIN_CLEAR_EQUIP_TO_SENSOR_PX)
  const sideMin = TELEMETRY_MIN_DISTANCE_SIDE_SENSOR_FROM_EQUIP_PX
  const sideNeed =
    sideMin > ow ? Math.sqrt(Math.max(0, sideMin * sideMin - ow * ow)) : radialFloor
  return Math.max(radialFloor, sideNeed)
}

/** Orbit radius (px) for m sensors — same as used in {@link expandTelemetryDefsWithPositions}. */
function telemetryOrbitRadiusPx(m) {
  const linearR = TELEMETRY_LOCAL_RING_BASE + m * TELEMETRY_LOCAL_RING_PER_POINT
  const spacingR = telemetryMinRingRadiusForSensorCount(m)
  const floorR = telemetryMinOrbitRadiusFloorPx()
  return Math.min(TELEMETRY_LOCAL_RING_MAX, Math.max(floorR, linearR, spacingR))
}

/** After placement, nudge any sensor closer than this to the alert origin radially outward (px). */
const TELEMETRY_MIN_RADIUS_FROM_ALERT = 195

/**
 * Rule nodes sit on a second ring from each sensor: distance from sensor ≈ (scale × hub–sensor orbit) + add,
 * fan {@link telemetrySensorWorldAnglesRad} is centered on **hub→sensor** (outward from equipment), not alert→equip.
 */
const TELEMETRY_RULE_OUTWARD_SCALE = 1.14
/** Floor (px) on that radius so a single rule still clears the sensor node. */
const TELEMETRY_RULE_OUTWARD_MIN_PX = 112
/** Extra push (px) so short orbits still place rules past the sensor cluster. */
const RULE_SPARK_OUTWARD_ADD_PX = 36
/**
 * Minimum chord (px) between adjacent orange rule nodes on a sensor-local ring. Same idea as
 * {@link TELEMETRY_ORBIT_MIN_NODE_CHORD_PX}; radius grows for large n so 10+ rules do not overlap.
 */
const RULE_SPARK_ORBIT_MIN_NODE_CHORD_PX = 92
/** When any sensor has this many (or more) rules, also push the equipment from the alert a bit. */
const RULE_FAN_EXTEND_EQUIP_MIN_COUNT = 8
/** Cap on extra hub→rule distance (px) so layout stays within zoom. */
const RULE_SPARK_OUTWARD_MAX_PX = 780
/**
 * Purple ring: same **orbit function** as equipment↔sensors {@link telemetryOrbitRadiusPx} (by count nA), scaled
 * by {@link RULE_LINKED_ALERT_EQUIP_SENSOR_ORBIT_TAU}. When nA &gt; {@link RULE_LINKED_SPREAD_2X_AFTER_N} use
 * {@link RULE_LINKED_SPREAD_MANY}× core, cap, and chord for overlap control. Same fan as
 * {@link telemetrySensorWorldAnglesRad}.
 */
const RULE_LINKED_ALERT_EQUIP_SENSOR_ORBIT_TAU = 0.29
const RULE_LINKED_ALERT_FAN_MAX_FRAC_R_ORBIT = 0.48
/** nA &gt; this: fan uses {@link RULE_LINKED_SPREAD_MANY} × core (replaces a flat 2× to keep links shorter). */
const RULE_LINKED_SPREAD_2X_AFTER_N = 3
const RULE_LINKED_SPREAD_MANY = 1.8
const RULE_LINKED_CHORD_PX = 90
const RULE_LINKED_CHORD_PX_DENSE = 135
/**
 * Inclusive band [11, 15]: wider purple fan + shorter sensor→rule leg. Outside this band, counts &gt; 10 use the
 * original shorten/cap layout again (see {@link RULE_LINKED_EDGE_SHORTEN_AFTER_N}).
 */
const RULE_LINKED_MID_BAND_ALERT_LO = 11
const RULE_LINKED_MID_BAND_ALERT_HI = 15
/** Extra minimum chord (px) per linked alert above 10 while in {@link RULE_LINKED_MID_BAND_ALERT_LO}..HI. */
const RULE_LINKED_MANY_ALERTS_CHORD_PER_EXTRA = 12
const RULE_LINKED_MANY_ALERTS_CHORD_CAP = 268
/** Fraction of radius slack above chord floor to keep in the mid band (11–15 alerts). */
const RULE_LINKED_MANY_ALERTS_SLACK_FRAC = 0.92
/** When nA exceeds this (and outside 11–15 mid band), original chord shrink + slack trim apply. */
const RULE_LINKED_EDGE_SHORTEN_AFTER_N = 10
const RULE_LINKED_EDGE_EXCESS_FRAC_PAST_10 = 0.42
const RULE_LINKED_CHORD_FRAC_WHEN_SHORTEN = 0.8
/** In 11–15 mid band: reduce sensor→rule push by this per alert over 10 (px). */
const RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_PER_EXTRA_ALERT = 15
/** Portion of fan radius folded into push reduction so the sensor↔rule leg does not grow with fan size. */
const RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_FAN_FRAC = 0.3
const RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_MAX = 220
const RULE_LINKED_SENSOR_RULE_PUSH_BASE_PX = 32
const RULE_LINKED_SENSOR_RULE_PUSH_OVER_FAN = 0.95
const RULE_LINKED_SENSOR_RULE_PUSH_RORBIT = 0.1
/** Default cap on sensor→rule push (px). */
const RULE_LINKED_SENSOR_RULE_PUSH_MAX_PX = 420
/**
 * Higher cap when many linked alerts — base push often already hits {@link RULE_LINKED_SENSOR_RULE_PUSH_MAX_PX};
 * extra leg length must not be clipped away.
 */
const RULE_LINKED_SENSOR_RULE_PUSH_MAX_PX_LARGE_FAN = 640
/** When linked alert count exceeds this, add extra sensor→rule leg length so large fans clear telemetry nodes. */
const RULE_LINKED_SENSOR_RULE_LONG_LEG_AFTER_N = 20
/** Extra push (px) per linked alert above {@link RULE_LINKED_SENSOR_RULE_LONG_LEG_AFTER_N} (capped). */
const RULE_LINKED_SENSOR_RULE_PUSH_EXTRA_PX_PER_ALERT_PAST_20 = 16
const RULE_LINKED_SENSOR_RULE_PUSH_EXTRA_MAX_PAST_20 = 380
/** Skew the rule fan a few degrees off the pure hub→sensor ray (radians, ~20°). */
const RULE_SPARK_DIAGONAL_OFFSET_RAD = (20 * Math.PI) / 180

/**
 * Center angle (rad) for orange rule nodes: **outward from the equipment mini-ring** along hub → sensor
 * (plus a small diagonal offset) so the fan opens into open space, not back over the hub / alert.
 */
function ruleSparkFanOutwardAngleRad(sensor, hub, alertToEquipThetaU) {
  if (hub && Number.isFinite(hub.x) && Number.isFinite(hub.y)) {
    const drx = sensor.x - hub.x
    const dry = sensor.y - hub.y
    const len = Math.hypot(drx, dry)
    if (len > 1e-6) {
      return Math.atan2(dry, drx) + RULE_SPARK_DIAGONAL_OFFSET_RAD
    }
  }
  const t =
    Number.isFinite(alertToEquipThetaU) && alertToEquipThetaU != null
      ? alertToEquipThetaU
      : Math.atan2(sensor.y, sensor.x)
  return t + RULE_SPARK_DIAGONAL_OFFSET_RAD
}

/**
 * When sensors are expanded, equipment must sit at least this far from the alert (origin) so the sensor ring
 * (hub ± orbit radius) stays outside the alert node; lengthens the alert→equipment edge.
 */
const EXPANDED_EQUIP_EXTRA_CLEARANCE_PX = 52

/**
 * Only lengthen the alert→equipment edge (push equipment outward) when at least this many sensors are open;
 * smaller fan-outs keep the default ring distance.
 */
const EXPANDED_EQUIP_EXTEND_EDGE_MIN_SENSOR_COUNT = 10

function minEquipmentDistanceFromAlertForExpandedOrbit(m) {
  if (m < 1) return 0
  const r = telemetryOrbitRadiusPx(m)
  return (
    TELEMETRY_MIN_RADIUS_FROM_ALERT +
    r -
    TELEMETRY_RING_OUTWARD_BIAS_PX +
    EXPANDED_EQUIP_EXTRA_CLEARANCE_PX
  )
}

function snapshotAlertEquipmentDefaultPositions(cy) {
  const next = {}
  cy.nodes().forEach((node) => {
    if (node.data('kind') !== 'collEquip') return
    const ek = node.data('equipKey')
    if (ek == null || !String(ek).trim()) return
    next[String(ek).trim()] = { ...node.position() }
  })
  return next
}

function restoreAlertEquipmentPositionsFromSnapshot(cy, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return
  cy.nodes().forEach((node) => {
    if (node.data('kind') !== 'collEquip') return
    const ek = node.data('equipKey')
    if (ek == null) return
    const pos = snapshot[String(ek).trim()]
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) node.position(pos)
  })
}

const ALERT_GRAPH_FIT_PADDING = 44

/** Alert at origin, equipment on a ring — core positions stay fixed when telemetry is toggled. */
function assignAlertRadialPreset(elements, centerId) {
  const nodes = elements.filter((e) => e.group === 'nodes')
  const equipNodes = nodes.filter((e) => e.data?.kind === 'collEquip')
  const n = equipNodes.length
  const R = Math.max(ALERT_EQUIP_RING_BASE_R, 165 + n * ALERT_EQUIP_RING_PER_EQUIP)
  const posById = new Map()
  posById.set(centerId, { x: 0, y: 0 })
  equipNodes.forEach((e, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1)
    posById.set(e.data.id, { x: R * Math.cos(ang), y: R * Math.sin(ang) })
  })
  return elements.map((el) => {
    if (el.group === 'edges') {
      const d = el.data || {}
      return {
        group: 'edges',
        data: {
          ...d,
          id: d.id != null ? String(d.id) : d.id,
          source: d.source != null ? String(d.source) : d.source,
          target: d.target != null ? String(d.target) : d.target,
        },
      }
    }
    if (el.group !== 'nodes') return el
    const p = posById.get(el.data.id)
    if (!p) return { group: 'nodes', data: { ...el.data } }
    return { group: 'nodes', data: { ...el.data }, position: p }
  })
}

/**
 * For few sensors, lay them on a **forward semicircle** (bisector = away from alert) so edges do not aim back
 * at the centre. For more sensors, use a full circle **rotated** so φ=0 is outward from the alert.
 */
const TELEMETRY_FAN_SEMICIRCLE_MAX_M = 6
const TELEMETRY_FAN_SEMICIRCLE_INSET_RAD = 0.07

/**
 * World angles (radians) for sensor j=0..m-1: hub + r*(cos(w), sin(w)). `thetaU` = atan2(equipment) from origin.
 */
function telemetrySensorWorldAnglesRad(thetaU, m) {
  if (m <= 0) return []
  if (m === 1) return [thetaU]
  if (m <= TELEMETRY_FAN_SEMICIRCLE_MAX_M) {
    const inset = TELEMETRY_FAN_SEMICIRCLE_INSET_RAD
    const lo = -Math.PI / 2 + inset
    const hi = Math.PI / 2 - inset
    const span = hi - lo
    const out = []
    for (let j = 0; j < m; j += 1) {
      const phi = lo + (span * j) / Math.max(m - 1, 1)
      out.push(thetaU + phi)
    }
    return out
  }
  const out = []
  for (let j = 0; j < m; j += 1) {
    const phi = -Math.PI / 2 + (j * 2 * Math.PI) / m
    out.push(thetaU + phi)
  }
  return out
}

/**
 * For n points on a ring using the same angle fan as {@link telemetrySensorWorldAnglesRad},
 * return minimum radius so adjacent nodes are at least `chordPx` apart.
 */
function minOrbitRadiusForNodeChord(n, chordPx, capPx) {
  if (n <= 1) return 0
  if (n <= TELEMETRY_FAN_SEMICIRCLE_MAX_M) {
    const inset = TELEMETRY_FAN_SEMICIRCLE_INSET_RAD
    const lo = -Math.PI / 2 + inset
    const hi = Math.PI / 2 - inset
    const span = hi - lo
    const step = span / Math.max(n - 1, 1)
    const sinHalf = Math.sin(step / 2)
    if (sinHalf < 1e-6) return capPx
    return Math.min(capPx, chordPx / (2 * sinHalf))
  }
  const sinHalf = Math.sin(Math.PI / n)
  if (sinHalf < 1e-6) return capPx
  return Math.min(capPx, chordPx / (2 * sinHalf))
}

function minRuleRingRadiusFromSensorForCount(n) {
  return minOrbitRadiusForNodeChord(
    n,
    RULE_SPARK_ORBIT_MIN_NODE_CHORD_PX,
    RULE_SPARK_OUTWARD_MAX_PX
  )
}

/**
 * If any sensor on this equipment has a large rule fan, push the equipment a bit from the alert so
 * the longer hub→rule edges and inward-aiming rule nodes stay off the center.
 */
function extraMinAlertDistForRuleFanPx(rMax) {
  if (rMax < RULE_FAN_EXTEND_EQUIP_MIN_COUNT) return 0
  const dNeed = minRuleRingRadiusFromSensorForCount(rMax)
  const grow = Math.max(0, dNeed - TELEMETRY_RULE_OUTWARD_MIN_PX)
  if (grow <= 0) return 0
  return Math.min(400, 28 + grow * 0.4)
}

/**
 * Orbit offset (px) for purple `ruleLinkedAlert` nodes: τ core; nA &gt; {@link RULE_LINKED_SPREAD_2X_AFTER_N} →
 * {@link RULE_LINKED_SPREAD_MANY}× core. For **11–15** linked alerts only, chord and slack grow (clearer fan);
 * for **16+**, layout matches the original “shorten past 10” behavior.
 */
function ruleLinkedAlertFanRadiusPx(nA, rOrbitRefPx) {
  const r0 = Math.max(
    TELEMETRY_LOCAL_RING_BASE,
    Number.isFinite(rOrbitRefPx) && rOrbitRefPx > 0 ? rOrbitRefPx : TELEMETRY_LOCAL_RING_BASE
  )
  if (nA < 1) {
    return r0 * RULE_LINKED_ALERT_FAN_MAX_FRAC_R_ORBIT * 0.35
  }
  const m = nA
  const many = m > RULE_LINKED_SPREAD_2X_AFTER_N
  const midBand = m >= RULE_LINKED_MID_BAND_ALERT_LO && m <= RULE_LINKED_MID_BAND_ALERT_HI
  const upperCap = many
    ? Math.min(
        TELEMETRY_LOCAL_RING_MAX * (midBand ? 0.92 : 0.9),
        r0 * 0.5 + m * (midBand ? 24 : 22)
      )
    : r0 * RULE_LINKED_ALERT_FAN_MAX_FRAC_R_ORBIT
  const scaledOrbit = telemetryOrbitRadiusPx(m) * RULE_LINKED_ALERT_EQUIP_SENSOR_ORBIT_TAU
  if (m <= 1) {
    return Math.max(48, Math.min(upperCap, scaledOrbit * 0.88, r0 * 0.3))
  }
  const baseChord = many ? RULE_LINKED_CHORD_PX_DENSE : RULE_LINKED_CHORD_PX
  let chord = Math.min(220, baseChord + Math.max(0, m - 5) * 4 + (many ? m * 1.5 : 0))
  if (midBand) {
    chord += (m - RULE_LINKED_EDGE_SHORTEN_AFTER_N) * RULE_LINKED_MANY_ALERTS_CHORD_PER_EXTRA
    chord = Math.min(RULE_LINKED_MANY_ALERTS_CHORD_CAP, chord)
  } else if (m > RULE_LINKED_EDGE_SHORTEN_AFTER_N) {
    chord *= RULE_LINKED_CHORD_FRAC_WHEN_SHORTEN
  }
  const dChord = minOrbitRadiusForNodeChord(
    m,
    chord,
    many ? Math.max(upperCap, midBand ? 480 : 440) : upperCap
  )
  const rFloor = dChord > 0 ? dChord : 0
  const coreTau = Math.max(48, r0 * 0.16, scaledOrbit)
  const wide = many ? coreTau * RULE_LINKED_SPREAD_MANY : coreTau
  const rBase = Math.max(rFloor, Math.min(upperCap, wide))
  if (midBand) {
    const extra = rBase - rFloor
    return rFloor + extra * RULE_LINKED_MANY_ALERTS_SLACK_FRAC
  }
  if (m > RULE_LINKED_EDGE_SHORTEN_AFTER_N) {
    const extra = rBase - rFloor
    return rFloor + extra * RULE_LINKED_EDGE_EXCESS_FRAC_PAST_10
  }
  return rBase
}

function expandTelemetryDefsWithPositions(cy, telemetryElements) {
  const nodeDefs = telemetryElements.filter((e) => e.group === 'nodes')
  const edgeDefs = telemetryElements.filter((e) => e.group === 'edges')
  const telNodeDefs = nodeDefs.filter((el) => el.data?.kind === 'telemetry')
  const ruleNodeDefs = nodeDefs.filter((el) => el.data?.kind === 'ruleSpark')
  const byEquip = new Map()
  for (const el of telNodeDefs) {
    const k = el.data?.parentEquipKey
    if (k == null) continue
    const key = String(k)
    if (!byEquip.has(key)) byEquip.set(key, [])
    byEquip.get(key).push(el)
  }
  const byRuleAnchor = new Map()
  for (const el of ruleNodeDefs) {
    const aid = el.data?.anchorTelemetryId
    if (aid == null) continue
    const a = String(aid)
    if (!byRuleAnchor.has(a)) byRuleAnchor.set(a, [])
    byRuleAnchor.get(a).push(el)
  }
  for (const [, rlist] of byRuleAnchor) {
    rlist.sort((a, b) => String(a.data?.id ?? '').localeCompare(String(b.data?.id ?? '')))
  }
  const maxRuleFanByEquip = new Map()
  for (const rlist of byRuleAnchor.values()) {
    const c = rlist.length
    for (const el of rlist) {
      const pek = el.data?.parentEquipKey
      if (pek == null) continue
      const ek = String(pek)
      if (c > (maxRuleFanByEquip.get(ek) || 0)) maxRuleFanByEquip.set(ek, c)
    }
  }
  const placed = []
  const posByTelemetryId = new Map()
  /** Per equipment: mini-ring center, alert→equip angle basis (same as sensor fan), and sensor count. */
  const equipTelemetryLayoutByKey = new Map()
  for (const [equipKey, list] of byEquip) {
    const eqNode = cy.getElementById(`equip:alert:${equipKey}`)
    let base = { x: 0, y: 0 }
    if (eqNode.nonempty()) base = eqNode.position()
    const m = list.length
    const r = telemetryOrbitRadiusPx(m)
    const rMax = maxRuleFanByEquip.get(equipKey) || 0
    const bySensors =
      m >= EXPANDED_EQUIP_EXTEND_EDGE_MIN_SENSOR_COUNT
        ? minEquipmentDistanceFromAlertForExpandedOrbit(m)
        : 0
    const byRuleFan =
      rMax >= RULE_FAN_EXTEND_EQUIP_MIN_COUNT
        ? TELEMETRY_MIN_RADIUS_FROM_ALERT + extraMinAlertDistForRuleFanPx(rMax)
        : 0
    const minEqDist = Math.max(bySensors, byRuleFan)
    let dist = Math.hypot(base.x, base.y)
    if (minEqDist > 0 && dist > 1e-6 && dist < minEqDist) {
      const s = minEqDist / dist
      base = { x: base.x * s, y: base.y * s }
      if (eqNode.nonempty()) eqNode.position(base)
      dist = minEqDist
    }
    let hub = { ...base }
    if (dist > 1e-6) {
      const ux = base.x / dist
      const uy = base.y / dist
      hub = {
        x: base.x + ux * TELEMETRY_RING_OUTWARD_BIAS_PX,
        y: base.y + uy * TELEMETRY_RING_OUTWARD_BIAS_PX,
      }
    }
    const thetaU =
      dist > 1e-6 ? Math.atan2(base.y, base.x) : Math.atan2(hub.y, hub.x) || 0
    equipTelemetryLayoutByKey.set(equipKey, { hub: { ...hub }, thetaU, m })
    const worldAngles = telemetrySensorWorldAnglesRad(thetaU, m)
    list.forEach((el, j) => {
      const world = worldAngles[j] ?? thetaU
      let x = hub.x + r * Math.cos(world)
      let y = hub.y + r * Math.sin(world)
      let d0 = Math.hypot(x, y)
      if (d0 <= 1e-6) {
        x = TELEMETRY_MIN_RADIUS_FROM_ALERT
        y = 0
      } else if (d0 < TELEMETRY_MIN_RADIUS_FROM_ALERT) {
        const s = TELEMETRY_MIN_RADIUS_FROM_ALERT / d0
        x *= s
        y *= s
      }
      const tid = el.data?.id != null ? String(el.data.id) : ''
      if (tid) posByTelemetryId.set(tid, { x, y })
      placed.push({
        group: 'nodes',
        data: { ...el.data },
        position: { x, y },
      })
    })
  }

  for (const [anchorId, rlist] of byRuleAnchor) {
    const sensor = posByTelemetryId.get(String(anchorId))
    if (!sensor) continue
    const n = rlist.length
    if (n === 0) continue
    const el0 = rlist[0]
    const ek = el0?.data?.parentEquipKey
    const layout = ek != null ? equipTelemetryLayoutByKey.get(String(ek)) : null
    const mSensors = layout?.m != null && layout.m >= 1 ? layout.m : 1
    const rOrbit = telemetryOrbitRadiusPx(mSensors)
    const dBase = Math.max(
      TELEMETRY_RULE_OUTWARD_MIN_PX,
      rOrbit * TELEMETRY_RULE_OUTWARD_SCALE + RULE_SPARK_OUTWARD_ADD_PX
    )
    const dChord = minRuleRingRadiusFromSensorForCount(n)
    const d = Math.min(RULE_SPARK_OUTWARD_MAX_PX, Math.max(dBase, dChord))
    const thetaU0 =
      layout?.thetaU != null && Number.isFinite(layout.thetaU)
        ? layout.thetaU
        : Math.atan2(sensor.y, sensor.x)
    const hub = layout?.hub
    const thetaForRules = ruleSparkFanOutwardAngleRad(sensor, hub, thetaU0)
    const worldAngles = telemetrySensorWorldAnglesRad(thetaForRules, n)
    rlist.forEach((el, idx) => {
      const w = worldAngles[idx] ?? thetaForRules
      const x = sensor.x + d * Math.cos(w)
      const y = sensor.y + d * Math.sin(w)
      placed.push({
        group: 'nodes',
        data: { ...el.data },
        position: { x, y },
      })
    })
  }

  return [...placed, ...edgeDefs.map((e) => ({ group: 'edges', data: { ...e.data } }))]
}

/**
 * Cytoscape add payload: other bms_alerts (same `ruleRef` as the spark) in a fan from the selected rule node.
 * Fan: same {@link telemetryOrbitRadiusPx}-style spacing as equipment↔sensors, scaled. Sensor→rule is pushed out
 * by about one fan “orbit” (plus a margin) so that leg is longer only while linked alerts are visible; when
 * {@link RULE_LINKED_SENSOR_RULE_LONG_LEG_AFTER_N} linked alerts, extra push keeps the fan off telemetry nodes.
 */
function buildRuleLinkedGraphAddPayload(cy, ruleNodeId, otherAlerts) {
  if (!otherAlerts?.length) return []
  const ruleN = cy.getElementById(String(ruleNodeId))
  if (ruleN.empty() || !ruleN.isNode()) return []
  const nA = otherAlerts.length
  const parentEk = String(ruleN.data('parentEquipKey') ?? '')
  let mSensors = 0
  cy.nodes().forEach((node) => {
    if (!node.isNode()) return
    if (node.data('kind') !== 'telemetry') return
    if (String(node.data('parentEquipKey') ?? '') !== parentEk) return
    mSensors += 1
  })
  mSensors = Math.max(1, mSensors)
  const rOrbit = telemetryOrbitRadiusPx(mSensors)
  const fanR = ruleLinkedAlertFanRadiusPx(nA, rOrbit)
  let pos = { ...ruleN.position() }
  const tid = String(ruleN.data('anchorTelemetryId') ?? '')
  const sensEl = tid ? cy.getElementById(tid) : null
  if (sensEl && !sensEl.empty() && nA > 0) {
    const sens = sensEl.position()
    const dx = pos.x - sens.x
    const dy = pos.y - sens.y
    const len0 = Math.hypot(dx, dy)
      if (len0 > 1e-3) {
      const largeLinkedFan = nA > RULE_LINKED_SENSOR_RULE_LONG_LEG_AFTER_N
      const pushCap = largeLinkedFan
        ? RULE_LINKED_SENSOR_RULE_PUSH_MAX_PX_LARGE_FAN
        : RULE_LINKED_SENSOR_RULE_PUSH_MAX_PX
      let push = Math.min(
        pushCap,
        RULE_LINKED_SENSOR_RULE_PUSH_BASE_PX +
          RULE_LINKED_SENSOR_RULE_PUSH_OVER_FAN * fanR +
          RULE_LINKED_SENSOR_RULE_PUSH_RORBIT * rOrbit
      )
      const midBand =
        nA >= RULE_LINKED_MID_BAND_ALERT_LO && nA <= RULE_LINKED_MID_BAND_ALERT_HI
      if (midBand) {
        const over = nA - RULE_LINKED_EDGE_SHORTEN_AFTER_N
        const reduce = Math.min(
          RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_MAX,
          over * RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_PER_EXTRA_ALERT +
            fanR * RULE_LINKED_SENSOR_RULE_PUSH_REDUCE_FAN_FRAC
        )
        push = Math.max(RULE_LINKED_SENSOR_RULE_PUSH_BASE_PX, push - reduce)
      }
      if (largeLinkedFan) {
        const over = nA - RULE_LINKED_SENSOR_RULE_LONG_LEG_AFTER_N
        push += Math.min(
          RULE_LINKED_SENSOR_RULE_PUSH_EXTRA_MAX_PAST_20,
          over * RULE_LINKED_SENSOR_RULE_PUSH_EXTRA_PX_PER_ALERT_PAST_20
        )
        push = Math.min(pushCap, push)
      }
      const t = 1 + push / len0
      pos = { x: sens.x + dx * t, y: sens.y + dy * t }
      ruleN.position(pos)
    }
  }
  const baseA = Math.atan2(pos.y, pos.x) + (18 * Math.PI) / 180
  const angles = telemetrySensorWorldAnglesRad(baseA, nA)
  const pre = String(ruleNodeId).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64)
  const out = []
  for (let i = 0; i < nA; i += 1) {
    const a = otherAlerts[i]
    const w = angles[i] ?? baseA
    const x = pos.x + fanR * Math.cos(w)
    const y = pos.y + fanR * Math.sin(w)
    const aid = canonicalBmsAlertId(a)
    if (!aid) continue
    const idSuffix = String(aid).replace(/[|:+]+/g, '_')
    const nodId = `rlink_${pre}_${i}_${idSuffix}`
    out.push(
      { group: 'nodes', data: { id: nodId, kind: 'ruleLinkedAlert', label: graphLinkedAlertNodeLabel(a), linkedAlertId: aid }, position: { x, y } },
      {
        group: 'edges',
        data: {
          id: `e_rl_${pre.slice(0, 24)}_${i}_${idSuffix.slice(0, 40)}`,
          source: String(ruleNodeId),
          target: nodId,
          edgeKind: 'ruleLinkedAlert',
        },
      }
    )
  }
  return out
}

function fitAlertKnowledgeView(cy, padding = ALERT_GRAPH_FIT_PADDING) {
  if (!cy.elements().length) return
  cy.resize()
  cy.fit(cy.elements(), padding)
}

const cyInteractionDefaults = {
  userPanningEnabled: true,
  userZoomingEnabled: true,
  boxSelectionEnabled: true,
  autoungrabify: false,
  autounselectify: false,
}

export default function BmsCytoscapeGraph({
  equipItems = [],
  pointItems = [],
  readingItems = [],
  /** Optional max height (px) for the graph box; omit so it grows to match the alert column. */
  height,
  onCenterContextChange = null,
  /** Fired when the user selects or clears a telemetry point node (`pointItems` row or `null`). Second arg: parent equipment row for rule-spark matching when the point omits equipRef. */
  onTelemetryPointSelected = null,
  /** Rendered above “Selected sensor (telemetry)” (e.g. trend chart panel). */
  telemetryInsightSlot = null,
  /** First horizontal tile in the readings strip (e.g. Knowledge Graph open tickets for the alert). */
  readingsStripPrefixSlot = null,
  /** Refresh open-tickets strip after Create Ticket from Alert info (or dialog) succeeds. */
  onTicketSaved = null,
  /** When set with `points` (or legacy `equipmentIds`), graph centers on the alert; click equipment to toggle sensors/readings. */
  selectedAlert = null,
  /** True while targeted telemetry readings for the graph context are still loading (hides stale edge/panel values). */
  readingsLoading = false,
}) {
  const [ruleSparkRows, setRuleSparkRows] = useState([])
  const preferredRuleRefKeys = useMemo(() => {
    const k = alertPrimaryRuleRefMatchKey(selectedAlert)
    return k ? [k] : []
  }, [selectedAlert])
  const containerRef = useRef(null)
  const cyRef = useRef(null)
  /** Default collEquip positions on the alert ring (before expanding sensors). Reset each telemetry layout pass. */
  const alertEquipDefaultPosByKeyRef = useRef({})
  const equipItemsRef = useRef(equipItems)
  const pointItemsRef = useRef(pointItems)
  const readingItemsRef = useRef(readingItems)
  equipItemsRef.current = equipItems
  pointItemsRef.current = pointItems
  readingItemsRef.current = readingItems
  const selectedAlertRef = useRef(selectedAlert)
  selectedAlertRef.current = selectedAlert
  const alertModeRef = useRef(false)
  const pointsByMongoIdRef = useRef(new Map())
  const toggleAlertEquipmentDetailRef = useRef(() => {})
  const onTelemetryPointSelectedRef = useRef(null)
  onTelemetryPointSelectedRef.current = onTelemetryPointSelected
  const onRuleSparkTapForLinksRef = useRef(() => {})
  const clearRuleGraphLinksRef = useRef(() => {})
  const [centerKey, setCenterKey] = useState('')
  const centerKeyRef = useRef(centerKey)
  centerKeyRef.current = centerKey
  const [layoutTick, setLayoutTick] = useState(0)
  const [, setTelemetryDetail] = useState(null)
  /** Full `bms_alert_coll` list (same source as All Alerts) for “other alerts on this rule” links. */
  const [allPlatformAlerts, setAllPlatformAlerts] = useState([])
  /** When set, graph shows {@link ruleLinkedAlert} nodes from the selected {@link ruleSpark} node. */
  const [ruleGraphLink, setRuleGraphLink] = useState(null)
  const [alertNodeDialogOpen, setAlertNodeDialogOpen] = useState(false)
  /** When set, the summary dialog uses this alert row; when null, uses page `selectedAlert` (e.g. center node). */
  const [summaryAlertOverride, setSummaryAlertOverride] = useState(null)
  const openAlertSummaryRef = useRef((_row) => {})
  const [expandedAlertEquipKeys, setExpandedAlertEquipKeys] = useState(() => new Set())
  /** Equipment center keys chosen from the full collection (not on the alert) — linked to the alert on the graph for testing. */
  const [attachedAlertTestEquipKeys, setAttachedAlertTestEquipKeys] = useState(() => new Set())
  const attachedAlertTestEquipKeysRef = useRef(attachedAlertTestEquipKeys)
  attachedAlertTestEquipKeysRef.current = attachedAlertTestEquipKeys
  const selectedAlertIdRefForAttach = useRef('')
  const appCtx = useContext(AppContext)
  const allPlatformAlertsRef = useRef(allPlatformAlerts)
  allPlatformAlertsRef.current = allPlatformAlerts
  const routerForNavRef = useRef(null)
  routerForNavRef.current = appCtx?.router

  openAlertSummaryRef.current = (row) => {
    setSummaryAlertOverride(row)
    setAlertNodeDialogOpen(true)
  }

  const closeAlertNodeDialog = useCallback(() => {
    setAlertNodeDialogOpen(false)
    setSummaryAlertOverride(null)
  }, [])

  const goToKnowledgeGraphForSelectedAlert = useCallback(() => {
    const target = summaryAlertOverride ?? selectedAlert
    if (target) persistSelectedAlert(target)
    navigateToKnowledgeGraph(routerForNavRef.current)
    setAlertNodeDialogOpen(false)
    setSummaryAlertOverride(null)
  }, [summaryAlertOverride, selectedAlert])

  const alertMode = useMemo(() => alertSupportsAlertCentricGraph(selectedAlert), [selectedAlert])
  alertModeRef.current = alertMode

  const selectedAlertCanonicalId = canonicalBmsAlertId(selectedAlert)

  const implicatedPointRowsForAlert = useMemo(
    () => alertImplicatedTelemetryPointRows(selectedAlert, pointItems),
    [selectedAlert, pointItems]
  )

  const summaryForDialog = useMemo(
    () => summaryAlertOverride ?? selectedAlert,
    [summaryAlertOverride, selectedAlert]
  )

  const dialogSummaryImplicated = useMemo(
    () => alertImplicatedTelemetryPointRows(summaryForDialog, pointItems),
    [summaryForDialog, pointItems]
  )

  const dialogSummaryEquipKeys = useMemo(() => {
    if (!summaryForDialog || !alertSupportsAlertCentricGraph(summaryForDialog)) return []
    const ids = alertEquipmentHaystackIdsForGraph(summaryForDialog, pointItems)
    return resolveAlertEquipmentRows(ids, equipItems).map((p) => p.equipKey)
  }, [summaryForDialog, pointItems, equipItems])

  const dialogReadingsPanels = useMemo(() => {
    if (!dialogSummaryEquipKeys.length) return []
    return collectAlertEquipmentReadingPanels(dialogSummaryEquipKeys, equipItems, pointItems, readingItems)
  }, [dialogSummaryEquipKeys, equipItems, pointItems, readingItems])

  const dialogReadingsSkeletonSpecs = useMemo(() => {
    if (!dialogSummaryEquipKeys.length) return []
    return dialogSummaryEquipKeys.map((ek) => {
      const row = findEquipmentCollRowByCenterKey(equipItems, ek)
      return { key: String(ek), cardTitle: row ? equipmentCollRowNavLabel(row) : String(ek) }
    })
  }, [dialogSummaryEquipKeys, equipItems])

  const alertEquipKeyList = useMemo(() => {
    if (!alertMode) return []
    const ids = alertEquipmentHaystackIdsForGraph(selectedAlert, pointItems)
    return resolveAlertEquipmentRows(ids, equipItems).map((p) => p.equipKey)
  }, [alertMode, selectedAlert, equipItems, pointItems])

  const alertEquipKeySet = useMemo(() => {
    if (!alertEquipKeyList.length) return null
    return new Set(alertEquipKeyList)
  }, [alertEquipKeyList])

  const alertEquipmentIdsSig = useMemo(
    () => alertEquipmentHaystackIdsForGraph(selectedAlert, pointItems).join('|'),
    [selectedAlert, pointItems]
  )

  const equipmentRowOptions = useMemo(() => {
    const all = distinctEquipmentCollRowOptions(equipItems)
    if (!alertEquipKeySet || alertEquipKeySet.size === 0) return all
    const onAlert = []
    const rest = []
    for (const o of all) {
      (alertEquipKeySet.has(o.value) ? onAlert : rest).push(o)
    }
    return [...onAlert, ...rest]
  }, [equipItems, alertEquipKeySet])

  const alertGraphDataEquipKeys = useMemo(() => {
    if (!alertMode) return []
    const s = new Set(alertEquipKeyList)
    for (const k of attachedAlertTestEquipKeys) {
      const ek = String(k || '').trim()
      if (ek) s.add(ek)
    }
    return [...s]
  }, [alertMode, alertEquipKeyList, attachedAlertTestEquipKeys])

  /**
   * Must match nodes `buildAlertCentricCoreElements` creates: resolved + test equip keys, and Haystack ids for
   * unresolved (orphan) equipment. Used so {@link expandedAlertEquipKeys} cannot reference a previous alert’s
   * equipment before `useEffect` clears it (avoids edges to missing `equip:alert:*` after navigating via a rule-linked node).
   */
  const validGraphEquipKeySet = useMemo(() => {
    if (!alertMode) return new Set()
    const s = new Set(
      (alertGraphDataEquipKeys || []).map((k) => String(k || '').trim()).filter(Boolean)
    )
    const wanted = alertEquipmentHaystackIdsForGraph(selectedAlert, pointItems)
    const resolvedRows = resolveAlertEquipmentRows(wanted, equipItems)
    for (const hid of wanted) {
      const hidStr = String(hid || '').trim()
      if (!hidStr) continue
      const pair = resolvedRows.find((p) => p.haystackId === hidStr)
      if (!pair) s.add(hidStr)
    }
    return s
  }, [alertMode, alertGraphDataEquipKeys, selectedAlert, pointItems, equipItems])

  const expandedAlertEquipKeysForGraph = useMemo(() => {
    if (!alertMode) return new Set()
    const out = new Set()
    for (const k of expandedAlertEquipKeys) {
      const ek = String(k || '').trim()
      if (ek && validGraphEquipKeySet.has(ek)) out.add(ek)
    }
    return out
  }, [alertMode, expandedAlertEquipKeys, validGraphEquipKeySet])

  const attachedAlertTestEquipSig = useMemo(
    () =>
      [...attachedAlertTestEquipKeys]
        .map((k) => String(k || '').trim())
        .filter(Boolean)
        .sort()
        .join('\u001e'),
    [attachedAlertTestEquipKeys]
  )

  const pointsByMongoId = useMemo(() => {
    const m = new Map()
    for (const p of pointItems) {
      if (p?._id != null) m.set(String(p._id), p)
    }
    return m
  }, [pointItems])
  pointsByMongoIdRef.current = pointsByMongoId

  useLayoutEffect(() => {
    setExpandedAlertEquipKeys(new Set())
    setAttachedAlertTestEquipKeys(new Set())
  }, [selectedAlertCanonicalId])

  useEffect(() => {
    if (!equipmentRowOptions.length) return
    setCenterKey((prev) => {
      if (alertEquipKeyList.length) {
        if (prev && equipmentRowOptions.some((o) => o.value === prev)) return prev
        return alertEquipKeyList[0]
      }
      if (prev && equipmentRowOptions.some((o) => o.value === prev)) return prev
      return pickDefaultEquipmentCollRowKey(equipItems)
    })
  }, [equipItems, equipmentRowOptions, alertEquipKeyList])

  /**
   * When the user focuses equipment (dropdown or graph) that is not on the alert payload, link it to the alert for testing.
   * Skip the first run after an alert change so we do not use a stale centerKey before sync.
   */
  useEffect(() => {
    if (selectedAlertIdRefForAttach.current !== selectedAlertCanonicalId) {
      selectedAlertIdRefForAttach.current = selectedAlertCanonicalId
      return
    }
    if (!alertMode) return
    const ck = String(centerKey || '').trim()
    if (!ck) return
    if (alertEquipKeySet?.has(ck)) return
    setAttachedAlertTestEquipKeys((prev) => {
      if (prev.has(ck)) return prev
      const next = new Set(prev)
      next.add(ck)
      return next
    })
  }, [selectedAlertCanonicalId, alertMode, centerKey, alertEquipKeySet])

  /** Reset in-graph telemetry detail when equipment focus changes; line chart selection stays until another sensor or background tap. */
  useEffect(() => {
    setTelemetryDetail(null)
  }, [centerKey])

  const toggleAlertEquipmentDetail = useCallback((equipKey) => {
    const k = String(equipKey || '').trim()
    if (!k) return
    setExpandedAlertEquipKeys((prev) => {
      const n = new Set(prev)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
  }, [])
  toggleAlertEquipmentDetailRef.current = toggleAlertEquipmentDetail

  const expandedEquipSig = useMemo(
    () =>
      [...expandedAlertEquipKeysForGraph]
        .map((k) => String(k || '').trim())
        .filter(Boolean)
        .sort()
        .join('\u001e'),
    [expandedAlertEquipKeysForGraph]
  )

  const equipLen = equipItems?.length ?? 0
  const pointsLen = pointItems?.length ?? 0
  const readingsLen = readingItems?.length ?? 0

  /** Primitive — avoids remounting Cytoscape when parent passes a new array reference with the same data. */
  const alertCyBootKey = useMemo(() => {
    if (!alertMode || !selectedAlertCanonicalId) return ''
    const label = String(
      selectedAlert?.meta?.dis || selectedAlert?.title || selectedAlert?.name || ''
    ).trim()
    return `${selectedAlertCanonicalId}\u001f${alertEquipmentIdsSig}\u001f${equipLen}\u001f${label}\u001f${attachedAlertTestEquipSig}`
  }, [
    alertMode,
    selectedAlertCanonicalId,
    alertEquipmentIdsSig,
    equipLen,
    attachedAlertTestEquipSig,
    selectedAlert?.meta?.dis,
    selectedAlert?.title,
    selectedAlert?.name,
  ])

  const equipmentCyBootKey = useMemo(() => {
    if (alertMode) return ''
    return `${String(centerKey || '').trim()}\u001f${equipLen}\u001f${pointsLen}\u001f${readingsLen}`
  }, [alertMode, centerKey, equipLen, pointsLen, readingsLen])

  /** When set/cleared, telemetry relayout runs so the rule’s position resets after linked-alert nudge. */
  const ruleGraphLayoutSig = useMemo(
    () =>
      !ruleGraphLink
        ? ''
        : `${String(ruleGraphLink.ruleNodeId || '')}\u001f${String(ruleGraphLink.ruleRefKey || '')}`,
    [ruleGraphLink]
  )

  const ruleSparksGraphSig = useMemo(
    () =>
      `${(ruleSparkRows || []).length}\u001f${(preferredRuleRefKeys || []).join('\u001e')}`,
    [ruleSparkRows, preferredRuleRefKeys]
  )

  const telemetrySyncKey = useMemo(
    () =>
      `${selectedAlertCanonicalId}\u001f${alertEquipmentIdsSig}\u001f${expandedEquipSig}\u001f${equipLen}\u001f${pointsLen}\u001f${readingsLen}\u001f${ruleGraphLayoutSig}\u001f${ruleSparksGraphSig}`,
    [
      selectedAlertCanonicalId,
      alertEquipmentIdsSig,
      expandedEquipSig,
      equipLen,
      pointsLen,
      readingsLen,
      ruleGraphLayoutSig,
      ruleSparksGraphSig,
    ]
  )

  const attachCyInteractions = useCallback((cy) => {
    cy.on('tap', 'node', (evt) => {
      const n = evt.target
      const idStr = n != null && typeof n.id === 'function' ? String(n.id()) : ''
      const kind = n.data('kind')
      const isAlertCenterNode =
        kind === 'alert' || (n.data('role') === 'center' && idStr.startsWith('alert:'))
      if (alertModeRef.current && isAlertCenterNode) {
        evt.stopPropagation?.()
        clearRuleGraphLinksRef.current?.()
        setTelemetryDetail(null)
        onTelemetryPointSelectedRef.current?.(null, null)
        openAlertSummaryRef.current(null)
        return
      }
      const linked = n.data('alertLinked')
      const alertLinked =
        linked === true || linked === 'true' || linked === 1 || String(linked).toLowerCase() === 'true'
      if (alertModeRef.current && kind === 'collEquip' && alertLinked) {
        clearRuleGraphLinksRef.current?.()
        const ek = n.data('equipKey')
        if (ek != null && String(ek).trim()) {
          const keyStr = String(ek).trim()
          toggleAlertEquipmentDetailRef.current(keyStr)
          setCenterKey(keyStr)
        }
        setTelemetryDetail(null)
        return
      }
      if (kind === 'ruleLinkedAlert') {
        evt.stopPropagation?.()
        setTelemetryDetail(null)
        const linkedId = n.data('linkedAlertId')
        const row = findBmsAlertRowByLinkedId(linkedId, allPlatformAlertsRef.current)
        if (row) openAlertSummaryRef.current(row)
        return
      }
      if (kind === 'ruleSpark') {
        setTelemetryDetail(null)
        onRuleSparkTapForLinksRef.current(n)
        return
      }
      if (kind === 'telemetry') {
        clearRuleGraphLinksRef.current?.()
        const mid = n.data('telemetryMongoId')
        const row = mid ? pointsByMongoIdRef.current.get(String(mid)) : null
        setTelemetryDetail(row ?? null)
        const parentEk = n.data('parentEquipKey')
        const ck = String(centerKeyRef.current || '').trim()
        const equipKeyForRules = parentEk != null && String(parentEk).trim() ? String(parentEk).trim() : ck
        const equipmentRowForRules = equipKeyForRules
          ? findEquipmentCollRowByCenterKey(equipItemsRef.current, equipKeyForRules)
          : null
        onTelemetryPointSelectedRef.current?.(row ?? null, equipmentRowForRules ?? null)
        return
      }
      setTelemetryDetail(null)
    })

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        clearRuleGraphLinksRef.current?.()
        setTelemetryDetail(null)
        onTelemetryPointSelectedRef.current?.(null, null)
      }
    })
  }, [])

  useEffect(() => {
    onRuleSparkTapForLinksRef.current = (n) => {
      const id = n.id()
      const k = String(n.data('ruleRefKey') ?? '')
      setRuleGraphLink((prev) => (prev && prev.ruleNodeId === id ? null : { ruleNodeId: id, ruleRefKey: k }))
    }
    clearRuleGraphLinksRef.current = () => setRuleGraphLink(null)
  }, [])

  useEffect(() => {
    if (!alertMode) {
      setAllPlatformAlerts([])
      setRuleGraphLink(null)
      return undefined
    }
    let c = true
    getAlerts()
      .then((raw) => {
        if (c) setAllPlatformAlerts(Array.isArray(raw) ? raw : [])
      })
      .catch(() => {
        if (c) setAllPlatformAlerts([])
      })
    return () => {
      c = false
    }
  }, [alertMode])

  useEffect(() => {
    if (!alertMode || !appCtx) {
      setRuleSparkRows([])
      return undefined
    }
    let cancelled = false
    loadBmsRuleSparksCollection(appCtx, 2000)
      .then((res) => {
        if (cancelled) return
        setRuleSparkRows(Array.isArray(res?.items) ? res.items : [])
      })
      .catch(() => {
        if (!cancelled) setRuleSparkRows([])
      })
    return () => {
      cancelled = true
    }
  }, [alertMode, appCtx])

  useLayoutEffect(() => {
    if (!alertMode || !alertCyBootKey) return undefined
    const dom = containerRef.current
    if (!dom) return undefined

    const sa = selectedAlertRef.current
    const preset = assignAlertRadialPreset(
      buildAlertCentricCoreElements(
        sa,
        equipItemsRef.current,
        [...attachedAlertTestEquipKeysRef.current],
        pointItemsRef.current
      ).elements,
      `alert:${canonicalBmsAlertId(sa)}`
    )
    if (!preset.length) return undefined

    const cy = cytoscape({
      container: dom,
      elements: preset,
      style: defaultStylesheet,
      layout: { name: 'preset' },
      renderer: { name: 'canvas' },
      wheelSensitivity: 0.35,
      minZoom: 0.15,
      maxZoom: 4,
      ...cyInteractionDefaults,
    })

    attachCyInteractions(cy)
    cyRef.current = cy

    const applyLayoutAndFit = () => {
      cy.resize()
      cy.layout({ name: 'preset', animate: false }).run()
      cy.nodes().unlock()
      cy.nodes().grabify()
      fitAlertKnowledgeView(cy)
      alertEquipDefaultPosByKeyRef.current = snapshotAlertEquipmentDefaultPositions(cy)
    }

    applyLayoutAndFit()
    requestAnimationFrame(() => {
      requestAnimationFrame(applyLayoutAndFit)
    })

    const ro = new ResizeObserver(() => {
      fitAlertKnowledgeView(cy)
    })
    ro.observe(dom)

    const onWinResize = () => {
      if (!cy.destroyed()) applyLayoutAndFit()
    }
    window.addEventListener('resize', onWinResize)

    return () => {
      window.removeEventListener('resize', onWinResize)
      ro.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [alertMode, alertCyBootKey, attachCyInteractions])

  useLayoutEffect(() => {
    if (!alertMode) return
    const cy = cyRef.current
    const sa = selectedAlertRef.current
    if (!cy || cy.destroyed() || !sa) return
    const tel = buildAlertCentricTelemetryElements(
      sa,
      equipItemsRef.current,
      pointItemsRef.current,
      readingItemsRef.current,
      expandedAlertEquipKeysForGraph
    ).elements
    const ruleSp = mergeAlertCentricRuleSparkElementsDedup(
      buildAlertCentricRuleSparkElements(
        sa,
        equipItemsRef.current,
        pointItemsRef.current,
        ruleSparkRows,
        expandedAlertEquipKeysForGraph,
        preferredRuleRefKeys
      ).elements,
      buildAlertCentricRuleNodeFromAlert(
        sa,
        equipItemsRef.current,
        pointItemsRef.current,
        expandedAlertEquipKeysForGraph
      ).elements
    )
    const telAndRules = [...tel, ...ruleSp]
    cy.batch(() => {
      cy.nodes().filter((ele) => {
        const k = ele.data('kind')
        return k === 'telemetry' || k === 'ruleSpark' || k === 'ruleLinkedAlert'
      }).remove()
      restoreAlertEquipmentPositionsFromSnapshot(cy, alertEquipDefaultPosByKeyRef.current)
      const toAdd = expandTelemetryDefsWithPositions(cy, telAndRules)
      if (toAdd.length) cy.add(toAdd)
    })
    cy.nodes().unlock()
    cy.nodes().grabify()
    fitAlertKnowledgeView(cy)
  }, [alertMode, telemetrySyncKey, attachCyInteractions])

  useLayoutEffect(() => {
    if (!alertMode) return
    const cy = cyRef.current
    if (!cy || cy.destroyed()) return
    const sa = selectedAlertRef.current
    if (!sa) return

    cy.batch(() => {
      cy.nodes().filter((n) => n.data('kind') === 'ruleLinkedAlert').remove()
    })

    if (!ruleGraphLink) {
      return
    }

    const { ruleNodeId, ruleRefKey } = ruleGraphLink
    if (cy.getElementById(String(ruleNodeId)).empty()) {
      setRuleGraphLink(null)
      return
    }

    const others = graphOtherAlertsByRuleRef(
      ruleRefKey,
      allPlatformAlerts,
      sa
    )
    if (!others.length) {
      fitAlertKnowledgeView(cy)
      return
    }
    cy.batch(() => {
      const toAdd = buildRuleLinkedGraphAddPayload(cy, ruleNodeId, others)
      if (toAdd.length) cy.add(toAdd)
    })
    cy.nodes().unlock()
    cy.nodes().grabify()
    fitAlertKnowledgeView(cy)
  }, [alertMode, ruleGraphLink, allPlatformAlerts, selectedAlertCanonicalId, telemetrySyncKey, attachCyInteractions])

  useLayoutEffect(() => {
    if (alertMode || !equipmentCyBootKey) return undefined
    const dom = containerRef.current
    if (!dom) return undefined

    const elements = buildEquipmentCollRowKnowledgeGraph(
      centerKey,
      equipItemsRef.current,
      pointItemsRef.current,
      readingItemsRef.current
    ).elements
    if (!elements.length) return undefined

    const cy = cytoscape({
      container: dom,
      elements,
      style: defaultStylesheet,
      layout: { name: 'cose', animate: false, randomize: false },
      renderer: { name: 'canvas' },
      wheelSensitivity: 0.35,
      minZoom: 0.15,
      maxZoom: 4,
      ...cyInteractionDefaults,
    })

    attachCyInteractions(cy)
    cyRef.current = cy
    const fit = () => {
      cy.resize()
      cy.layout({ name: 'cose', animate: false, randomize: false }).run()
      cy.nodes().unlock()
      cy.nodes().grabify()
      cy.fit(undefined, 48)
    }
    requestAnimationFrame(fit)

    const ro = new ResizeObserver(() => {
      if (!cy.destroyed()) {
        cy.resize()
        cy.fit(undefined, 48)
      }
    })
    ro.observe(dom)

    const onWinResize = () => {
      if (!cy.destroyed()) {
        cy.resize()
        cy.fit(undefined, 48)
      }
    }
    window.addEventListener('resize', onWinResize)

    return () => {
      window.removeEventListener('resize', onWinResize)
      ro.disconnect()
      cy.destroy()
      cyRef.current = null
    }
  }, [alertMode, equipmentCyBootKey, centerKey, attachCyInteractions])

  useEffect(() => {
    if (!cyRef.current || layoutTick === 0) return
    const cy = cyRef.current
    if (alertMode) {
      fitAlertKnowledgeView(cy)
      return
    }
    cy.layout({ name: 'cose', animate: true, randomize: false }).run()
    cy.fit(undefined, 48)
  }, [layoutTick, alertMode, selectedAlertCanonicalId])

  const onReflow = useCallback(() => {
    setLayoutTick((t) => t + 1)
  }, [])

  const selectedEquipRow = useMemo(
    () => findEquipmentCollRowByCenterKey(equipItems, centerKey),
    [equipItems, centerKey]
  )

  const pointMatchKeys = useMemo(
    () => equipmentCollRowPointMatchKeys(selectedEquipRow),
    [selectedEquipRow]
  )

  const matchedPoints = useMemo(() => {
    return (pointItems || []).filter((p) => telemetryPointMatchesEquipmentCollRow(p, pointMatchKeys))
  }, [pointItems, pointMatchKeys])

  const matchedPointsForReadings = useMemo(() => {
    if (!alertMode) return matchedPoints
    if (expandedAlertEquipKeysForGraph.size === 0) return []
    const seen = new Set()
    const out = []
    for (const ek of expandedAlertEquipKeysForGraph) {
      const row = findEquipmentCollRowByCenterKey(equipItems, ek)
      if (!row) continue
      const keys = equipmentCollRowPointMatchKeys(row)
      for (const p of pointItems || []) {
        if (!telemetryPointMatchesEquipmentCollRow(p, keys)) continue
        const id = p?._id != null ? String(p._id).trim() : ''
        if (id) {
          if (seen.has(id)) continue
          seen.add(id)
        }
        out.push(p)
      }
    }
    return out
  }, [alertMode, expandedAlertEquipKeysForGraph, equipItems, pointItems, matchedPoints])

  /**
   * Alert mode: all sensors on alert-linked (and test-attached) equipment — independent of expand/collapse so
   * opening/closing telemetry rings does not re-trigger readings fetches. Non-alert: selected equipment row only.
   */
  const alertWideSourcePoints = useMemo(() => {
    if (!alertMode || !alertGraphDataEquipKeys.length) return null
    return collectPointsForAlertEquipmentKeys(alertGraphDataEquipKeys, equipItems, pointItems)
  }, [alertMode, alertGraphDataEquipKeys, equipItems, pointItems])

  const sourcePointsForReadingFetch =
    alertWideSourcePoints !== null ? alertWideSourcePoints : matchedPointsForReadings

  const centerReadingsFetchPayload = useMemo(() => {
    const points = sourcePointsForReadingFetch || []
    const pointIds = []
    const pointSourceIds = []
    for (const p of points) {
      const pid = p?._id != null ? String(p._id).trim() : ''
      if (pid) pointIds.push(pid)
      const src = p?._sourceId != null ? String(p._sourceId).trim() : ''
      if (src) pointSourceIds.push(src)
      const hayId = pointRowId(p)
      if (hayId) pointSourceIds.push(hayId)
    }
    const sigIds = [...new Set(pointIds)].sort().join('\u001f')
    const sigSrc = [...new Set(pointSourceIds)].sort().join('\u001f')
    return {
      sig: `${sigIds}\u001e${sigSrc}`,
      pointIds,
      pointSourceIds,
    }
  }, [sourcePointsForReadingFetch])

  const awaitingGraphReadings =
    readingsLoading && sourcePointsForReadingFetch.length > 0

  const alertReadingsPanelSkeletonSpecs = useMemo(() => {
    if (!alertMode || !alertGraphDataEquipKeys.length) return []
    return alertGraphDataEquipKeys.map((ek) => {
      const row = findEquipmentCollRowByCenterKey(equipItems, ek)
      return {
        key: String(ek),
        cardTitle: row ? equipmentCollRowNavLabel(row) : String(ek),
      }
    })
  }, [alertMode, alertGraphDataEquipKeys, equipItems])

  const useReadingsSkeletons =
    readingsLoading && alertReadingsPanelSkeletonSpecs.length > 0

  useEffect(() => {
    if (typeof onCenterContextChange !== 'function') return
    onCenterContextChange({
      centerKey,
      pointIds: centerReadingsFetchPayload.pointIds,
      pointSourceIds: centerReadingsFetchPayload.pointSourceIds,
    })
    // `centerReadingsFetchPayload` identity only changes when point id / source id *sets* change — not when
    // expanding/collapsing rings or changing equipment focus (alert mode uses the full alert equipment point set).
  }, [centerReadingsFetchPayload, onCenterContextChange])

  const alertReadingsPanels = useMemo(() => {
    if (!alertMode || !alertGraphDataEquipKeys.length) return []
    return collectAlertEquipmentReadingPanels(alertGraphDataEquipKeys, equipItems, pointItems, readingItems)
  }, [alertMode, alertGraphDataEquipKeys, equipItems, pointItems, readingItems])

  const mergedReadingsPanels = useMemo(
    () => (useReadingsSkeletons ? alertReadingsPanelSkeletonSpecs : alertReadingsPanels),
    [useReadingsSkeletons, alertReadingsPanelSkeletonSpecs, alertReadingsPanels]
  )

  const graphMaxHeightPx =
    typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : null

  /** Same width for alert column, first reading column, and fixed-width reading cards. */
  const alertInfoWidthVar = 'var(--alert-info-width)'
  const layoutRootStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    width: '100%',
    flex: 1,
    minHeight: 0,
    '--alert-info-width': 'clamp(220px, 26vw, 320px)',
  }
  const alertColumnStyle = {
    flex: `0 0 ${alertInfoWidthVar}`,
    minWidth: 200,
    maxWidth: '100%',
    alignSelf: 'stretch',
    display: 'flex',
    flexDirection: 'column',
  }
  /** Grid cell for cytoscape: fills row height so the graph matches the alert column’s bottom edge. */
  const graphColumnStyle = {
    minWidth: 0,
    minHeight: 0,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    alignSelf: 'stretch',
    gap: 0,
  }
  const topBandGridStyle = {
    display: 'grid',
    gridTemplateColumns: `minmax(0, ${alertInfoWidthVar}) minmax(0, 1fr)`,
    columnGap: '1rem',
    alignItems: 'stretch',
    width: '100%',
    minHeight: 0,
  }

  const readingsStripFlexStyle = {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
    gap: 'clamp(0.45rem, 1vw, 0.75rem)',
    overflowX: 'auto',
    overflowY: 'visible',
    paddingBottom: 2,
    WebkitOverflowScrolling: 'touch',
    width: '100%',
    minWidth: 0,
  }

  const readingPanelWrapStyle = {
    flex: `0 0 ${alertInfoWidthVar}`,
    minWidth: 200,
  }

  return (
    <div
      style={{
        marginTop: '0.5rem',
        width: '100%',
        overflowX: 'auto',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={layoutRootStyle}>
        {/* Top band: grid row height = max(alert card, graph min); graph column stretches to match alert bottom. */}
        <div style={topBandGridStyle}>
          <div
            style={{
              ...alertColumnStyle,
              gap: 'clamp(0.45rem, 1vw, 0.75rem)',
            }}
          >
            <AlertInfoCard
              selectedAlert={selectedAlert}
              implicatedPointRows={implicatedPointRowsForAlert}
              onTicketSaved={onTicketSaved}
            />
          </div>
          <div style={graphColumnStyle}>
            {/* Equipment dropdown + help text above graph — hidden (centerKey still driven by graph clicks / effects)
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem' }}>
              <label style={{ fontSize: 14 }}>
                {alertMode ? (
                  'Equipment (focus from alert): '
                ) : (
                  <>
                    Equipment (<code>bms_equip_coll</code> row):{' '}
                  </>
                )}
                <select
                  value={centerKey}
                  onChange={(e) => setCenterKey(e.target.value)}
                  style={{ minWidth: 280, marginLeft: 8 }}
                >
                  {equipmentRowOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {alertMode && (
              <p style={{ margin: '0 0 0.65rem', fontSize: 13, color: '#555', maxWidth: 720 }}>
                Graph centers on the selected alert. The dropdown lists every <code>bms_equip_coll</code> row (alert
                equipment first); choosing one that is not on the alert links it to the alert for testing sensors and
                readings. Click an <strong>equipment</strong> node to show or hide its telemetry. The dropdown follows
                the node you last clicked.
              </p>
            )}
            */}

            <div
              style={{
                position: 'relative',
                width: '100%',
                flex: 1,
                minHeight: 320,
                height: '100%',
                maxHeight: graphMaxHeightPx != null ? `${graphMaxHeightPx}px` : undefined,
                border: '1px solid #ddd',
                borderRadius: 0,
                background: '#fff',
                touchAction: 'none',
                display: 'flex',
                flexDirection: 'column',
                boxSizing: 'border-box',
              }}
            >
              <div
                ref={containerRef}
                style={{
                  width: '100%',
                  flex: 1,
                  minHeight: 0,
                  height: '100%',
                  position: 'relative',
                  touchAction: 'none',
                  pointerEvents: awaitingGraphReadings ? 'none' : 'auto',
                }}
              />
              {awaitingGraphReadings ? (
                <Box
                  sx={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 1.5,
                    backgroundColor: 'rgba(255, 255, 255, 0.78)',
                    borderRadius: 0,
                    zIndex: 2,
                    pointerEvents: 'none',
                  }}
                >
                  <CircularProgress size={40} thickness={4} sx={{ color: '#c71784' }} />
                  <Typography sx={{ m: 0, fontSize: 13, color: '#616161', textAlign: 'center', px: 2 }}>
                    Retrieving recent readings
                  </Typography>
                </Box>
              ) : null}
            </div>
          </div>
        </div>

        {/* No chart/insight slot: full-width readings strip under the top band. */}
        {!telemetryInsightSlot && (mergedReadingsPanels.length > 0 || readingsStripPrefixSlot) ? (
          <div style={{ minWidth: 0, width: '100%', ...readingsStripFlexStyle }}>
            {readingsStripPrefixSlot ? (
              <div style={readingPanelWrapStyle}>{readingsStripPrefixSlot}</div>
            ) : null}
            {mergedReadingsPanels.map((spec) => (
              <div key={spec.key} style={readingPanelWrapStyle}>
                <ReadingsInfoPanel
                  title={spec.cardTitle}
                  rows={useReadingsSkeletons && !spec.ignoreReadingsSkeleton ? [] : spec.rows}
                  loading={useReadingsSkeletons && !spec.ignoreReadingsSkeleton}
                />
              </div>
            ))}
          </div>
        ) : null}

        {/* Insight only (no reading cards): align with graph column. */}
        {telemetryInsightSlot && !useReadingsSkeletons && mergedReadingsPanels.length === 0 ? (
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', width: '100%' }}>
            <div style={{ ...alertColumnStyle, flexShrink: 0 }} aria-hidden />
            {readingsStripPrefixSlot ? (
              <div style={{ ...readingPanelWrapStyle, flexShrink: 0 }}>{readingsStripPrefixSlot}</div>
            ) : null}
            <div style={{ flex: '1 1 320px', minWidth: 0, maxWidth: '100%' }}>{telemetryInsightSlot}</div>
          </div>
        ) : null}

        {/* Insight + readings: left column = first card + overflow strip (same band as chart, left of line graph); right = insight + second card. */}
        {telemetryInsightSlot && mergedReadingsPanels.length > 0 ? (
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', width: '100%' }}>
            <div
              style={{
                ...alertColumnStyle,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                minWidth: 0,
              }}
            >
              {readingsStripPrefixSlot ? (
                <div style={{ width: '100%', minWidth: 0 }}>{readingsStripPrefixSlot}</div>
              ) : null}
              <div style={{ width: '100%', minWidth: 0 }}>
                <ReadingsInfoPanel
                  title={mergedReadingsPanels[0].cardTitle}
                  rows={
                    useReadingsSkeletons && !mergedReadingsPanels[0].ignoreReadingsSkeleton
                      ? []
                      : mergedReadingsPanels[0].rows
                  }
                  loading={useReadingsSkeletons && !mergedReadingsPanels[0].ignoreReadingsSkeleton}
                />
              </div>
              {mergedReadingsPanels.length > 2 ? (
                <div style={{ ...readingsStripFlexStyle, width: '100%' }}>
                  {mergedReadingsPanels.slice(2).map((spec) => (
                    <div key={spec.key} style={readingPanelWrapStyle}>
                      <ReadingsInfoPanel
                        title={spec.cardTitle}
                        rows={useReadingsSkeletons && !spec.ignoreReadingsSkeleton ? [] : spec.rows}
                        loading={useReadingsSkeletons && !spec.ignoreReadingsSkeleton}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <div
              style={{
                flex: '1 1 320px',
                minWidth: 0,
                display: 'flex',
                flexWrap: 'nowrap',
                alignItems: 'flex-start',
                gap: 'clamp(0.65rem, 1.2vw, 1rem)',
                overflowX: 'auto',
                overflowY: 'visible',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              <div style={{ flex: '2 1 280px', minWidth: 0, maxWidth: '100%' }}>{telemetryInsightSlot}</div>
              {mergedReadingsPanels[1] ? (
                <div style={readingPanelWrapStyle}>
                  <ReadingsInfoPanel
                    title={mergedReadingsPanels[1].cardTitle}
                    rows={
                      useReadingsSkeletons && !mergedReadingsPanels[1].ignoreReadingsSkeleton
                        ? []
                        : mergedReadingsPanels[1].rows
                    }
                    loading={useReadingsSkeletons && !mergedReadingsPanels[1].ignoreReadingsSkeleton}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {!equipmentRowOptions.length && (
        <p style={{ color: '#666', fontSize: 13 }}>No <code>bms_equip_coll</code> rows loaded yet.</p>
      )}

      {/* Selected telemetry JSON panel — hidden
      {telemetryDetail && (
        <div
          style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            border: '1px solid #ccc',
            borderRadius: 4,
            background: '#fff',
            maxHeight: 320,
            overflow: 'auto',
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Selected sensor (telemetry)</div>
          <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {JSON.stringify(telemetryDetail, null, 2)}
          </pre>
        </div>
      )}
      */}

      <Dialog
        open={alertNodeDialogOpen && alertMode}
        onClose={closeAlertNodeDialog}
        maxWidth="md"
        fullWidth
        scroll="paper"
      >
        <DialogTitle
          sx={{
            backgroundColor: '#F3F3F3',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            pr: 1,
          }}
        >
          <Typography component="span" sx={{ fontWeight: 500, fontSize: '1rem' }}>
            Alert details
          </Typography>
          <IconButton onClick={closeAlertNodeDialog} size="small" aria-label="Close">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{
            pt: '24px !important',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            overflow: 'auto',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Typography
              component="h2"
              sx={{
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: 600,
                fontSize: 14,
                lineHeight: 1.3,
                color: 'rgba(0, 0, 0, 0.87)',
                m: 0,
              }}
            >
              Alert info
            </Typography>
            <AlertInfoCard
              selectedAlert={summaryForDialog}
              implicatedPointRows={dialogSummaryImplicated}
              inDialog
              hideTitleHeader
              suppressTicketDialog
              onTicketSaved={onTicketSaved}
            />
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Typography
              component="h2"
              sx={{
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: 600,
                fontSize: 14,
                lineHeight: 1.3,
                color: 'rgba(0, 0, 0, 0.87)',
                m: 0,
              }}
            >
              Readings
            </Typography>
            {readingsLoading && dialogReadingsSkeletonSpecs.length > 0 ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {dialogReadingsSkeletonSpecs.map((spec) => (
                  <ReadingsInfoPanel
                    key={spec.key}
                    title={spec.cardTitle}
                    rows={[]}
                    loading
                    constrainListHeight={false}
                  />
                ))}
              </Box>
            ) : dialogReadingsPanels.length > 0 ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {dialogReadingsPanels.map((spec) => (
                  <ReadingsInfoPanel
                    key={spec.key}
                    title={spec.cardTitle}
                    rows={spec.rows}
                    loading={false}
                    constrainListHeight={false}
                  />
                ))}
              </Box>
            ) : (
              <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
                No recent numeric readings for sensors on this alert&apos;s equipment in the current window, or
                equipment has not loaded yet.
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ flexDirection: 'column', alignItems: 'flex-start', px: 3, py: 2, gap: 0.5 }}>
          <Link
            component="button"
            type="button"
            onClick={goToKnowledgeGraphForSelectedAlert}
            underline="hover"
            sx={{ cursor: 'pointer', textAlign: 'left', fontSize: 13 }}
          >
            Open full knowledge graph view
          </Link>
        </DialogActions>
      </Dialog>
    </div>
  )
}
