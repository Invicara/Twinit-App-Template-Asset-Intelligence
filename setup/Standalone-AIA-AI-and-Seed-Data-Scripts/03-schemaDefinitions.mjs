/*
 * 03-schemaDefinitions.mjs
 *
 * Creates Schema Definitions for all collections (AI Chat + AI Dashboard).
 * Schemas are MANDATORY for the AI query tools (RelatedQueryTool, GraphQueryTool)
 * to understand the data model and generate correct queries.
 *
 * Also updates each collection to reference its _itemTypes.
 *
 * Run AFTER 01-seedBMSData, 02-seedGeneralData, AND 02b-setupTelemetryDatasource.
 */

// ── AI Chat _itemTypes ──────────────────────────────────────────────────────

const AI_CHAT_ITEM_TYPES = [
  {
    _typeName: 'BMSSystem',
    _type: 'object',
    _description: 'A building management system such as HVAC, lighting, or fire safety. Contains system components.',
    _properties: {
      name: { _type: 'string', _description: 'Name of the BMS system' },
      systemType: { _type: 'string', _description: 'Type of system, e.g. HVAC, Lighting, FireSafety' },
      location: { _type: 'string', _description: 'Wing or zone where the system operates' },
      status: { _type: 'string', _description: 'Operational status: Active, Inactive, Maintenance' },
    },
    _relationshipTypes: [
      {
        _userType: 'hasComponent',
        _ref: {
          _relatedTypeName: 'BMSComponent',
          _relatedUserType: 'bms_components_coll',
        },
        _description: 'A system contains multiple components such as AHUs, chillers, fans, and sensors.',
      },
    ],
  },
  {
    _typeName: 'BMSComponent',
    _type: 'object',
    _description: 'A component within a BMS system. Components include AHUs, chillers, boilers, fans, dampers, and various sensor types.',
    _properties: {
      name: { _type: 'string', _description: 'Name of the component' },
      componentType: {
        _type: 'string',
        _enum: [
          'AirHandlingUnit', 'Chiller', 'Boiler', 'Fan', 'Damper',
          'TemperatureSensor', 'CO2Sensor', 'HumiditySensor', 'PressureSensor', 'ElectricityMeter',
        ],
        _description: 'The type of BMS component.',
      },
      componentId: { _type: 'string', _description: 'Unique identifier code for the component' },
      status: { _type: 'string', _description: 'Operational status: Running, Standby, Online, Offline, Fault' },
    },
    _relationshipTypes: [
      {
        _isInverse: true,
        _userType: 'hasComponent',
        _ref: {
          _relatedTypeName: 'BMSSystem',
          _relatedUserType: 'bms_systems_coll',
        },
        _description: 'Inverse relationship: this component belongs to a BMS system.',
      },
      {
        _userType: 'hasSensorPoint',
        _ref: {
          _relatedTypeName: 'SensorDataPoint',
          _relatedUserType: 'bms_sensor_points_coll',
        },
        _description: 'A sensor component has one or more sensor data points that produce readings.',
      },
    ],
  },
  {
    _typeName: 'Space',
    _type: 'object',
    _description: 'A physical space in the building such as a room, floor area, or zone.',
    _properties: {
      name: { _type: 'string', _description: 'Name of the space, e.g. Meeting Room 1, Lobby' },
      floor: { _type: 'string', _description: 'Floor where the space is located' },
      zone: { _type: 'string', _description: 'Building zone or wing' },
      type: { _type: 'string', _description: 'Space type: Meeting Space, Office, Common Area, Technical' },
      area: { _type: 'number', _description: 'Area in square meters' },
    },
    _relationshipTypes: [
      {
        _userType: 'hasSensor',
        _ref: {
          _relatedTypeName: 'SensorDataPoint',
          _relatedUserType: 'bms_sensor_points_coll',
        },
        _description: 'A space has sensors that monitor conditions within it.',
      },
    ],
  },
  {
    _typeName: 'SensorDataPoint',
    _readingTypes: ['TemperatureReading', 'CO2Reading', 'HumidityReading', 'PressureReading', 'ElectricityReading'],
    _type: 'object',
    _description: 'A sensor data point that produces telemetry readings. Belongs to a sensor component and monitors a specific space.',
    _properties: {
      _sourceId: { _type: 'string', _description: 'Unique identifier for the sensor data point' },
      measurementType: {
        _type: 'string',
        _enum: ['temperature', 'co2', 'humidity', 'pressure', 'electricity'],
        _description: 'The type of measurement and its physical range: temperature (deg C, 16-30), co2 (ppm, 400-1500), humidity (%, 25-75), pressure (PSI, 12-18), electricity (kW hourly average, 0-160; the 1-hour bucket means the same numeric value also equals kWh for that hour). All sensors have hourly history available across a rolling window that always extends from up to ~90 days ago through today and grows with the calendar.',
      },
      unit: { _type: 'string', _description: 'Unit of measurement' },
    },
    _relationshipTypes: [
      {
        _isInverse: true,
        _userType: 'hasSensorPoint',
        _ref: {
          _relatedTypeName: 'BMSComponent',
          _relatedUserType: 'bms_components_coll',
        },
        _description: 'Inverse: this sensor point belongs to a BMS component.',
      },
      {
        _isInverse: true,
        _userType: 'hasSensor',
        _ref: {
          _relatedTypeName: 'Space',
          _relatedUserType: 'bms_spaces_coll',
        },
        _description: 'Inverse: this sensor monitors a specific space.',
      },
    ],
  },
  {
    _typeName: 'Asset',
    _type: 'object',
    _description: 'A building asset such as equipment, fixtures, or devices.',
    _properties: {
      name: { _type: 'string', _description: 'Asset name' },
      dtCategory: { _type: 'string', _description: 'Asset category: Audio Visual, Safety, Security, Electrical, Lighting, etc.' },
      dtType: { _type: 'string', _description: 'Specific asset type within the category' },
      Floor: { _type: 'string', _description: 'Floor location' },
      Room: { _type: 'string', _description: 'Room or space name' },
      Manufacturer: { _type: 'string', _description: 'Equipment manufacturer' },
      Model: { _type: 'string', _description: 'Equipment model number' },
      Status: { _type: 'string', _description: 'Current status: Active, Warning, Under Maintenance, Needs Inspection' },
      InstallDate: { _type: 'string', _description: 'Installation date in YYYY-MM-DD format' },
    },
    _relationshipTypes: [
      {
        _userType: 'hasMaintenanceRecord',
        _ref: {
          _relatedTypeName: 'MaintenanceRecord',
          _relatedUserType: 'ai_demo_maintenance_coll',
        },
        _description: 'An asset can have one or more maintenance work orders.',
      },
    ],
  },
  {
    _typeName: 'MaintenanceRecord',
    _type: 'object',
    _description: 'A maintenance work order for a building asset.',
    _properties: {
      WorkOrderId: { _type: 'string', _description: 'Unique work order identifier' },
      AssetName: { _type: 'string', _description: 'Name of the asset this work order is for' },
      Priority: { _type: 'string', _enum: ['Critical', 'High', 'Medium', 'Low'], _description: 'Work order priority' },
      Status: { _type: 'string', _enum: ['Open', 'In Progress', 'Scheduled', 'Completed', 'Cancelled'], _description: 'Current status of the work order' },
      DueDate: { _type: 'string', _description: 'Due date in YYYY-MM-DD format' },
      AssignedTo: { _type: 'string', _description: 'Person assigned to the work order' },
      Description: { _type: 'string', _description: 'Description of the maintenance work' },
    },
    _relationshipTypes: [
      {
        _isInverse: true,
        _userType: 'hasMaintenanceRecord',
        _ref: {
          _relatedTypeName: 'Asset',
          _relatedUserType: 'ai_demo_assets_coll',
        },
        _description: 'Inverse: this maintenance record belongs to an asset.',
      },
    ],
  },
]

