/*
 * seedBMSData.mjs
 *
 * Populates the Item Service with BMS (Building Management System) data:
 *   - Systems, Components, Spaces, Sensor Points (collections + items)
 *   - Relationships between them
 *   - Hourly telemetry readings per sensor across a wide window
 *     anchored to seed-time now (defaults: 90 days back, 365 days
 *     forward, configurable via input.daysBack / input.daysForward).
 *     Values are deterministic per (sourceId, calendar hour) and paired
 *     with the windowed _ts read query + Date.now() clamp in
 *     07-chartToolsScripts.mjs so a single seed stays fresh for ~12
 *     months of rolling reads.
 *
 */

// COLLECTION_DEFS: Defines the four BMS NamedUserCollections to create on the Item Service (_name, _shortName, _userType, _description)
const COLLECTION_DEFS = {
  systems: {
    _name: 'BMS Systems Collection',
    _shortName: 'bmssyscoll',
    _userType: 'bms_systems_coll',
    _description: 'HVAC and building management systems',
  },
  components: {
    _name: 'BMS Components Collection',
    _shortName: 'bmscompcoll',
    _userType: 'bms_components_coll',
    _description: 'System components such as AHUs, chillers, fans, sensors',
  },
  spaces: {
    _name: 'Spaces Collection',
    _shortName: 'bmsspccoll',
    _userType: 'bms_spaces_coll',
    _description: 'Building rooms, floors, and zones',
  },
  sensorPoints: {
    _name: 'Sensor Points Collection',
    _shortName: 'bmssensorcoll',
    _userType: 'bms_sensor_points_coll',
    _description: 'Sensor data points with telemetry readings',
  },
}

// SYSTEMS: Static seed data for three HVAC systems (North Wing, South Wing, Central)
const SYSTEMS = [
  { name: 'HVAC System - North Wing', systemType: 'HVAC', location: 'North Wing', status: 'Active' },
  { name: 'HVAC System - South Wing', systemType: 'HVAC', location: 'South Wing', status: 'Active' },
  { name: 'HVAC System - Central', systemType: 'HVAC', location: 'Central Core', status: 'Active' },
]

// COMPONENTS: Static seed data for 18 BMS components (AHUs, chillers, fans, sensors, electricity meters) each linked to a system via systemIndex
const COMPONENTS = [
  { name: 'AHU-NW-01', componentType: 'AirHandlingUnit', componentId: 'AHU-NW-01', systemIndex: 0, status: 'Running' },
  { name: 'Chiller-NW-01', componentType: 'Chiller', componentId: 'CHI-NW-01', systemIndex: 0, status: 'Running' },
  { name: 'Supply Fan-NW-01', componentType: 'Fan', componentId: 'FAN-NW-01', systemIndex: 0, status: 'Running' },
  { name: 'Temp Sensor-NW-MR1', componentType: 'TemperatureSensor', componentId: 'TS-NW-MR1', systemIndex: 0, status: 'Online' },
  { name: 'CO2 Sensor-NW-MR1', componentType: 'CO2Sensor', componentId: 'CO2-NW-MR1', systemIndex: 0, status: 'Online' },
  { name: 'AHU-SW-01', componentType: 'AirHandlingUnit', componentId: 'AHU-SW-01', systemIndex: 1, status: 'Running' },
  { name: 'Chiller-SW-01', componentType: 'Chiller', componentId: 'CHI-SW-01', systemIndex: 1, status: 'Running' },
  { name: 'Temp Sensor-SW-MR2', componentType: 'TemperatureSensor', componentId: 'TS-SW-MR2', systemIndex: 1, status: 'Online' },
  { name: 'CO2 Sensor-SW-MR2', componentType: 'CO2Sensor', componentId: 'CO2-SW-MR2', systemIndex: 1, status: 'Online' },
  { name: 'Humidity Sensor-SW-OF1', componentType: 'HumiditySensor', componentId: 'HUM-SW-OF1', systemIndex: 1, status: 'Online' },
  { name: 'AHU-C-01', componentType: 'AirHandlingUnit', componentId: 'AHU-C-01', systemIndex: 2, status: 'Running' },
  { name: 'Boiler-C-01', componentType: 'Boiler', componentId: 'BOI-C-01', systemIndex: 2, status: 'Standby' },
  { name: 'Pressure Sensor-C-01', componentType: 'PressureSensor', componentId: 'PS-C-01', systemIndex: 2, status: 'Online' },
  { name: 'Temp Sensor-C-LOBBY', componentType: 'TemperatureSensor', componentId: 'TS-C-LOBBY', systemIndex: 2, status: 'Online' },
  { name: 'Temp Sensor-C-SERVER', componentType: 'TemperatureSensor', componentId: 'TS-C-SERVER', systemIndex: 2, status: 'Online' },
  { name: 'Main Electricity Meter', componentType: 'ElectricityMeter', componentId: 'EM-MAIN-01', systemIndex: 2, status: 'Online' },
  { name: 'North Wing Sub-Meter', componentType: 'ElectricityMeter', componentId: 'EM-NW-01', systemIndex: 0, status: 'Online' },
  { name: 'South Wing Sub-Meter', componentType: 'ElectricityMeter', componentId: 'EM-SW-01', systemIndex: 1, status: 'Online' },
]