const AI_CHAT_READING_TYPES = [
  {
    _typeName: 'TemperatureReading',
    _type: 'object',
    _description: 'A temperature reading in degrees Celsius from a temperature sensor.',
    _properties: {
      _ts: { _type: 'isodate' },
      _tsMetadata: {
        _type: 'object',
        _properties: {
          _telItemId: { _type: 'string' },
          _sourceId: { _type: 'string' },
        },
      },
      val: { _type: 'number', _description: 'Temperature value in degrees Celsius. Always in the range 16-30. Rises during occupied hours (~8am-6pm weekdays) above an overnight baseline near 22 deg C.' },
    },
  },
  {
    _typeName: 'CO2Reading',
    _type: 'object',
    _description: 'A CO2 concentration reading in parts per million (ppm).',
    _properties: {
      _ts: { _type: 'isodate' },
      _tsMetadata: {
        _type: 'object',
        _properties: {
          _telItemId: { _type: 'string' },
          _sourceId: { _type: 'string' },
        },
      },
      val: { _type: 'number', _description: 'CO2 concentration in parts per million. Always in the range 400-1500 (400 ppm matches outdoor air; anything below is non-physical). Tracks occupancy: low overnight near 400-500 ppm, peaks during occupied hours.' },
    },
  },
  {
    _typeName: 'HumidityReading',
    _type: 'object',
    _description: 'A relative humidity reading as a percentage.',
    _properties: {
      _ts: { _type: 'isodate' },
      _tsMetadata: {
        _type: 'object',
        _properties: {
          _telItemId: { _type: 'string' },
          _sourceId: { _type: 'string' },
        },
      },
      val: { _type: 'number', _description: 'Relative humidity percentage. Always in the range 25-75. Mild inverse correlation with occupancy (HVAC dehumidifies during occupied hours).' },
    },
  },
  {
    _typeName: 'PressureReading',
    _type: 'object',
    _description: 'A pressure reading in PSI.',
    _properties: {
      _ts: { _type: 'isodate' },
      _tsMetadata: {
        _type: 'object',
        _properties: {
          _telItemId: { _type: 'string' },
          _sourceId: { _type: 'string' },
        },
      },
      val: { _type: 'number', _description: 'Pressure in PSI. Always in the range 12-18; nearly flat with small noise around 15 PSI.' },
    },
  },
  {
    _typeName: 'ElectricityReading',
    _type: 'object',
    _description: 'An electricity reading from a BMS electricity meter (EM-MAIN-01, EM-NW-01, or EM-SW-01). `val` is the hourly average demand in kilowatts (kW). Because each reading covers a 1-hour bucket, the same number also equals the kilowatt-hours (kWh) consumed during that hour. The main meter ALWAYS exceeds the sum of the two sub-meters (guaranteed by the generator: main = subNW + subSW + central plant load); the residual on EM-MAIN-01 is the central plant (HVAC, lobby, server room cooling, lifts). To get daily kWh, sum the hourly values (aggregation: "daily_sum"). To get peak demand (kW), take the max of hourly values (aggregation: "daily_max"). To get average load (kW), use aggregation: "daily_mean". For cost estimation use £0.28/kWh as a typical UK commercial tariff unless the user specifies otherwise.',
    _properties: {
      _ts: { _type: 'isodate' },
      _tsMetadata: {
        _type: 'object',
        _properties: {
          _telItemId: { _type: 'string' },
          _sourceId: { _type: 'string' },
        },
      },
      val: { _type: 'number', _description: 'Hourly average demand in kW (equivalently, kWh consumed in that 1-hour bucket). Always in the range 0-160. Typical hourly bands: EM-MAIN-01 ~20-110 kW (up to ~145 during the monthly peak on day 15 at 14:00), EM-NW-01 / EM-SW-01 ~7-37 kW. Sub-meter sum is ALWAYS less than the main meter every hour by construction.' },
    },
  },
]