// SPACES: Static seed data for 9 building spaces (meeting rooms, offices, lobby, server room, cafeteria, plant room)
// NOTE: Plant Room (index 8) was added so electricity meters can be mapped to a physically correct location.
// Real buildings keep main + sub-meters in an electrical / plant room, not in offices or lobbies.
const SPACES = [
  { name: 'Meeting Room 1', floor: 'Floor 1', zone: 'North Wing', type: 'Meeting Space', area: 45 },
  { name: 'Meeting Room 2', floor: 'Floor 1', zone: 'South Wing', type: 'Meeting Space', area: 38 },
  { name: 'Open Office Floor 1', floor: 'Floor 1', zone: 'South Wing', type: 'Office', area: 250 },
  { name: 'Open Office Floor 2', floor: 'Floor 2', zone: 'North Wing', type: 'Office', area: 280 },
  { name: 'Lobby', floor: 'Ground', zone: 'Central Core', type: 'Common Area', area: 120 },
  { name: 'Server Room', floor: 'Basement', zone: 'Central Core', type: 'Technical', area: 60 },
  { name: 'Executive Suite', floor: 'Floor 3', zone: 'North Wing', type: 'Office', area: 90 },
  { name: 'Cafeteria', floor: 'Ground', zone: 'South Wing', type: 'Common Area', area: 180 },
  { name: 'Plant Room', floor: 'Basement', zone: 'Central Core', type: 'Technical', area: 70 },
]

// SENSOR_SPACE_MAP: Maps COMPONENTS array indices to SPACES array indices to create space-to-sensor RelatedItems.
// All three electricity meters live in the Plant Room (index 8) — this is where real buildings place
// main switchboards and sub-meters. The wing association is still expressed via systemIndex
// (component → system → wing), so "show me North Wing electricity" still resolves correctly.
const SENSOR_SPACE_MAP = {
  3: 0,   // TS-NW-MR1 → Meeting Room 1
  4: 0,   // CO2-NW-MR1 → Meeting Room 1
  7: 1,   // TS-SW-MR2 → Meeting Room 2
  8: 1,   // CO2-SW-MR2 → Meeting Room 2
  9: 2,   // HUM-SW-OF1 → Open Office Floor 1
  12: 5,  // PS-C-01 → Server Room (pressure on chiller line)
  13: 4,  // TS-C-LOBBY → Lobby
  14: 5,  // TS-C-SERVER → Server Room
  15: 8,  // EM-MAIN-01 → Plant Room (whole-building main switch)
  16: 8,  // EM-NW-01 → Plant Room (North Wing sub-meter, physically housed at main switchboard)
  17: 8,  // EM-SW-01 → Plant Room (South Wing sub-meter, physically housed at main switchboard)
}

// SENSOR_POINT_DEFS: Defines 11 telemetry sensor points with sourceId, measurementType, and unit for the NamedTelemetryCollection
const SENSOR_POINT_DEFS = [
  { componentIndex: 3, sourceId: 'TS-NW-MR1', measurementType: 'temperature', unit: 'deg C' },
  { componentIndex: 4, sourceId: 'CO2-NW-MR1', measurementType: 'co2', unit: 'ppm' },
  { componentIndex: 7, sourceId: 'TS-SW-MR2', measurementType: 'temperature', unit: 'deg C' },
  { componentIndex: 8, sourceId: 'CO2-SW-MR2', measurementType: 'co2', unit: 'ppm' },
  { componentIndex: 9, sourceId: 'HUM-SW-OF1', measurementType: 'humidity', unit: '%' },
  { componentIndex: 12, sourceId: 'PS-C-01', measurementType: 'pressure', unit: 'PSI' },
  { componentIndex: 13, sourceId: 'TS-C-LOBBY', measurementType: 'temperature', unit: 'deg C' },
  { componentIndex: 14, sourceId: 'TS-C-SERVER', measurementType: 'temperature', unit: 'deg C' },
  { componentIndex: 15, sourceId: 'EM-MAIN-01', measurementType: 'electricity', unit: 'kWh' },
  { componentIndex: 16, sourceId: 'EM-NW-01', measurementType: 'electricity', unit: 'kWh' },
  { componentIndex: 17, sourceId: 'EM-SW-01', measurementType: 'electricity', unit: 'kWh' },
]

// buildReadingsWithMeta: Wraps raw readings with _tsMetadata (_sourceId, _telItemId) required by IafItemSvc.createRelatedReadingItems
function buildReadingsWithMeta(readings, sourceId, telItemId) {
  return readings.map(function (r) {
    return {
      val: r.val,
      _ts: r._ts,
      _tsMetadata: { _sourceId: sourceId, _telItemId: telItemId },
    }
  })
}

// ── Deterministic generator helpers ──────────────────────────────────
//
// Replaces the previous Math.random() generator. The new generator gives
// each (sensor, calendar hour) a deterministic value, enforces physical
// bounds for every measurement type, drives non-electricity sensors with
// a daily/weekly occupancy curve so co-located sensors correlate and so
// RunForecast can reliably detect weekly seasonality, derives the main
// electricity meter from the two sub-meters + a central plant load so
// EM-MAIN-01 > EM-NW-01 + EM-SW-01 every hour by construction, and
// places anomalies on a recurring cadence so a recent anomaly is always
// inside any rolling read window across the whole runway.