// ── AI Dashboard _itemTypes ─────────────────────────────────────────────────

const AI_DASHBOARD_ITEM_TYPES = [
  {
    _typeName: 'BMSEquipment',
    _type: 'object',
    _description: 'BMS equipment synced from the SkySpark datasource. Contains nested sensor points and Haystack tags.',
    _properties: {
      navName: { _type: 'string', _description: 'Equipment display name from SkySpark' },
      _sourceId: { _type: 'string', _description: 'Source ID from SkySpark (entity ref value)' },
      'ipa_data.Haystack Tags': { _type: 'string', _description: 'Comma-separated Haystack marker tags' },
      'ipa_data.properties.siteRef.val': { _type: 'string', _description: 'Site reference display name' },
      'ipa_data.properties.floorRef.val': { _type: 'string', _description: 'Floor reference display name' },
    },
  },
  {
    _typeName: 'BMSAsset',
    _type: 'object',
    _description: 'BMS asset linked to telemetry equipment from the SkySpark datasource.',
    _properties: {
      navName: { _type: 'string', _description: 'Asset display name' },
      _sourceId: { _type: 'string', _description: 'Source identifier' },
      'ipa_data.Haystack Tags': { _type: 'string', _description: 'Comma-separated Haystack marker tags' },
      'id.value': { _type: 'string', _description: 'SkySpark entity ID value' },
      'id.display': { _type: 'string', _description: 'SkySpark entity display name' },
    },
  },
  {
    _typeName: 'BMSSensorPoint',
    _type: 'object',
    _description: 'A sensor point synced from SkySpark for The Exchange / Iput building. Each point belongs to a piece of equipment via equipRefId. ~990 points total.',
    _properties: {
      name: { _type: 'string', _description: 'Sensor point display name (e.g. CHW-Return-Temp, Run-State, kWh, BMS Alarm)' },
      equipRefId: { _type: 'string', _description: 'SkySpark equipment reference ID this point belongs to (p:iputExchange:r:...)' },
      _sourceId: { _type: 'string', _description: 'SkySpark entity ref for this sensor point' },
      _equipmentId: { _type: 'string', _description: 'Equipment ID this point is associated with' },
    },
  },
]

// ── Combined schema ─────────────────────────────────────────────────────────

const SCHEMA_DEFINITION = {
  _itemTypes: [...AI_CHAT_ITEM_TYPES, ...AI_DASHBOARD_ITEM_TYPES],
  _readingTypes: AI_CHAT_READING_TYPES,
}

// Maps _userType → _itemTypes for collections that have a unique _userType
const COLLECTION_ITEM_TYPE_MAP = {
  // AI Chat collections (Demo — The Test Building)
  bms_systems_coll: ['BMSSystem'],
  bms_components_coll: ['BMSComponent'],
  bms_spaces_coll: ['Space'],
  bms_sensor_points_coll: ['SensorDataPoint'],
  ai_demo_assets_coll: ['Asset'],
  ai_demo_maintenance_coll: ['MaintenanceRecord'],
  // AI Dashboard collections (Real — The Exchange / Iput building)
  bms_equip_coll: ['BMSEquipment'],
  bms_assets: ['BMSAsset'],
}

// bms_points_coll uses _userType 'iaf_telemetry_timeseries' which is shared,
// so we look it up by _name instead of _userType.
const NAME_BASED_ITEM_TYPE_MAP = [
  { _name: 'bms_points_coll', _itemTypes: ['BMSSensorPoint'] },
]

let seedSchemas = {

  async createSchemaDefinitions(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi

    var result = await IafItemSvc.updateSchemaDefinitions(SCHEMA_DEFINITION, ctx)
    return result
  },

  async associateCollectionsToItemTypes(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi

    var results = []

    for (var [userType, itemTypes] of Object.entries(COLLECTION_ITEM_TYPE_MAP)) {
      var collResp = await IafItemSvc.getNamedUserItems({ query: { _userType: userType } }, ctx)
      var coll = collResp._list[0]
      if (!coll) {
        results.push({ userType, status: 'NOT FOUND' })
        continue
      }

      coll._itemTypes = itemTypes
      await IafItemSvc.updateNamedUserItem(coll, ctx)
      results.push({ userType, itemTypes, status: 'UPDATED' })
    }

    for (var entry of NAME_BASED_ITEM_TYPE_MAP) {
      var nameResp = await IafItemSvc.getNamedUserItems({ query: { _name: entry._name } }, ctx)
      var nameColl = nameResp._list[0]
      if (!nameColl) {
        results.push({ _name: entry._name, status: 'NOT FOUND' })
        continue
      }

      nameColl._itemTypes = entry._itemTypes
      await IafItemSvc.updateNamedUserItem(nameColl, ctx)
      results.push({ _name: entry._name, itemTypes: entry._itemTypes, status: 'UPDATED' })
    }

    return results
  },

  async runAll(input, libraries, ctx) {
    var schemaDef = await seedSchemas.createSchemaDefinitions(input, libraries, ctx)
    var associations = await seedSchemas.associateCollectionsToItemTypes(input, libraries, ctx)

    return {
      message: 'Schema definitions created and collections associated',
      schemaItemTypes: schemaDef._itemTypes?.length || 0,
      schemaReadingTypes: schemaDef._readingTypes?.length || 0,
      collectionAssociations: associations,
    }
  },
}

export default seedSchemas