// Mulberry32 PRNG. hashSeed turns a string into a 32-bit unsigned seed;
// rngFor returns a zero-arg function that yields uniform [0, 1). Keyed
// on `sourceId + ISO-hour` so the same calendar hour always reproduces
// the same value across reseeds and across the rolling window.
function hashSeed(s) {
  let h = 1779033703 ^ s.length
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}
function rngFor(key) {
  let a = hashSeed(key)
  return function () {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Physical bounds the generator clamps every value to. These mirror the
// ranges advertised in 03-schemaDefinitions.mjs so the agent's schema
// interpretation cannot contradict what's actually in the data.
const PHYS_BOUNDS = {
  temperature: { min: 16,  max: 30 },
  co2:         { min: 400, max: 1500 },
  humidity:    { min: 25,  max: 75 },
  pressure:    { min: 12,  max: 18 },
  electricity: { min: 0,   max: 160 },
}

// Generation window defaults, anchored to seed-time now. Backward span
// gives ~13 weeks of immediate history for forecasts. Forward runway
// keeps the rolling read window populated for ~12 months — paired with
// the windowed _ts query + Date.now() clamp in 07-chartToolsScripts.mjs,
// which surfaces future-dated rows only as real time reaches them.
const DEFAULT_DAYS_BACK = 90
const DEFAULT_DAYS_FORWARD = 365

// Per-space deterministic occupancy in [0, 1]. Drives sensor values so
// co-located sensors (same SENSOR_SPACE_MAP entry) move together — temp
// and CO2 in Meeting Room 1 rise and fall on the same occupancy signal.
// Server Room (5) and Plant Room (8) are 24/7 technical spaces.
function occupancy(ts, spaceIdx) {
  const h = ts.getHours()
  const dow = ts.getDay()
  const weekend = dow === 0 || dow === 6

  if (spaceIdx === 5 || spaceIdx === 8) {
    return 0.6 + 0.1 * Math.sin((h / 24) * 2 * Math.PI)
  }
  if (spaceIdx === 4) { // Lobby — longer hours, lighter weekend use
    let day = 0.1
    if (h >= 7 && h <= 19) day = 0.8
    else if (h >= 6 && h <= 21) day = 0.4
    return day * (weekend ? 0.4 : 1.0)
  }
  if (spaceIdx === 7) { // Cafeteria — lunch peak
    let day = 0.05
    if (h >= 12 && h <= 14) day = 1.0
    else if (h >= 11 && h <= 15) day = 0.6
    else if (h >= 8 && h <= 18) day = 0.25
    return day * (weekend ? 0.15 : 1.0)
  }
  // Office / Meeting / Executive default — 08-18 weekdays.
  let day = 0.05
  if (h >= 8 && h <= 18) day = 1.0
  else if ((h >= 6 && h < 8) || (h > 18 && h <= 21)) day = 0.35
  return day * (weekend ? 0.2 : 1.0)
}

// Curated anomalies. Each entry fires on a recurring cadence anchored to
// the wall clock so any rolling read window across the whole runway
// always contains a recent one. Examples: CO2 spike every Monday morning
// in Meeting Room 2 (all-hands meeting), Friday afternoon Server Room
// temp blip (cooling pressure), Wednesday humidity dip in Open Office
// Floor 1 (HVAC dehumidifier cycle), monthly electricity peak on the
// main meter.
const PLACED_ANOMALIES = [
  { sourceId: 'CO2-SW-MR2',  cadence: 'weekly',  dayOfWeek:  1, hour:  9, delta: +450 },
  { sourceId: 'TS-C-SERVER', cadence: 'weekly',  dayOfWeek:  5, hour: 15, delta: +4 },
  { sourceId: 'HUM-SW-OF1',  cadence: 'weekly',  dayOfWeek:  3, hour: 11, delta: -15 },
  { sourceId: 'EM-MAIN-01',  cadence: 'monthly', dayOfMonth: 15, hour: 14, delta: +40 },
]

function getAnomalyDelta(sourceId, ts) {
  let delta = 0
  for (let i = 0; i < PLACED_ANOMALIES.length; i++) {
    const a = PLACED_ANOMALIES[i]
    if (a.sourceId !== sourceId) continue
    if (ts.getHours() !== a.hour) continue
    if (a.cadence === 'weekly' && ts.getDay() === a.dayOfWeek) delta += a.delta
    else if (a.cadence === 'monthly' && ts.getDate() === a.dayOfMonth) delta += a.delta
  }
  return delta
}

// ELECTRICITY_METER_BASES: per-meter baseline demand in kW. Sub-meters
// cover tenant loads (occupancy-driven). The residual on EM-MAIN-01 is
// central plant (HVAC, lobby, server room, lifts) computed in centralLoad.
const ELECTRICITY_METER_BASES = {
  'EM-MAIN-01': 80,
  'EM-NW-01':   25,
  'EM-SW-01':   25,
}

// North-Wing tenant spaces driving EM-NW-01: Meeting Room 1 (0),
// Open Office Floor 2 (3), Executive Suite (6).
// South-Wing tenant spaces driving EM-SW-01: Meeting Room 2 (1),
// Open Office Floor 1 (2), Cafeteria (7, half-weighted as a common area).
function wingOccupancy(sourceId, ts) {
  if (sourceId === 'EM-NW-01') {
    return (occupancy(ts, 0) + occupancy(ts, 3) + occupancy(ts, 6)) / 3
  }
  if (sourceId === 'EM-SW-01') {
    return (occupancy(ts, 1) + occupancy(ts, 2) + occupancy(ts, 7) * 0.5) / 2.5
  }
  return 0.5
}

// Sub-meter value: deterministic function of (sourceId, hour). Called
// both during sub-meter generation AND during main-meter generation, so
// the main-meter sees the exact same numbers the sub-meters will write.
function submeterValue(sourceId, ts) {
  const base = ELECTRICITY_METER_BASES[sourceId] || 25
  const occ = wingOccupancy(sourceId, ts)
  const baseLoad = base * 0.3          // always-on (fridges, network, standby)
  const occLoad  = base * 1.2 * occ
  const rand = rngFor(sourceId + '|' + ts.toISOString().slice(0, 13) + '|val')
  const noise = (rand() - 0.5) * 2 * (base * 0.08)
  let val = baseLoad + occLoad + noise + getAnomalyDelta(sourceId, ts)
  if (val < PHYS_BOUNDS.electricity.min) val = PHYS_BOUNDS.electricity.min
  if (val > PHYS_BOUNDS.electricity.max) val = PHYS_BOUNDS.electricity.max
  return Math.round(val * 100) / 100
}

// Central plant load: HVAC, lobby, server room cooling, lifts, common
// areas. Always > 0 so EM-MAIN-01 > EM-NW-01 + EM-SW-01 by construction.
function centralLoad(ts) {
  const lobby     = occupancy(ts, 4) * 5
  const server    = occupancy(ts, 5) * 8 + 4   // server room always cooling
  const plant     = occupancy(ts, 8) * 3 + 2
  const cafeteria = occupancy(ts, 7) * 6
  const rand = rngFor('CENTRAL|' + ts.toISOString().slice(0, 13) + '|val')
  const noise = (rand() - 0.5) * 2 * 2
  let val = lobby + server + plant + cafeteria + noise
  if (val < 8) val = 8
  return val
}

// Main meter value: sum of sub-meters + central load + own anomaly,
// clamped to physical bounds. Guarantees main > subs every hour.
function mainMeterValue(ts) {
  const subs = submeterValue('EM-NW-01', ts) + submeterValue('EM-SW-01', ts)
  let val = subs + centralLoad(ts) + getAnomalyDelta('EM-MAIN-01', ts)
  if (val < PHYS_BOUNDS.electricity.min) val = PHYS_BOUNDS.electricity.min
  if (val > PHYS_BOUNDS.electricity.max) val = PHYS_BOUNDS.electricity.max
  return Math.round(val * 100) / 100
}

// generateReadings: Produces deterministic hourly telemetry across the
// backward + forward window around seed-time now. Reading values are a
// function of (sourceId, calendar hour) only, so reseeds and rolling
// reads always see the same value at the same calendar hour. Electricity
// uses the meter logic above; other sensors are base + occupancyEffect
// + seeded noise + any anomaly delta, clamped to PHYS_BOUNDS.
function generateReadings(sensorSourceId, measurementType, componentIndex, opts) {
  opts = opts || {}
  const daysBack       = opts.daysBack       != null ? opts.daysBack       : DEFAULT_DAYS_BACK
  const daysForward    = opts.daysForward    != null ? opts.daysForward    : DEFAULT_DAYS_FORWARD
  const readingsPerDay = opts.readingsPerDay != null ? opts.readingsPerDay : 24

  const configs = {
    temperature: { base: 22,  noise: 1.0, occWeight:   3 },
    co2:         { base: 400, noise: 80,  occWeight: 500 },
    humidity:    { base: 50,  noise: 5,   occWeight:  -8 },
    pressure:    { base: 15,  noise: 0.4, occWeight:   0 },
  }
  const cfg = configs[measurementType]
  const bounds = PHYS_BOUNDS[measurementType] || PHYS_BOUNDS.temperature
  const isElectricity = measurementType === 'electricity'
  const spaceIdx = (componentIndex != null && SENSOR_SPACE_MAP[componentIndex] != null)
    ? SENSOR_SPACE_MAP[componentIndex]
    : null

  const readings = []
  const now = new Date()
  for (let d = -daysBack; d <= daysForward; d++) {
    for (let h = 0; h < readingsPerDay; h++) {
      const ts = new Date(now)
      ts.setDate(ts.getDate() + d)
      ts.setHours(h, 0, 0, 0)
      const baseKey = sensorSourceId + '|' + ts.toISOString().slice(0, 13)
      // Deterministic minute jitter keyed off the hour, separate from
      // the value seed so jitter never influences the reading value.
      const minuteRand = rngFor(baseKey + '|min')
      ts.setHours(h, Math.floor(minuteRand() * 60), 0, 0)

      let val
      if (isElectricity) {
        if (sensorSourceId === 'EM-MAIN-01') val = mainMeterValue(ts)
        else if (sensorSourceId === 'EM-NW-01' || sensorSourceId === 'EM-SW-01') val = submeterValue(sensorSourceId, ts)
        else val = ELECTRICITY_METER_BASES[sensorSourceId] || 25
      } else if (cfg) {
        const valueRand = rngFor(baseKey + '|val')
        const occ = spaceIdx != null ? occupancy(ts, spaceIdx) : 0.5
        val = cfg.base + cfg.occWeight * occ + (valueRand() - 0.5) * 2 * cfg.noise
        val += getAnomalyDelta(sensorSourceId, ts)
      } else {
        val = bounds.min
      }

      if (val < bounds.min) val = bounds.min
      if (val > bounds.max) val = bounds.max
      val = Math.round(val * 100) / 100
      readings.push({ val: val, _ts: ts.toISOString() })
    }
  }
  return readings
}

let seedBMSData = {

  // createCollections: Creates three NamedUserCollections via IafScriptEngine and one NamedTelemetryCollection via IafItemSvc with _tsProperties
  async createCollections(input, libraries, ctx) {
    const { IafScriptEngine } = libraries
    const { IafItemSvc } = libraries.PlatformApi

    const results = {}

    // Create regular NamedUserCollections via IafScriptEngine
    var regularKeys = ['systems', 'components', 'spaces']
    for (var k = 0; k < regularKeys.length; k++) {
      var key = regularKeys[k]
      var def = COLLECTION_DEFS[key]
      var coll = await IafScriptEngine.createOrRecreateCollection(
        { _name: def._name, _shortName: def._shortName, _userType: def._userType, _description: def._description, _namespaces: ctx._namespaces },
        ctx
      )
      results[key] = coll
    }

    // NamedTelemetryCollection must use IafItemSvc.createNamedUserItems with _tsProperties
    var telDef = COLLECTION_DEFS.sensorPoints
    var existingTelColl = await IafItemSvc.getNamedUserItems(
      { query: { _userType: telDef._userType } }, ctx
    )
    if (existingTelColl._list && existingTelColl._list.length > 0) {
      await IafItemSvc.deleteNamedUserItem(existingTelColl._list[0]._id, ctx)
    }

    var telResult = await IafItemSvc.createNamedUserItems([{
      _name: telDef._name,
      _shortName: telDef._shortName,
      _userType: telDef._userType,
      _description: telDef._description,
      _namespaces: ctx._namespaces,
      _tsProperties: {
        _granularity: 'hours',
      },
    }], 'NamedTelemetryCollection', ctx)
    results.sensorPoints = telResult._list[0]

    return results
  },

  // createSystemsAndComponents: Inserts system and component items via IafScriptEngine.createItems, then creates system-to-component RelatedItems
  async createSystemsAndComponents(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi
    const { IafScriptEngine } = libraries

    const sysColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_systems_coll' } }, ctx))._list[0]
    const compColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_components_coll' } }, ctx))._list[0]

    const systemItems = await IafScriptEngine.createItems({
      _userItemId: sysColl._userItemId,
      _namespaces: ctx._namespaces,
      items: SYSTEMS,
    }, ctx)

    const componentItems = await IafScriptEngine.createItems({
      _userItemId: compColl._userItemId,
      _namespaces: ctx._namespaces,
      items: COMPONENTS.map(({ systemIndex, ...rest }) => rest),
    }, ctx)

    // Relate systems → components
    const relations = SYSTEMS.map((_, sysIdx) => ({
      parentItem: systemItems[sysIdx],
      relatedItems: componentItems.filter((_, compIdx) => COMPONENTS[compIdx].systemIndex === sysIdx),
    }))

    await IafScriptEngine.createRelations({
      parentUserItemId: sysColl._userItemId,
      _userItemId: compColl._userItemId,
      _namespaces: ctx._namespaces,
      relations,
    }, ctx)

    return { systems: systemItems, components: componentItems }
  },

  // createSpaces: Inserts space items into the bms_spaces_coll NamedUserCollection via IafScriptEngine.createItems
  async createSpaces(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi
    const { IafScriptEngine } = libraries

    const spcColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_spaces_coll' } }, ctx))._list[0]

    const spaceItems = await IafScriptEngine.createItems({
      _userItemId: spcColl._userItemId,
      _namespaces: ctx._namespaces,
      items: SPACES,
    }, ctx)

    return spaceItems
  },

  // createSensorPointsAndReadings: Inserts sensor point items, creates component-to-sensor and space-to-sensor RelatedItems, then generates and uploads hourly Readings across the (daysBack..daysForward) window in batches of 200
  async createSensorPointsAndReadings(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi
    const { IafScriptEngine } = libraries

    const compColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_components_coll' } }, ctx))._list[0]
    const sensorColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_sensor_points_coll' } }, ctx))._list[0]
    const spcColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_spaces_coll' } }, ctx))._list[0]

    const allComponents = (await IafItemSvc.getRelatedItems(compColl._userItemId, { query: {} }, ctx))._list
    const allSpaces = (await IafItemSvc.getRelatedItems(spcColl._userItemId, { query: {} }, ctx))._list

    const sensorPointData = SENSOR_POINT_DEFS.map(sp => ({
      _sourceId: sp.sourceId,
      measurementType: sp.measurementType,
      unit: sp.unit,
    }))

    const sensorItems = await IafScriptEngine.createItems({
      _userItemId: sensorColl._userItemId,
      _namespaces: ctx._namespaces,
      items: sensorPointData,
    }, ctx)

    // Relate components → sensor points
    const compSensorRelations = []
    for (let i = 0; i < SENSOR_POINT_DEFS.length; i++) {
      const compIdx = SENSOR_POINT_DEFS[i].componentIndex
      const sensorComponent = allComponents.find(
        c => c.componentId === COMPONENTS[compIdx].componentId
      )
      if (sensorComponent) {
        compSensorRelations.push({
          parentItem: sensorComponent,
          relatedItems: [sensorItems[i]],
        })
      }
    }

    await IafScriptEngine.createRelations({
      parentUserItemId: compColl._userItemId,
      _userItemId: sensorColl._userItemId,
      _namespaces: ctx._namespaces,
      relations: compSensorRelations,
    }, ctx)

    // Relate spaces → sensors
    const spaceSensorRelations = []
    for (const [compIdxStr, spaceIdx] of Object.entries(SENSOR_SPACE_MAP)) {
      const compIdx = parseInt(compIdxStr, 10)
      const spDef = SENSOR_POINT_DEFS.find(sp => sp.componentIndex === compIdx)
      if (!spDef) continue
      const sensorItem = sensorItems[SENSOR_POINT_DEFS.indexOf(spDef)]
      if (sensorItem && allSpaces[spaceIdx]) {
        spaceSensorRelations.push({
          parentItem: allSpaces[spaceIdx],
          relatedItems: [sensorItem],
        })
      }
    }

    await IafScriptEngine.createRelations({
      parentUserItemId: spcColl._userItemId,
      _userItemId: sensorColl._userItemId,
      _namespaces: ctx._namespaces,
      relations: spaceSensorRelations,
    }, ctx)

    // Generate telemetry readings for each sensor across a backward + forward
    // window around seed-time now (defaults: 90 days back, 365 days forward,
    // overridable via input.daysBack / input.daysForward). Values are a
    // deterministic function of (sensorId, calendar hour) so reseeds and
    // rolling reads always see the same value at the same hour. Electricity
    // uses the sub-meter-first / main = subs + central derivation in
    // generateReadings to guarantee EM-MAIN-01 >= EM-NW-01 + EM-SW-01 every
    // hour by construction. Pairs with the windowed _ts query + Date.now()
    // clamp in 07-chartToolsScripts.mjs, which surfaces future-dated rows
    // only as real time reaches them — so a single seed stays fresh for
    // ~12 months without reseeding.
    const readingResults = []
    const genOpts = {
      daysBack:       (input && input.daysBack       != null) ? input.daysBack       : undefined,
      daysForward:    (input && input.daysForward    != null) ? input.daysForward    : undefined,
      readingsPerDay: (input && input.readingsPerDay != null) ? input.readingsPerDay : undefined,
    }
    for (let i = 0; i < SENSOR_POINT_DEFS.length; i++) {
      const sp = SENSOR_POINT_DEFS[i]
      const sensorId = sensorItems[i]._id
      const readings = generateReadings(sp.sourceId, sp.measurementType, sp.componentIndex, genOpts)
      const readingsWithMeta = buildReadingsWithMeta(readings, sp.sourceId, sensorId)

      // Batch in chunks of 200
      for (let j = 0; j < readingsWithMeta.length; j += 200) {
        const batch = readingsWithMeta.slice(j, j + 200)
        await IafItemSvc.createRelatedReadingItems(sensorColl._userItemId, batch, ctx, undefined)
      }

      readingResults.push({
        sensor: sp.sourceId,
        type: sp.measurementType,
        readingsCreated: readingsWithMeta.length,
      })
    }

    return { sensorItems, readingResults }
  },

  // runAll: Orchestrates all seed functions in sequence (collections → systems/components → spaces → sensors/readings) and returns a summary
  async runAll(input, libraries, ctx) {
    const collections = await seedBMSData.createCollections(input, libraries, ctx)
    const systemsAndComponents = await seedBMSData.createSystemsAndComponents(input, libraries, ctx)
    const spaces = await seedBMSData.createSpaces(input, libraries, ctx)
    const sensors = await seedBMSData.createSensorPointsAndReadings(input, libraries, ctx)

    return {
      message: 'BMS seed data created successfully',
      collections: Object.keys(collections),
      systemCount: systemsAndComponents.systems.length,
      componentCount: systemsAndComponents.components.length,
      spaceCount: spaces.length,
      sensorCount: sensors.sensorItems.length,
      readings: sensors.readingResults,
    }
  },
}

export default seedBMSData