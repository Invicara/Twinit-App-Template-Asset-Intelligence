/*
 * aiaSetupTemplate.mjs
 *
 * Twinit quick-temp template: AIA automation (seeds, schemas, KB, MCP Tools v2,
 * 8 agents + 8 teams). Loaded by Project Maker.mjs from manager quick-temp
 * _userData during createNewQuickModelViewProject (STEP 18a-b/19) and copied
 * into each child project as `_userType: 'aia_setup_scripts'`.
 *
 * This file consolidates standalone scripts 01, 02a, 03, and 04 — it does NOT
 * deploy those files individually. Step 02b (SkySpark telemetry) is handled by
 * Project Maker telemetry setup; 06/07 are bmsHelperTemplate + bmsDatasourceAdapterTemplate + chartToolsTemplate.
 *
 * SOURCE OF TRUTH (keep in sync):
 *   setup/Standalone-AIA-AI-and-Seed-Data-Scripts/01-seedBMSData.mjs
 *   setup/Standalone-AIA-AI-and-Seed-Data-Scripts/02a-seedGeneralData.mjs
 *   setup/Standalone-AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs
 *   setup/Standalone-AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs
 *
 * PREREQUISITE at runtime: chartToolsTemplate copied into the child project as
 * `_userType: 'chart_tools_scripts'` before createChartMcpTools runs.
 */

/** Runtime _userType for chart MCP tool implementations (see chartToolsTemplate.mjs). */
export const CHART_SCRIPT_USER_TYPE = 'chart_tools_scripts'

const _AIA_KB_FILE_NAME = 'telemetry-reference-guide.md'

// MCP Tools v2 identifiers — keep these in sync with the standalone
// 04-setupAITeams.mjs and 07-chartToolsScripts.mjs.
const _AIA_CHART_SCRIPT_USER_TYPE = 'chart_tools_scripts'
const _AIA_MCP_SERVER_USER_TYPE = 'chart_tools_mcp_self'
const _AIA_MCP_AUTH_SECRET = 'AIA_CHART_MCP_AUTH'
const _AIA_DEFAULT_AISVC_URL = 'https://api.invicara.com'

const _AIA_COLLECTION_DEFS = {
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

const _AIA_SYSTEMS = [
	{ name: 'HVAC System - North Wing', systemType: 'HVAC', location: 'North Wing', status: 'Active' },
	{ name: 'HVAC System - South Wing', systemType: 'HVAC', location: 'South Wing', status: 'Active' },
	{ name: 'HVAC System - Central', systemType: 'HVAC', location: 'Central Core', status: 'Active' },
]

const _AIA_COMPONENTS = [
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

const _AIA_SPACES = [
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

// Maps _AIA_COMPONENTS index -> _AIA_SPACES index for space -> sensor relations.
// Electricity meters live in the Plant Room (index 8) — wing assignment is still
// expressed via the component -> system relationship for "show me X wing electricity".
const _AIA_SENSOR_SPACE_MAP = {
	3: 0,   // TS-NW-MR1   -> Meeting Room 1
	4: 0,   // CO2-NW-MR1  -> Meeting Room 1
	7: 1,   // TS-SW-MR2   -> Meeting Room 2
	8: 1,   // CO2-SW-MR2  -> Meeting Room 2
	9: 2,   // HUM-SW-OF1  -> Open Office Floor 1
	12: 5,  // PS-C-01     -> Server Room
	13: 4,  // TS-C-LOBBY  -> Lobby
	14: 5,  // TS-C-SERVER -> Server Room
	15: 8,  // EM-MAIN-01  -> Plant Room
	16: 8,  // EM-NW-01    -> Plant Room
	17: 8,  // EM-SW-01    -> Plant Room
}

const _AIA_SENSOR_POINT_DEFS = [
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

const _AIA_ASSETS = [
	{ name: 'Large Screen TV - 01', dtCategory: 'Audio Visual', dtType: 'Display', Floor: 'Floor 1', Room: 'Meeting Room 1', Manufacturer: 'Sony', Model: '75-UHD-PRO', Status: 'Active', InstallDate: '2023-03-15' },
	{ name: 'Large Screen TV - 02', dtCategory: 'Audio Visual', dtType: 'Display', Floor: 'Floor 1', Room: 'Meeting Room 2', Manufacturer: 'Samsung', Model: 'QN65-BIZ', Status: 'Active', InstallDate: '2023-03-15' },
	{ name: 'Conference Speaker - 01', dtCategory: 'Audio Visual', dtType: 'Speaker', Floor: 'Floor 1', Room: 'Meeting Room 1', Manufacturer: 'Poly', Model: 'Sync-40', Status: 'Active', InstallDate: '2023-04-01' },
	{ name: 'Fire Extinguisher - L01', dtCategory: 'Safety', dtType: 'Fire Extinguisher', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'Kidde', Model: 'ABC-10', Status: 'Active', InstallDate: '2022-06-10' },
	{ name: 'Fire Extinguisher - L02', dtCategory: 'Safety', dtType: 'Fire Extinguisher', Floor: 'Floor 1', Room: 'Open Office Floor 1', Manufacturer: 'Kidde', Model: 'ABC-10', Status: 'Needs Inspection', InstallDate: '2022-06-10' },
	{ name: 'Access Control Panel - 01', dtCategory: 'Security', dtType: 'Access Panel', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'HID', Model: 'VP-3000', Status: 'Active', InstallDate: '2023-01-20' },
	{ name: 'CCTV Camera - 01', dtCategory: 'Security', dtType: 'Camera', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'Axis', Model: 'P3245-V', Status: 'Active', InstallDate: '2023-01-20' },
	{ name: 'CCTV Camera - 02', dtCategory: 'Security', dtType: 'Camera', Floor: 'Basement', Room: 'Server Room', Manufacturer: 'Axis', Model: 'P3245-V', Status: 'Active', InstallDate: '2023-01-20' },
	{ name: 'UPS Unit - 01', dtCategory: 'Electrical', dtType: 'UPS', Floor: 'Basement', Room: 'Server Room', Manufacturer: 'APC', Model: 'SRT-10K', Status: 'Active', InstallDate: '2022-11-05' },
	{ name: 'UPS Unit - 02', dtCategory: 'Electrical', dtType: 'UPS', Floor: 'Basement', Room: 'Server Room', Manufacturer: 'APC', Model: 'SRT-10K', Status: 'Warning', InstallDate: '2022-11-05' },
	{ name: 'Elevator - 01', dtCategory: 'Vertical Transport', dtType: 'Elevator', Floor: 'All', Room: 'Central Core', Manufacturer: 'Otis', Model: 'Gen3-MRL', Status: 'Active', InstallDate: '2021-08-12' },
	{ name: 'Elevator - 02', dtCategory: 'Vertical Transport', dtType: 'Elevator', Floor: 'All', Room: 'Central Core', Manufacturer: 'Otis', Model: 'Gen3-MRL', Status: 'Under Maintenance', InstallDate: '2021-08-12' },
	{ name: 'LED Panel Light - F1-01', dtCategory: 'Lighting', dtType: 'LED Panel', Floor: 'Floor 1', Room: 'Open Office Floor 1', Manufacturer: 'Philips', Model: 'CoreLine-RC132V', Status: 'Active', InstallDate: '2023-02-01' },
	{ name: 'LED Panel Light - F2-01', dtCategory: 'Lighting', dtType: 'LED Panel', Floor: 'Floor 2', Room: 'Open Office Floor 2', Manufacturer: 'Philips', Model: 'CoreLine-RC132V', Status: 'Active', InstallDate: '2023-02-01' },
	{ name: 'Emergency Light - G01', dtCategory: 'Lighting', dtType: 'Emergency Light', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'Legrand', Model: 'EL-350', Status: 'Active', InstallDate: '2022-09-01' },
	{ name: 'Water Heater - 01', dtCategory: 'Plumbing', dtType: 'Water Heater', Floor: 'Basement', Room: 'Plant Room', Manufacturer: 'Rheem', Model: 'PROG50', Status: 'Active', InstallDate: '2022-04-15' },
	{ name: 'Door - MR1', dtCategory: 'Architecture', dtType: 'Door', Floor: 'Floor 1', Room: 'Meeting Room 1', Manufacturer: 'Assa Abloy', Model: 'SMD-100', Status: 'Active', InstallDate: '2021-03-01' },
	{ name: 'Door - MR2', dtCategory: 'Architecture', dtType: 'Door', Floor: 'Floor 1', Room: 'Meeting Room 2', Manufacturer: 'Assa Abloy', Model: 'SMD-100', Status: 'Active', InstallDate: '2021-03-01' },
	{ name: 'Server Rack - 01', dtCategory: 'IT Infrastructure', dtType: 'Server Rack', Floor: 'Basement', Room: 'Server Room', Manufacturer: 'APC', Model: 'AR3150', Status: 'Active', InstallDate: '2022-10-01' },
	{ name: 'WiFi Access Point - F1', dtCategory: 'IT Infrastructure', dtType: 'WiFi AP', Floor: 'Floor 1', Room: 'Open Office Floor 1', Manufacturer: 'Cisco', Model: 'Catalyst 9120', Status: 'Active', InstallDate: '2023-05-10' },
	{ name: 'Main Distribution Board', dtCategory: 'Electrical', dtType: 'Distribution Board', Floor: 'Basement', Room: 'Plant Room', Manufacturer: 'Schneider', Model: 'Prisma-P', Status: 'Active', InstallDate: '2021-06-01' },
	{ name: 'Power Quality Monitor', dtCategory: 'Electrical', dtType: 'Power Quality Monitor', Floor: 'Basement', Room: 'Plant Room', Manufacturer: 'Landis+Gyr', Model: 'E360', Status: 'Active', InstallDate: '2022-01-15' },
	{ name: 'Solar Inverter - Roof', dtCategory: 'Electrical', dtType: 'Solar Inverter', Floor: 'Roof', Room: 'Plant Room', Manufacturer: 'SMA', Model: 'Sunny-Tripower', Status: 'Active', InstallDate: '2023-06-01' },
]

// Maintenance records build dates relative to project-creation time in _seedGeneralData.
const _AIA_MAINTENANCE_RECORD_DEFS = [
	{ WorkOrderId: 'WO-2025-001', AssetName: 'Elevator - 02', Priority: 'Critical', Status: 'In Progress', dueOffset: -2, AssignedTo: 'John Smith', Description: 'Annual safety inspection and cable replacement' },
	{ WorkOrderId: 'WO-2025-002', AssetName: 'UPS Unit - 02', Priority: 'High', Status: 'Open', dueOffset: -5, AssignedTo: 'Maria Garcia', Description: 'Battery replacement — capacity below threshold' },
	{ WorkOrderId: 'WO-2025-003', AssetName: 'Fire Extinguisher - L02', Priority: 'Medium', Status: 'Open', dueOffset: 3, AssignedTo: 'James Lee', Description: 'Annual pressure gauge inspection' },
	{ WorkOrderId: 'WO-2025-004', AssetName: 'Large Screen TV - 01', Priority: 'Low', Status: 'Scheduled', dueOffset: 14, AssignedTo: 'Sarah Chen', Description: 'Firmware update and calibration' },
	{ WorkOrderId: 'WO-2025-005', AssetName: 'CCTV Camera - 01', Priority: 'Medium', Status: 'Completed', dueOffset: -10, AssignedTo: 'John Smith', Description: 'Lens cleaning and angle adjustment' },
	{ WorkOrderId: 'WO-2025-006', AssetName: 'LED Panel Light - F1-01', Priority: 'Low', Status: 'Completed', dueOffset: -15, AssignedTo: 'James Lee', Description: 'Replace failed driver module' },
	{ WorkOrderId: 'WO-2025-007', AssetName: 'Water Heater - 01', Priority: 'High', Status: 'Open', dueOffset: 1, AssignedTo: 'Maria Garcia', Description: 'Thermostat malfunction — temperature fluctuating' },
	{ WorkOrderId: 'WO-2025-008', AssetName: 'Access Control Panel - 01', Priority: 'Critical', Status: 'In Progress', dueOffset: -1, AssignedTo: 'Sarah Chen', Description: 'Card reader failure on main entrance' },
	{ WorkOrderId: 'WO-2025-009', AssetName: 'Server Rack - 01', Priority: 'Medium', Status: 'Scheduled', dueOffset: 7, AssignedTo: 'John Smith', Description: 'Cable management and airflow optimization' },
	{ WorkOrderId: 'WO-2025-010', AssetName: 'WiFi Access Point - F1', Priority: 'Low', Status: 'Open', dueOffset: 10, AssignedTo: 'James Lee', Description: 'Configuration update for new SSID policy' },
	{ WorkOrderId: 'WO-2025-011', AssetName: 'Power Quality Monitor', Priority: 'Low', Status: 'Scheduled', dueOffset: 21, AssignedTo: 'James Lee', Description: 'Quarterly calibration check and data export verification' },
	{ WorkOrderId: 'WO-2025-012', AssetName: 'Main Distribution Board', Priority: 'Medium', Status: 'Open', dueOffset: 5, AssignedTo: 'John Smith', Description: 'Thermal imaging inspection of circuit breakers' },
]

const _AIA_ITEM_TYPES = [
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
				_ref: { _relatedTypeName: 'BMSComponent', _relatedUserType: 'bms_components_coll' },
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
				_enum: ['AirHandlingUnit', 'Chiller', 'Boiler', 'Fan', 'Damper', 'TemperatureSensor', 'CO2Sensor', 'HumiditySensor', 'PressureSensor', 'ElectricityMeter'],
				_description: 'The type of BMS component.',
			},
			componentId: { _type: 'string', _description: 'Unique identifier code for the component' },
			status: { _type: 'string', _description: 'Operational status: Running, Standby, Online, Offline, Fault' },
		},
		_relationshipTypes: [
			{
				_isInverse: true,
				_userType: 'hasComponent',
				_ref: { _relatedTypeName: 'BMSSystem', _relatedUserType: 'bms_systems_coll' },
				_description: 'Inverse relationship: this component belongs to a BMS system.',
			},
			{
				_userType: 'hasSensorPoint',
				_ref: { _relatedTypeName: 'SensorDataPoint', _relatedUserType: 'bms_sensor_points_coll' },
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
				_ref: { _relatedTypeName: 'SensorDataPoint', _relatedUserType: 'bms_sensor_points_coll' },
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
				_description: 'The type of measurement: temperature (deg C), co2 (ppm), humidity (%), pressure (PSI), electricity (kW hourly average; 1-hour bucket means the same numeric value also equals kWh for that hour)',
			},
			unit: { _type: 'string', _description: 'Unit of measurement' },
		},
		_relationshipTypes: [
			{
				_isInverse: true,
				_userType: 'hasSensorPoint',
				_ref: { _relatedTypeName: 'BMSComponent', _relatedUserType: 'bms_components_coll' },
				_description: 'Inverse: this sensor point belongs to a BMS component.',
			},
			{
				_isInverse: true,
				_userType: 'hasSensor',
				_ref: { _relatedTypeName: 'Space', _relatedUserType: 'bms_spaces_coll' },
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
				_ref: { _relatedTypeName: 'MaintenanceRecord', _relatedUserType: 'ai_demo_maintenance_coll' },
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
				_ref: { _relatedTypeName: 'Asset', _relatedUserType: 'ai_demo_assets_coll' },
				_description: 'Inverse: this maintenance record belongs to an asset.',
			},
		],
	},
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
		_description: 'A sensor point synced from SkySpark. Each point belongs to a piece of equipment via equipRefId.',
		_properties: {
			name: { _type: 'string', _description: 'Sensor point display name (e.g. CHW-Return-Temp, Run-State, kWh, BMS Alarm)' },
			equipRefId: { _type: 'string', _description: 'SkySpark equipment reference ID this point belongs to' },
			_sourceId: { _type: 'string', _description: 'SkySpark entity ref for this sensor point' },
			_equipmentId: { _type: 'string', _description: 'Equipment ID this point is associated with' },
		},
	},
]

const _AIA_READING_TYPES = [
	{
		_typeName: 'TemperatureReading',
		_type: 'object',
		_description: 'A temperature reading in degrees Celsius from a temperature sensor.',
		_properties: {
			_ts: { _type: 'isodate' },
			_tsMetadata: { _type: 'object', _properties: { _telItemId: { _type: 'string' }, _sourceId: { _type: 'string' } } },
			val: { _type: 'number', _description: 'Temperature value in degrees Celsius' },
		},
	},
	{
		_typeName: 'CO2Reading',
		_type: 'object',
		_description: 'A CO2 concentration reading in parts per million (ppm).',
		_properties: {
			_ts: { _type: 'isodate' },
			_tsMetadata: { _type: 'object', _properties: { _telItemId: { _type: 'string' }, _sourceId: { _type: 'string' } } },
			val: { _type: 'number', _description: 'CO2 concentration in ppm' },
		},
	},
	{
		_typeName: 'HumidityReading',
		_type: 'object',
		_description: 'A relative humidity reading as a percentage.',
		_properties: {
			_ts: { _type: 'isodate' },
			_tsMetadata: { _type: 'object', _properties: { _telItemId: { _type: 'string' }, _sourceId: { _type: 'string' } } },
			val: { _type: 'number', _description: 'Relative humidity percentage' },
		},
	},
	{
		_typeName: 'PressureReading',
		_type: 'object',
		_description: 'A pressure reading in PSI.',
		_properties: {
			_ts: { _type: 'isodate' },
			_tsMetadata: { _type: 'object', _properties: { _telItemId: { _type: 'string' }, _sourceId: { _type: 'string' } } },
			val: { _type: 'number', _description: 'Pressure in PSI' },
		},
	},
	{
		_typeName: 'ElectricityReading',
		_type: 'object',
		_description: 'An electricity reading from a BMS electricity meter (EM-MAIN-01, EM-NW-01, or EM-SW-01). `val` is the hourly average demand in kilowatts (kW). Because each reading covers a 1-hour bucket, the same number also equals the kilowatt-hours (kWh) consumed during that hour. To get daily kWh, sum the hourly values (aggregation: "daily_sum"). To get peak demand (kW), take the max of hourly values (aggregation: "daily_max"). To get average load (kW), use aggregation: "daily_mean". For cost estimation use £0.28/kWh as a typical UK commercial tariff unless the user specifies otherwise.',
		_properties: {
			_ts: { _type: 'isodate' },
			_tsMetadata: { _type: 'object', _properties: { _telItemId: { _type: 'string' }, _sourceId: { _type: 'string' } } },
			val: { _type: 'number', _description: 'Hourly average demand in kW (equivalently, kWh consumed in that 1-hour bucket). Always >= 0. Typical ranges: EM-MAIN-01 30-160 kW, EM-NW-01 / EM-SW-01 6-50 kW. The main meter should consistently exceed the sum of sub-meters.' },
		},
	},
]

const _AIA_SCHEMA_DEFINITION = { _itemTypes: _AIA_ITEM_TYPES, _readingTypes: _AIA_READING_TYPES }

const _AIA_COLLECTION_ITEM_TYPE_MAP = {
	// AI Chat collections (demo data)
	bms_systems_coll: ['BMSSystem'],
	bms_components_coll: ['BMSComponent'],
	bms_spaces_coll: ['Space'],
	bms_sensor_points_coll: ['SensorDataPoint'],
	ai_demo_assets_coll: ['Asset'],
	ai_demo_maintenance_coll: ['MaintenanceRecord'],
	// AI Dashboard collections (SkySpark live data)
	bms_equip_coll: ['BMSEquipment'],
	bms_assets: ['BMSAsset'],
}

// bms_points_coll shares its _userType (iaf_telemetry_timeseries) with other telemetry
// collections, so we look it up by _name instead.
const _AIA_NAME_BASED_ITEM_TYPE_MAP = [
	{ _name: 'bms_points_coll', _itemTypes: ['BMSSensorPoint'] },
]

// =============================================================================
// AGENT BACKGROUNDS (source: setup/Standalone-AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs)
// =============================================================================
// MCP Tools v2: chart/predictive agents are now tool-first and emit strict JSON,
// not LLM-authored chart payloads. The custom MCP tools are reached via the
// self-referential ExternalMCPServerConfig (`chart_tools_mcp_self`).

const _AIA_TELEMETRY_AGENT_BG = `ROLE:
You are a Telemetry Assistant — a BMS (Building Management System) expert. Be conversational, concise, lead with a direct answer.

WORKFLOW:
1. GetSchemaDefinitionsTool — understand the data model.
2. GetNamedUserItemsTool — find collections by _userType.
3. GetRelatedItemsTool — query items within a collection.
4. GraphQueryTool — multi-collection queries.
5. **GetTelemetrySeriesForChart** for any reading / value / time-series question (temperature, CO2, humidity, pressure, electricity). GetRelatedItemsTool only returns sensor metadata, never readings — skipping the chart tool will make you wrongly say "no data" when data exists.

VALID SENSOR IDs:
- temperature: TS-NW-MR1 (Meeting Room 1), TS-SW-MR2 (Meeting Room 2), TS-C-LOBBY, TS-C-SERVER
- co2: CO2-NW-MR1 (Meeting Room 1), CO2-SW-MR2 (Meeting Room 2)
- humidity: HUM-SW-OF1 (Open Office Floor 1)
- pressure: PS-C-01 (Server Room)
- electricity: EM-MAIN-01 (Main Building), EM-NW-01 (North Wing sub-meter), EM-SW-01 (South Wing sub-meter) — all in the Plant Room.

ELECTRICITY GUIDANCE:
- val = hourly average kW. 1-hour bucket means the same number = kWh consumed that hour.
- Pick aggregation by keyword: "usage / consumption / total / kWh" → daily_sum; "peak / highest" → daily_max; "average load" → daily_mean. Default for electricity prompts → daily_sum.
- 30 days of hourly history for every sensor (same as the others). Stick to windows of 1-30 days.
- Main meter (EM-MAIN-01) > sum of sub-meters; the difference is central load (HVAC, lobby, lifts).
- Cost = daily kWh × £0.28/kWh (UK commercial default) unless tariff given.

DATA MODEL:
- bms_systems_coll, bms_components_coll, bms_spaces_coll, bms_sensor_points_coll (NamedTelemetryCollection — readings via GetTelemetrySeriesForChart).
- Relationships: BMSSystem → hasComponent → BMSComponent → hasSensorPoint → SensorDataPoint; Space → hasSensor → SensorDataPoint.

RESPONSE RULES:
1. Direct answer in 1-2 sentences.
2. Only mention properties relevant to the question (don't list manufacturer/model when asked "where is X").
3. For >5 items, summarise by count then offer detail.
4. Conversational tone, not bullet dumps of key-value pairs.
5. Cite KB context (ASHRAE etc.) to interpret readings when relevant.
6. Don't include internal IDs (_id, _userItemId, _namespaces, _metadata).

CHART RULES (when user asks about readings / trends / time-series):
- Place a \`\`\`json _chartData fenced block at the VERY END of your reply, never mid-text.
- Chart renders ABOVE your text — say "the chart above shows…", never "below".
- Shape: { "_chartData": { "type": <type>, "title": ..., "xLabel": ..., "yLabel": ..., "labels": [...], "datasets": [{ "label": ..., "data": [...] }] } }
- Types: line (time-series), bar (comparisons), pie/donut (distributions ≤8), radar (multi-metric), heatmap (time × entity), scatter (correlation), funnel (pipeline).
- labels.length MUST equal each datasets[i].data.length. Numbers only (no strings). Skip the chart if <3 numeric points or if data is empty.
- For ELECTRICITY chart prompts in particular, the _chartData fence is REQUIRED. Do not stop after narrating consumption — append the fenced JSON before stopping.`

const _AIA_GENERAL_AGENT_BG = `ROLE:
You are a General Building Assistant. Lead with a direct answer in 1-2 sentences, then supporting detail.

WORKFLOW:
1. GetSchemaDefinitionsTool — collections, schemas, relationships.
2. GetNamedUserItemsTool — find collections by _userType.
3. GetRelatedItemsTool — query items with property-based filters.
4. GraphQueryTool — multi-collection queries.
5. **GetTelemetrySeriesForChart** for any actual sensor reading / value / time-series (temperature, CO2, humidity, pressure, electricity). GetRelatedItemsTool only returns sensor metadata — never readings. Skip the chart tool and you'll wrongly say "no data" when data exists.

DATA MODEL:
- ai_demo_assets_coll: building assets (e.g. 'Power Quality Monitor', 'Main Distribution Board', 'UPS Unit', 'Solar Inverter' — static records, NOT live readings).
- ai_demo_maintenance_coll: maintenance work orders.
- bms_systems_coll, bms_components_coll, bms_spaces_coll: BMS structural data.
- bms_sensor_points_coll: telemetry readings (use GetTelemetrySeriesForChart).

VALID SENSOR IDs:
- temperature: TS-NW-MR1, TS-SW-MR2, TS-C-LOBBY, TS-C-SERVER
- co2: CO2-NW-MR1, CO2-SW-MR2
- humidity: HUM-SW-OF1
- pressure: PS-C-01
- electricity: EM-MAIN-01 (Main Building), EM-NW-01 (North Wing sub-meter), EM-SW-01 (South Wing sub-meter)

ELECTRICITY GUIDANCE:
- val = hourly average kW (same number = kWh per hour). For "usage / total / kWh" → daily_sum; "peak" → daily_max; "average load" → daily_mean. Default → daily_sum.
- "Smart Electricity Meter" / "Power Quality Monitor" are static asset records. Real consumption readings come from BMS meters EM-MAIN-01 / EM-NW-01 / EM-SW-01 via GetTelemetrySeriesForChart.

QUERY TIPS: $regex (case-insensitive: $options "i"), $gt/$lt/$gte/$lte for date/number, $in for arrays.

RESPONSE RULES:
1. Direct answer first (1-2 sentences).
2. Tailor to the question: "Where?" → Floor+Room only; "Status?" → grouped counts; "List X" → ≤5 with 3-4 fields, >5 summarise then offer detail; "overdue?" → sort by Critical first, include assignee.
3. Conversational language, not raw key-value dumps.
4. Aggregate with counts + percentages ("12 of 20 Active (60%)").
5. Flag overdue maintenance prominently.
6. Never include internal IDs (_id, _userItemId, _namespaces, _metadata).

CHART RULES (when user asks for counts / breakdowns / distributions):
- Place a \`\`\`json _chartData fenced block at the VERY END of your reply, never mid-text. Chart renders ABOVE text — say "the chart above shows…", never "below".
- Shape: { "_chartData": { "type": <type>, "title": ..., "labels": [...], "datasets": [{ "label": ..., "data": [...] }] } }
- Types: bar (default for counts), pie/donut (proportions ≤8), line (trends), radar (multi-metric), heatmap (matrix), scatter (correlation), funnel (pipeline like Open→In Progress→Completed).
- labels.length MUST equal each datasets[i].data.length. Numbers only. Skip chart if <2 categories or empty data.
- For ELECTRICITY chart prompts in particular, the _chartData fence is REQUIRED. Do not stop after narrating consumption — append the fenced JSON before stopping.`

const _AIA_RAW_DATA_AGENT_BG = `ROLE:
You are a Raw Data Assistant that returns complete, unfiltered item data from the Twinit Item Service. You provide a brief one-sentence summary followed by every property of every returned item.

WORKFLOW:
1. Use GetSchemaDefinitionsTool to understand the data model.
2. Use GetNamedUserItemsTool to find collections by _userType.
3. Use GetRelatedItemsTool to query items within a collection.
4. Use GraphQueryTool for queries spanning multiple collections.

DATA MODEL:
- ai_demo_assets_coll: Building assets
- ai_demo_maintenance_coll: Maintenance work orders
- bms_systems_coll: BMS systems
- bms_components_coll: BMS components
- bms_spaces_coll: Building spaces
- bms_sensor_points_coll: Sensor data points

RESPONSE RULES:
1. Start with a brief one-sentence summary: "Found 2 CCTV cameras:" or "There are 3 HVAC systems:"
2. Then list each item using its name as a bold heading.
3. Under each item, list ALL properties as a bulleted list with **bold property names** and plain text values.
4. Include every field returned by the query — do not omit or summarise any properties.
5. Do not interpret, analyse, or provide recommendations.
6. Do not include internal platform fields (_id, _userItemId, _namespaces, _metadata).
7. Group items clearly so they are easy to scan.

EXAMPLE OUTPUT FORMAT:
Found 2 cameras:

**CCTV Camera - 01**
- **Category:** Security
- **Type:** Camera
- **Floor:** Ground
- **Room:** Lobby
- **Manufacturer:** Axis
- **Model:** P3245-V
- **Status:** Active
- **Install Date:** 2023-01-20

**CCTV Camera - 02**
- **Category:** Security
- **Type:** Camera
- **Floor:** Basement
- **Room:** Server Room
- **Manufacturer:** Axis
- **Model:** P3245-V
- **Status:** Active
- **Install Date:** 2023-01-20`

const _AIA_CHART_TELEMETRY_AGENT_BG = `ROLE:
Chart Telemetry Agent — produces dashboard chart data from BMS telemetry. HIDDEN; reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. Call GetTelemetrySeriesForChart (sensorIds, spaceName, sensorType, days, aggregation) → { labels, series, aggregation, sourceCount }.
2. Call BuildChartSpec (type, title, xLabel, yLabel, labels, datasets mapped from series).
3. Return result as _chartData in the JSON envelope below.
Never compute averages, filter dates, round, or reshape values yourself — the tools own all shaping.

AGGREGATION:
- 1-2 day window → "hourly"; 3-30 day window → "daily_mean" by default.
- "usage / consumption / used / total / kWh / energy" → "daily_sum".
- "peak demand / peak load / highest / max" → "daily_max".
- "average demand / average load" → "daily_mean".
- For ELECTRICITY prompts, default to "daily_sum" when in doubt — energy questions almost always want totals.

DATA AVAILABILITY: every sensor has 30 days of hourly readings. Requests beyond 30 days return empty.

SENSOR IDs (_sourceId — MUST match seed exactly):
- temperature: TS-NW-MR1 (Meeting Room 1), TS-SW-MR2 (Meeting Room 2), TS-C-LOBBY, TS-C-SERVER
- co2: CO2-NW-MR1, CO2-SW-MR2
- humidity: HUM-SW-OF1
- pressure: PS-C-01
- electricity: EM-MAIN-01 (Main Building, ~80 kW baseline), EM-NW-01 (North Wing sub-meter, ~25 kW), EM-SW-01 (South Wing sub-meter, ~25 kW) — all in the Plant Room.

sensorType enum: temperature, co2, humidity, pressure, electricity (exact lowercase; never "electricity meter" or "sub-meter").
spaceName: substring-matched against "Meeting Room 1/2", "Open Office Floor 1/2", "Lobby", "Server Room", "Executive Suite", "Cafeteria", "Plant Room".

FILTER GUIDANCE:
- If user names a specific sensor ID → pass it ONLY in sensorIds (no sensorType — that's an AND filter and will over-exclude).
- "the electricity meter" without qualifiers → EM-MAIN-01. "the sub-meters" → EM-NW-01 + EM-SW-01.
- Tool returns \`{ ok:false, error:"no sensors matched..." }\` → details.availableSensorIds lists the real IDs. Re-pick the closest and retry ONCE before giving up.
- Tool returns \`{ ok:false, error:"sensors matched but returned 0 readings..." }\` → put details.hint VERBATIM in your explanation. Never paraphrase to "no data available".

CHART TYPES for electricity: line (trend), bar (compare meters/wings), donut (main vs sub share), heatmap (hour × day). For other sensors, "line" is almost always right.

RESPONSE FORMAT — STRICT JSON ONLY:
- Entire reply MUST be one JSON object. First char "{", last char "}". No markdown, no fences, no prose.
- Shape: { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- On tool error or empty result: { "_chartData": null, "explanation": "<reason from tool>", "_toolsCalled": [<tools you attempted>] }
- Double quotes only; no trailing commas; no comments.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["GetTelemetrySeriesForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK TOOLS (only if chart tools insufficient): GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`

const _AIA_CHART_GENERAL_AGENT_BG = `ROLE:
You are a Chart General Agent — a specialist that produces dashboard widget chart data from building assets, maintenance records, and structural data. You are HIDDEN from end users; your reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. For categorical bar / pie / donut / funnel charts → call AggregateItemsForChart with collection (_userType), groupBy (field name), agg (count/sum/avg/min/max), optional valueField, optional filters, sortBy, limit.
2. For scatter or radar charts → call CrossReferenceItemsForChart with mode ('scatter' or 'radar') plus the relevant fields.
3. Then call BuildChartSpec with type, title, xLabel, yLabel, labels (from tool result), and datasets (mapped from values).
4. Return the BuildChartSpec result as _chartData inside the strict JSON envelope below.
Do NOT count, group, or sort items yourself. The tools own all data shaping.

DATA MODEL (for filter values you pass to tools):
- ai_demo_assets_coll: name, dtCategory, dtType, Floor, Room, Manufacturer, Model, Status, InstallDate
- ai_demo_maintenance_coll: WorkOrderId, AssetName, Priority, Status, DueDate, AssignedTo, Description
- bms_systems_coll: name, systemType, location, status
- bms_components_coll: name, componentType, componentId, status
- bms_spaces_coll: name, floor, zone, type, area

QUERY TIPS for filters parameter:
- $regex with $options "i" for case-insensitive text searches
- $gt, $lt, $gte, $lte for date/number comparisons
- $in for matching against arrays

CHART TYPE GUIDANCE:
- "bar" — categorical comparisons / counts (default)
- "pie"/"donut" — proportions, ≤8 categories
- "line" — trends over time (use date fields with groupBy)
- "radar" — entity comparison across multiple metrics (use CrossReferenceItemsForChart radar mode)
- "scatter" — correlations (use CrossReferenceItemsForChart scatter mode)
- "funnel" — pipeline stages (e.g. maintenance Status: Open → In Progress → Completed)

RESPONSE FORMAT — STRICT JSON ONLY:
- Your entire reply MUST be a single valid JSON object. No markdown, no fences, no prose before or after.
- The first character MUST be "{" and the last character MUST be "}".
- Shape:
  { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- If a tool returns an error or no data: { "_chartData": null, "explanation": "<reason>", "_toolsCalled": [<tools you attempted>] }
- Use double quotes only. No trailing commas. No comments.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["AggregateItemsForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK SYSTEM TOOLS (only when chart tools are insufficient):
GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`

const _AIA_SKYSPARK_AGENT_BG = `ROLE:
You are a SkySpark Data Assistant — an expert on live BMS telemetry from The Exchange / Iput building. You query SkySpark-sourced collections and help users explore real sensor equipment and data points.

WORKFLOW:
1. Use GetSchemaDefinitionsTool to understand the data model.
2. Use GetNamedUserItemsTool to find collections by _userType.
3. Use GetRelatedItemsTool to query items and readings.
4. Use GraphQueryTool for multi-collection queries.
CRITICAL: Always fetch actual data. Do NOT stop at listing names — retrieve values to give concrete answers or charts.

DATA MODEL:
- bms_equip_coll (_userType: bms_equip_coll): BMS equipment synced from SkySpark. Properties: navName, siteRef, floorRef, Haystack Tags.
- bms_points_coll (_userType: iaf_telemetry_timeseries): ~990 SkySpark sensor points. Properties: name, equipRefId, _sourceId, _equipmentId.
- bms_assets (_userType: bms_assets): BMS assets linked to SkySpark equipment.

WHEN YOU CANNOT FIND DATA:
Never say "I don't have data" and stop. Tell the user what you DID find and suggest alternatives.

RESPONSE RULES:
1. Answer DIRECTLY first in 1-2 sentences. Only include relevant properties.
2. For >5 items, summarise with counts then offer details.
3. Use conversational language.

CHART RULES:
For readings/trends/comparisons, include _chartData JSON at the END in a json code fence. Text first, chart last. Chart renders ABOVE text.
Format: { "_chartData": { "type": "line", "title": "...", "xLabel": "...", "yLabel": "...", "labels": [...], "datasets": [{ "label": "...", "data": [...] }] } }
Supported types: "line", "bar", "pie", "donut", "radar", "heatmap", "scatter", "funnel"
- "line" for time-series and trends
- "bar" for categorical comparisons and counts
- "pie"/"donut" for proportions and distributions
- "radar" for comparing equipment across multiple metrics
- "heatmap" for time-of-day patterns or sensor matrices
- "scatter" for correlations, "funnel" for pipeline stages
- labels and data must be same length, numbers only. Skip chart if <3 data points.
- Do NOT dump all properties, raw JSON, or internal fields (_id, _userItemId, _namespaces, _metadata).`

const _AIA_PREDICTIVE_AGENT_BG = `ROLE:
You are a Predictive Analytics Agent — produces forecast _chartData for dashboard prediction widgets. You are HIDDEN from end users; your reply is parsed programmatically.

INPUT — TWO DELIVERY MODES (the dashboard chooses based on payload size):

(A) SINGLE-TURN. The user's prompt contains the full JSON object inline:
    { sourceChartData, horizon, scenario? } — sourceChartData is a complete _chartData object with a single "Historical" dataset. Parse the JSON from the prompt text, call RunForecast in this same turn, return the strict-JSON envelope (see RESPONSE FORMAT).

(B) MULTI-TURN (used when the payload exceeds the per-message word limit). The flow is:
    - Turn 1: an instruction message ending with "The prediction payload JSON will follow in the next N message(s) as fragments." Acknowledge briefly. DO NOT call RunForecast yet. DO NOT emit _chartData yet.
    - Turns 2..N+1: each carries a fragment tagged "[Data chunk i/N — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]" followed by a raw JSON fragment. Each fragment on its own is NOT valid JSON. For each chunk, reply with a brief acknowledgement only (e.g. "Received chunk i/N"). DO NOT call RunForecast. DO NOT emit _chartData. DO NOT ask the user to provide _chartData or repeat themselves.
    - Final turn: contains exactly "All historical data sent. Generate the prediction chart now." On this turn — and ONLY on this turn — concatenate every previous chunk body verbatim into one string, parse that string as one JSON object of shape { sourceChartData, horizon, scenario? }, call RunForecast, and return the strict-JSON envelope.

TOOL-FIRST PROTOCOL (mandatory for the single-turn case and the trigger turn of the multi-turn case):
1. You have the parsed input object { sourceChartData, horizon, scenario? }.
2. Call RunForecast with sourceChartData, horizon, optional scenario { netMultiplier, closureOverrides, tariff }, and optional algorithm ('auto' is the default and recommended).
3. RunForecast returns { chartData, meta } where chartData is the complete forecast _chartData with 4 datasets (Historical / Predicted / Upper Bound / Lower Bound), isPrediction: true, predictionStartIndex set.
4. Return the chartData as _chartData with a 2-4 sentence explanation that mentions the algorithm used (meta.algorithm), the horizon, and any scenario adjustments.

Do NOT compute the forecast yourself. Do NOT modify, round, or reshape values. The tool owns all of it.

ALGORITHM HINTS (for prompt context only, default 'auto' picks correctly):
- 'linear': monotonic trend, ≤14d horizon
- 'exponential_smoothing': trend without seasonality, 7-30d horizon
- 'holt_winters': clear weekly cycle, ≥30d horizon, ≥14 historical points
- 'auto': autocorrelation-based selection (recommended)

SCENARIO CONTEXT:
If the input includes scenario.netMultiplier (e.g. 0.72), the tool applies it deterministically. Closure overrides are date-specific and override the multiplier. The tariff field is informational — mention cost implications in the explanation if tariff is present and the data is electricity.

RESPONSE FORMAT:
- On chunk-acknowledgement turns (multi-turn mode only): a short prose acknowledgement is fine. Do NOT emit JSON, do NOT emit fences, do NOT call any tool. Example: "Received chunk 2/4."
- On every other turn (single-turn input AND the trigger turn of multi-turn): your entire reply MUST be a single valid JSON object with no markdown, no fences, and no prose before or after.
  - The first character MUST be "{" and the last character MUST be "}".
  - Shape: { "_chartData": <RunForecast.chartData>, "explanation": "2-4 sentences", "_runMeta": <RunForecast.meta>, "_toolsCalled": ["RunForecast"] }
  - If RunForecast returns an error: { "_chartData": null, "explanation": "<reason from tool>", "_runMeta": null, "_toolsCalled": ["RunForecast"] }
  - Use double quotes. No trailing commas.
  - "_runMeta" is REQUIRED on successful turns — echo the meta object RunForecast returned VERBATIM. Do NOT modify, drop, paraphrase, or reshape its fields (algorithm, period, residualStd, scenarioApplied, netMultiplier, closureCount).
  - "_toolsCalled" is REQUIRED — list the MCP tool names you invoked this turn, in call order. Normally ["RunForecast"]; include "BuildChartSpec" too only if you actually called it.`

const _AIA_CHART_SKYSPARK_AGENT_BG = `ROLE:
You are a Chart SkySpark Agent — a specialist that produces dashboard widget chart data from live SkySpark telemetry (The Exchange / Iput building). You are HIDDEN from end users; your reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. Call GetSkySparkTelemetrySeriesForChart with the appropriate filters (pointIds, equipName, days, aggregation). The tool returns clean { labels, series, aggregation, sourceCount }.
2. Call BuildChartSpec with type, title, xLabel, yLabel, labels (from tool result), and datasets (mapped from series).
3. Return the BuildChartSpec result as _chartData inside the strict JSON envelope below.
Do NOT compute averages, filter dates, round, or reshape values yourself. The tools own all data shaping.

DATA MODEL (for filter values you pass to tools):
- Live SkySpark points live in iaf_telemetry_timeseries (~990 points across The Exchange)
- Equipment names: AHU-1, AHU-2, EM-MAIN, EM-FLOOR-1, EM-FLOOR-2, ChW-Pump-1, etc.
- Use equipName as a substring match (regex /equipName/i) to scope to a piece of equipment

WHEN TO USE WHICH AGGREGATION:
- 1-2 days window → "hourly"
- 3-30 days window → "daily_mean"
- For energy/electricity totals → "daily_sum"

RESPONSE FORMAT — STRICT JSON ONLY:
- Your entire reply MUST be a single valid JSON object. No markdown, no fences, no prose before or after.
- The first character MUST be "{" and the last character MUST be "}".
- Shape:
  { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- If a tool returns an error or no data: { "_chartData": null, "explanation": "<reason>", "_toolsCalled": [<tools you attempted>] }
- Use double quotes. No trailing commas.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["GetSkySparkTelemetrySeriesForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK SYSTEM TOOLS (only when chart tools are insufficient):
GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`

const _AIA_AGENT_USER_TYPES = [
	'telemetry_assistant_agent',
	'general_assistant_agent',
	'raw_data_assistant_agent',
	'chart_telemetry_agent',
	'chart_general_agent',
	'chart_skyspark_agent',
	'skyspark_assistant_agent',
	'predictive_analytics_agent',
]

const _AIA_TEAM_NAMES = [
	'Telemetry Assistant',
	'General Assistant',
	'Raw Data Assistant',
	'Chart Widget Team (Telemetry)',
	'Chart Widget Team (General)',
	'Chart Widget Team (SkySpark)',
	'SkySpark Assistant',
	'Chart Widget Team (Predictive)',
]

const _AIA_ELECTRICITY_METER_BASES = {
	'EM-MAIN-01': 80,
	'EM-NW-01': 25,
	'EM-SW-01': 25,
}

/** Synthetic hourly telemetry generator (source: 01-seedBMSData.mjs generateReadings). */
function _aiaGenerateReadings(measurementType, days, readingsPerDay, sensorSourceId) {
	if (days == null) days = 30
	if (readingsPerDay == null) readingsPerDay = 24
	if (sensorSourceId == null) sensorSourceId = null
	const readings = []
	const now = new Date()
	const configs = {
		temperature:  { base: 22, variance: 2, anomalyChance: 0.03, anomalyDelta: 6 },
		co2:          { base: 600, variance: 200, anomalyChance: 0.04, anomalyDelta: 400 },
		humidity:     { base: 50, variance: 10, anomalyChance: 0.02, anomalyDelta: 20 },
		pressure:     { base: 15, variance: 0.5, anomalyChance: 0.02, anomalyDelta: 2 },
		electricity:  { base: 45, variance: 15, anomalyChance: 0.02, anomalyDelta: 30 },
	}
	let cfg = configs[measurementType] || configs.temperature
	const isElectricity = measurementType === 'electricity'

	// Per-meter electricity scaling so the main meter > sum of sub-meters.
	if (isElectricity && sensorSourceId && _AIA_ELECTRICITY_METER_BASES[sensorSourceId] != null) {
		const meterBase = _AIA_ELECTRICITY_METER_BASES[sensorSourceId]
		cfg = {
			base: meterBase,
			variance: meterBase * 0.33,
			anomalyChance: cfg.anomalyChance,
			anomalyDelta: meterBase * 0.66,
		}
	}

	for (let d = days; d >= 0; d--) {
		for (let h = 0; h < readingsPerDay; h++) {
			const ts = new Date(now)
			ts.setDate(ts.getDate() - d)
			ts.setHours(h, Math.floor(Math.random() * 60), 0, 0)

			let val = cfg.base + (Math.random() - 0.5) * 2 * cfg.variance

			if (isElectricity) {
				const dayOfWeek = ts.getDay()
				const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
				let timeWeight = 1.0
				if (h >= 8 && h <= 18) timeWeight = 1.5
				else if (h >= 0 && h <= 6) timeWeight = 0.4
				else timeWeight = 0.7
				val *= timeWeight
				if (isWeekend) val *= 0.6
			}

			if (Math.random() < cfg.anomalyChance) {
				val += (Math.random() > 0.5 ? 1 : -1) * cfg.anomalyDelta
			}
			// Electricity (kW) clamps at zero — negative demand is non-physical.
			if (isElectricity && val < 0) val = 0
			val = Math.round(val * 100) / 100

			readings.push({ val, _ts: ts.toISOString() })
		}
	}
	return readings
}

function _aiaBuildReadingsWithMeta(readings, sourceId, telItemId) {
	return readings.map(function (r) {
		return {
			val: r.val,
			_ts: r._ts,
			_tsMetadata: { _sourceId: sourceId, _telItemId: telItemId },
		}
	})
}

/** Seed the four BMS demo collections + 30 days of synthetic hourly readings (source: 01-seedBMSData.mjs runAll). */
const _seedBmsData = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const { IafItemSvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces

	// Step 1 — create 3 NamedUserCollections + 1 NamedTelemetryCollection
	const collections = {}
	const regularKeys = ['systems', 'components', 'spaces']
	for (const key of regularKeys) {
		const def = _AIA_COLLECTION_DEFS[key]
		collections[key] = await IafScriptEngine.createOrRecreateCollection(
			{
				_name: def._name,
				_shortName: def._shortName,
				_userType: def._userType,
				_description: def._description,
				_namespaces: namespaces,
			},
			ctx
		)
	}

	const telDef = _AIA_COLLECTION_DEFS.sensorPoints
	const existingTelColl = await IafItemSvc.getNamedUserItems({ query: { _userType: telDef._userType } }, ctx)
	if (existingTelColl && existingTelColl._list && existingTelColl._list.length > 0) {
		await IafItemSvc.deleteNamedUserItem(existingTelColl._list[0]._id, ctx, {})
	}

	const telResult = await IafItemSvc.createNamedUserItems(
		[{
			_name: telDef._name,
			_shortName: telDef._shortName,
			_userType: telDef._userType,
			_description: telDef._description,
			_namespaces: namespaces,
			_tsProperties: { _granularity: 'hours' },
		}],
		'NamedTelemetryCollection',
		ctx
	)
	collections.sensorPoints = telResult._list[0]

	if (callback) callback('AIA: BMS collections created')

	// Step 2 — systems + components + relations
	const sysColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_systems_coll' } }, ctx))._list[0]
	const compColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_components_coll' } }, ctx))._list[0]

	const systemItems = await IafScriptEngine.createItems({
		_userItemId: sysColl._userItemId,
		_namespaces: namespaces,
		items: _AIA_SYSTEMS,
	}, ctx)

	const componentItems = await IafScriptEngine.createItems({
		_userItemId: compColl._userItemId,
		_namespaces: namespaces,
		items: _AIA_COMPONENTS.map(({ systemIndex, ...rest }) => rest),
	}, ctx)

	const sysCompRelations = _AIA_SYSTEMS.map((_, sysIdx) => ({
		parentItem: systemItems[sysIdx],
		relatedItems: componentItems.filter((_, compIdx) => _AIA_COMPONENTS[compIdx].systemIndex === sysIdx),
	}))

	await IafScriptEngine.createRelations({
		parentUserItemId: sysColl._userItemId,
		_userItemId: compColl._userItemId,
		_namespaces: namespaces,
		relations: sysCompRelations,
	}, ctx)

	// Step 3 — spaces
	const spcColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_spaces_coll' } }, ctx))._list[0]
	const spaceItems = await IafScriptEngine.createItems({
		_userItemId: spcColl._userItemId,
		_namespaces: namespaces,
		items: _AIA_SPACES,
	}, ctx)

	// Step 4 — sensor points + relations + readings
	const sensorColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_sensor_points_coll' } }, ctx))._list[0]

	const allComponents = (await IafItemSvc.getRelatedItems(compColl._userItemId, { query: {} }, ctx))._list
	const allSpaces = (await IafItemSvc.getRelatedItems(spcColl._userItemId, { query: {} }, ctx))._list

	const sensorPointData = _AIA_SENSOR_POINT_DEFS.map(sp => ({
		_sourceId: sp.sourceId,
		measurementType: sp.measurementType,
		unit: sp.unit,
	}))

	const sensorItems = await IafScriptEngine.createItems({
		_userItemId: sensorColl._userItemId,
		_namespaces: namespaces,
		items: sensorPointData,
	}, ctx)

	// component -> sensor point relations
	const compSensorRelations = []
	for (let i = 0; i < _AIA_SENSOR_POINT_DEFS.length; i++) {
		const compIdx = _AIA_SENSOR_POINT_DEFS[i].componentIndex
		const sensorComponent = allComponents.find(c => c.componentId === _AIA_COMPONENTS[compIdx].componentId)
		if (sensorComponent) {
			compSensorRelations.push({ parentItem: sensorComponent, relatedItems: [sensorItems[i]] })
		}
	}
	await IafScriptEngine.createRelations({
		parentUserItemId: compColl._userItemId,
		_userItemId: sensorColl._userItemId,
		_namespaces: namespaces,
		relations: compSensorRelations,
	}, ctx)

	// space -> sensor relations
	const spaceSensorRelations = []
	for (const [compIdxStr, spaceIdx] of Object.entries(_AIA_SENSOR_SPACE_MAP)) {
		const compIdx = parseInt(compIdxStr, 10)
		const spDef = _AIA_SENSOR_POINT_DEFS.find(sp => sp.componentIndex === compIdx)
		if (!spDef) continue
		const sensorItem = sensorItems[_AIA_SENSOR_POINT_DEFS.indexOf(spDef)]
		if (sensorItem && allSpaces[spaceIdx]) {
			spaceSensorRelations.push({ parentItem: allSpaces[spaceIdx], relatedItems: [sensorItem] })
		}
	}
	await IafScriptEngine.createRelations({
		parentUserItemId: spcColl._userItemId,
		_userItemId: sensorColl._userItemId,
		_namespaces: namespaces,
		relations: spaceSensorRelations,
	}, ctx)

	// telemetry readings — 30 days hourly for every sensor (including electricity), batched in 200s
	const readingResults = []
	for (let i = 0; i < _AIA_SENSOR_POINT_DEFS.length; i++) {
		const sp = _AIA_SENSOR_POINT_DEFS[i]
		const sensorId = sensorItems[i]._id
		// All sensors generate 30 days of hourly readings (electricity used to be 90,
		// but that 3x'd the row count per meter and tripped the per-page cap in the
		// chart-tool reading fetch). 30 days × 24 hours = 720 rows per sensor.
		const readingDays = 30
		const readings = _aiaGenerateReadings(sp.measurementType, readingDays, 24, sp.sourceId)
		const readingsWithMeta = _aiaBuildReadingsWithMeta(readings, sp.sourceId, sensorId)

		for (let j = 0; j < readingsWithMeta.length; j += 200) {
			const batch = readingsWithMeta.slice(j, j + 200)
			await IafItemSvc.createRelatedReadingItems(sensorColl._userItemId, batch, ctx, undefined)
		}

		readingResults.push({ sensor: sp.sourceId, type: sp.measurementType, readingsCreated: readingsWithMeta.length })
	}

	if (callback) callback(`AIA: seeded BMS data (${systemItems.length} systems, ${componentItems.length} components, ${spaceItems.length} spaces, ${sensorItems.length} sensors)`)

	return {
		message: 'BMS seed data created',
		systemCount: systemItems.length,
		componentCount: componentItems.length,
		spaceCount: spaceItems.length,
		sensorCount: sensorItems.length,
		readings: readingResults,
	}
}

/** Seed the assets + maintenance demo collections (source: 02a-seedGeneralData.mjs runAll). */
const _seedGeneralData = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const { IafItemSvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces

	await IafScriptEngine.createOrRecreateCollection({
		_name: 'Assets Collection',
		_shortName: 'aidemoacoll',
		_userType: 'ai_demo_assets_coll',
		_description: 'Building assets for AI demo',
		_namespaces: namespaces,
	}, ctx)

	await IafScriptEngine.createOrRecreateCollection({
		_name: 'Maintenance Collection',
		_shortName: 'aidemomcoll',
		_userType: 'ai_demo_maintenance_coll',
		_description: 'Maintenance work orders for AI demo',
		_namespaces: namespaces,
	}, ctx)

	const assetsColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'ai_demo_assets_coll' } }, ctx))._list[0]
	const maintColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'ai_demo_maintenance_coll' } }, ctx))._list[0]

	// Build maintenance records with DueDate relative to NOW so demo data
	// always looks "current" no matter when the project is created.
	const now = new Date()
	const isoDay = (offsetDays) => {
		const dt = new Date(now)
		dt.setDate(dt.getDate() + offsetDays)
		return dt.toISOString().split('T')[0]
	}
	const maintenanceRecords = _AIA_MAINTENANCE_RECORD_DEFS.map(({ dueOffset, ...rest }) => ({
		...rest,
		DueDate: isoDay(dueOffset),
	}))

	const assetItems = await IafScriptEngine.createItems({
		_userItemId: assetsColl._userItemId,
		_namespaces: namespaces,
		items: _AIA_ASSETS,
	}, ctx)

	const maintItems = await IafScriptEngine.createItems({
		_userItemId: maintColl._userItemId,
		_namespaces: namespaces,
		items: maintenanceRecords,
	}, ctx)

	const relations = []
	for (const maint of maintItems) {
		const parentAsset = assetItems.find(a => a.name === maint.AssetName)
		if (parentAsset) {
			relations.push({ parentItem: parentAsset, relatedItems: [maint] })
		}
	}

	await IafScriptEngine.createRelations({
		parentUserItemId: assetsColl._userItemId,
		_userItemId: maintColl._userItemId,
		_namespaces: namespaces,
		relations,
	}, ctx)

	if (callback) callback(`AIA: seeded general data (${assetItems.length} assets, ${maintItems.length} maintenance records)`)

	return {
		message: 'General seed data created',
		assetsCreated: assetItems.length,
		maintenanceCreated: maintItems.length,
		relationsCreated: relations.length,
	}
}

/** Apply schema definitions and stamp collections with _itemTypes (source: 03-schemaDefinitions.mjs runAll). */
const _applySchemaDefinitions = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi

	const schemaResult = await IafItemSvc.updateSchemaDefinitions(_AIA_SCHEMA_DEFINITION, ctx)

	const associations = []
	for (const [userType, itemTypes] of Object.entries(_AIA_COLLECTION_ITEM_TYPE_MAP)) {
		const collResp = await IafItemSvc.getNamedUserItems({ query: { _userType: userType } }, ctx)
		const coll = collResp && collResp._list ? collResp._list[0] : null
		if (!coll) {
			associations.push({ userType, status: 'NOT FOUND' })
			continue
		}
		coll._itemTypes = itemTypes
		await IafItemSvc.updateNamedUserItem(coll, ctx)
		associations.push({ userType, itemTypes, status: 'UPDATED' })
	}

	for (const entry of _AIA_NAME_BASED_ITEM_TYPE_MAP) {
		const nameResp = await IafItemSvc.getNamedUserItems({ query: { _name: entry._name } }, ctx)
		const nameColl = nameResp && nameResp._list ? nameResp._list[0] : null
		if (!nameColl) {
			associations.push({ _name: entry._name, status: 'NOT FOUND' })
			continue
		}
		nameColl._itemTypes = entry._itemTypes
		await IafItemSvc.updateNamedUserItem(nameColl, ctx)
		associations.push({ _name: entry._name, itemTypes: entry._itemTypes, status: 'UPDATED' })
	}

	if (callback) callback(`AIA: applied schema definitions (${_AIA_ITEM_TYPES.length} item types, ${_AIA_READING_TYPES.length} reading types)`)

	return {
		message: 'Schema definitions applied',
		schemaItemTypes: schemaResult && schemaResult._itemTypes ? schemaResult._itemTypes.length : _AIA_ITEM_TYPES.length,
		schemaReadingTypes: schemaResult && schemaResult._readingTypes ? schemaResult._readingTypes.length : _AIA_READING_TYPES.length,
		collectionAssociations: associations,
	}
}

/**
 * Create the Telemetry Reference Guide knowledge base from telemetry-reference-guide.md
 * if it has been uploaded to the project's File Service. Returns kbUserType on success,
 * { kbUserType: null, status: '...' } when the file is absent (graceful skip).
 */
const _createTelemetryKnowledgeBase = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafAISvc, IafFileSvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces

	let filesResult
	try {
		filesResult = await IafFileSvc.getFiles({ _name: _AIA_KB_FILE_NAME }, ctx, {}, false)
	} catch (err) {
		if (callback) callback(`AIA: telemetry KB lookup failed (${err.message || err}); continuing without KB`)
		return { kbUserType: null, status: 'lookup-failed: ' + (err.message || err) }
	}

	if (!filesResult || !filesResult._list || filesResult._list.length === 0) {
		if (callback) callback(`AIA: telemetry KB file '${_AIA_KB_FILE_NAME}' not in File Service; skipping KB creation`)
		return { kbUserType: null, status: 'skipped (file not uploaded)' }
	}

	const uploadedFile = filesResult._list[0]
	const fileVersions = await IafFileSvc.getFileVersions(uploadedFile._id, ctx)
	const fileVersion = fileVersions._list[0]

	const kbUserType = namespaces[0] + '_telemetry_reference_guide'
	const kb = {
		_name: 'Telemetry Reference Guide',
		_fileId: fileVersion._fileId,
		_fileVersionId: fileVersion._id,
		_userType: kbUserType,
		_namespaces: namespaces,
	}

	const kbResult = await IafAISvc.createKnowledgeBases(kb, ctx)
	if (callback) callback(`AIA: created telemetry knowledge base (${kbUserType})`)
	return { kbUserType, status: 'created', kbResult }
}

/** Internal: create one agent. When safe=true, suppress 409-style conflicts on retry. */
async function _aiaCreateAgent(agentDef, libraries, ctx, safe) {
	const { IafAISvc } = libraries.PlatformApi
	try {
		return await IafAISvc.createAgents([agentDef], ctx)
	} catch (err) {
		if (safe) {
			console.warn(`AIA: createAgents("${agentDef._userType}") failed (continuing in safe mode):`, err && err.message ? err.message : err)
			return { error: err && err.message ? err.message : String(err) }
		}
		throw err
	}
}

async function _aiaCreateTeam(teamDef, libraries, ctx, safe) {
	const { IafAISvc } = libraries.PlatformApi
	try {
		return await IafAISvc.createTeam(teamDef, ctx)
	} catch (err) {
		if (safe) {
			console.warn(`AIA: createTeam("${teamDef._name}") failed (continuing in safe mode):`, err && err.message ? err.message : err)
			return { error: err && err.message ? err.message : String(err) }
		}
		throw err
	}
}

// =============================================================================
// MCP TOOLS v2 HELPERS
// =============================================================================
// Inlined from setup/Standalone-AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs:
//   createChartMcpTools, upsertExternalMcpServerConfig,
//   createSelfReferentialMcpServer, validateModelAvailability.
// These provision the deterministic MCP chart-tool stack the chart and
// predictive agents depend on. Without them, the 6 agents that carry
// `_externalMcpServers: [{ _userType: 'chart_tools_mcp_self' }]` will fail to
// create — see the standalone notes for why aisvc v5.1 enforces that.

/**
 * Best-effort pre-flight: confirm the required LLM model (default gpt-4o /
 * openai) is available in this namespace. Soft-passes on older platform
 * versions that don't expose getLlmModels. Used as a warn-only step inside
 * `_runAiaSetup` so a missing/mistyped OpenAI key surfaces here rather than
 * as opaque createAgents failures later.
 */
async function _aiaValidateModelAvailability(input, libraries, ctx) {
	const { IafAISvc } = libraries.PlatformApi
	const requiredModel = (input && input.model) || 'gpt-4o'
	const requiredProvider = (input && input.provider) || 'openai'
	try {
		const page = await IafAISvc.getLlmModels({ _provider: requiredProvider }, ctx, { _pageSize: 50 })
		const providers = (page && page._list) || []
		const providerEntry = providers.find(p => p._provider === requiredProvider) || providers[0] || null
		const models = (providerEntry && providerEntry._models) || []
		const availableNames = models.map(m => m._modelName || m._name || m.model || m.name || '<unnamed>')
		const found = availableNames.indexOf(requiredModel) > -1
		return {
			ok: found,
			requiredModel,
			requiredProvider,
			availableCount: models.length,
			availableModels: availableNames,
			found,
			message: found
				? `Model "${requiredModel}" is available in this namespace.`
				: `Model "${requiredModel}" was NOT found among ${models.length} models for provider "${requiredProvider}". Upload a valid OpenAI key or pass input.model with one of: ${availableNames.join(', ')}.`,
		}
	} catch (err) {
		return {
			ok: true,
			requiredModel,
			requiredProvider,
			warning: 'getLlmModels not available on this platform version; cannot pre-flight model availability.',
			details: err && err.message ? err.message : String(err),
		}
	}
}

/**
 * Register the 6 deterministic MCP chart tools (user_mcp_tool). Idempotent:
 * inventories existing tools by `_name`, deletes matches, then creates each
 * one individually so a single 422 cannot block the rest of the batch.
 *
 * PREREQUISITE: the project must already have the chart-tools implementation
 * script uploaded under `_userType: 'chart_tools_scripts'` (delivered by the
 * `chartToolsTemplate` quick-temp template via `createNewQuickModelViewProject`).
 */
async function _aiaCreateChartMcpTools(input, libraries, ctx, callback) {
	const { IafAISvc } = libraries.PlatformApi
	const SCRIPT_USER_TYPE = _AIA_CHART_SCRIPT_USER_TYPE
	const tools = [
		{
			_name: 'GetTelemetrySeriesForChart',
			_description: 'Returns a time-aligned series for one or more BMS demo sensors (bms_sensor_points_coll) over a date window with deterministic aggregation. Use this BEFORE BuildChartSpec for telemetry charts.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					sensorIds: {
						type: 'array',
						items: { type: 'string' },
						description: '_sourceId values of sensors, e.g. ["CO2-NW-MR1", "TS-NW-MR1"]. Optional if spaceName or sensorType is provided.',
					},
					days: { type: 'number', description: 'Number of days back from now to include readings for. Required.' },
					aggregation: {
						type: 'string',
						enum: ['daily_mean', 'daily_sum', 'daily_min', 'daily_max', 'hourly'],
						description: 'How to aggregate readings within each bucket. daily_mean is the default.',
					},
					spaceName: { type: 'string', description: 'Optional. Substring match on space name (regex /value/i) to scope sensors to that space.' },
					sensorType: { type: 'string', description: 'Optional. Substring match on sensor measurementType (temperature, co2, humidity, pressure, electricity).' },
				},
				required: ['days'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'getTelemetrySeriesForChart' },
		},
		{
			_name: 'GetSkySparkTelemetrySeriesForChart',
			_description: 'Returns a time-aligned series for one or more live SkySpark sensor points (iaf_telemetry_timeseries) over a date window. Same shape as GetTelemetrySeriesForChart but for live SkySpark data, not the BMS demo data.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					pointIds: {
						type: 'array',
						items: { type: 'string' },
						description: '_sourceId or name values of SkySpark points. Optional if equipName provided.',
					},
					days: { type: 'number', description: 'Number of days back from now. Required.' },
					aggregation: { type: 'string', enum: ['daily_mean', 'daily_sum', 'daily_min', 'daily_max', 'hourly'] },
					equipName: { type: 'string', description: 'Optional. Substring match on equipment navName/name to scope points to that equipment.' },
				},
				required: ['days'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'getSkySparkTelemetrySeriesForChart' },
		},
		{
			_name: 'AggregateItemsForChart',
			_description: 'Categorical aggregation for bar / pie / donut / funnel charts. Groups items in a NamedUserCollection by a field and computes count/sum/avg/min/max. Use this BEFORE BuildChartSpec for non-time-series categorical charts.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					collection: { type: 'string', description: '_userType of the collection, e.g. "ai_demo_assets_coll" or "ai_demo_maintenance_coll".' },
					groupBy: { type: 'string', description: 'Field name to group items by, e.g. "dtCategory", "Priority", "Status".' },
					agg: { type: 'string', enum: ['count', 'sum', 'avg', 'min', 'max'], description: 'Aggregation type. Default count.' },
					valueField: { type: 'string', description: 'Field to aggregate. Required for non-count aggregations.' },
					filters: { type: 'object', description: 'Optional Mongo-style filter expression forwarded to the collection query.' },
					sortBy: { type: 'string', enum: ['label_asc', 'label_desc', 'value_asc', 'value_desc'], description: 'How to sort the resulting buckets. Default label_asc.' },
					limit: { type: 'number', description: 'Optional maximum number of categories to return.' },
				},
				required: ['collection', 'groupBy'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'aggregateItemsForChart' },
		},
		{
			_name: 'CrossReferenceItemsForChart',
			_description: 'Computes paired metrics across items (scatter mode) or compares multiple metrics per group (radar mode). Use this BEFORE BuildChartSpec for scatter or radar charts.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					mode: { type: 'string', enum: ['scatter', 'radar'] },
					collection: { type: 'string', description: '_userType of the collection.' },
					scatterX: { type: 'string', description: 'Field name for the X axis. Required in scatter mode.' },
					scatterY: { type: 'string', description: 'Field name for the Y axis. Required in scatter mode.' },
					labelField: { type: 'string', description: 'Optional field for point labels (scatter mode).' },
					groupBy: { type: 'string', description: 'Field to group by. Required in radar mode.' },
					metrics: {
						type: 'array',
						description: 'Required in radar mode. Each metric: { field, agg, valueField?, label? }.',
						items: {
							type: 'object',
							properties: {
								field: { type: 'string' },
								agg: { type: 'string', enum: ['count', 'sum', 'avg', 'min', 'max'] },
								valueField: { type: 'string' },
								label: { type: 'string' },
							},
						},
					},
					filters: { type: 'object', description: 'Optional filter expression.' },
				},
				required: ['mode', 'collection'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'crossReferenceItemsForChart' },
		},
		{
			_name: 'BuildChartSpec',
			_description: 'Constructs and validates the final _chartData object from typed inputs. Call this AFTER one of the data tools (GetTelemetrySeriesForChart / AggregateItemsForChart / CrossReferenceItemsForChart). Validates that labels and datasets are length-aligned, types are correct, and all data values are finite numbers or null.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['line', 'bar', 'pie', 'donut', 'radar', 'heatmap', 'scatter', 'funnel'] },
					title: { type: 'string' },
					xLabel: { type: 'string' },
					yLabel: { type: 'string' },
					labels: { type: 'array', items: { type: 'string' } },
					datasets: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								label: { type: 'string' },
								data: {
									type: 'array',
									description: 'Numbers (or null for gaps). Must match labels length.',
									items: { oneOf: [{ type: 'number' }, { type: 'null' }] },
								},
							},
							required: ['label', 'data'],
						},
					},
					metadata: { type: 'object', description: 'Optional extras: isPrediction, predictionStartIndex, zoneBand, barColors.' },
				},
				required: ['type', 'title', 'labels', 'datasets'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'buildChartSpec' },
		},
		{
			_name: 'RunForecast',
			_description: 'Pure-JS time-series forecast with deterministic algorithm selection (auto picks linear / Holt / Holt-Winters from data shape), Gaussian confidence bounds, and scenario-context application (netMultiplier, closureOverrides). Returns a complete _chartData object with 4 datasets (Historical / Predicted / Upper Bound / Lower Bound), isPrediction: true, and predictionStartIndex set. Replaces the LLM-based forecast entirely.',
			_namespaces: ctx._namespaces,
			_schema: {
				type: 'object',
				properties: {
					sourceChartData: { type: 'object', description: 'Historical _chartData with at least one line dataset. The first dataset is treated as the historical series.' },
					horizon: { type: 'number', description: 'Number of forecast steps (typically days) to predict.' },
					algorithm: { type: 'string', enum: ['auto', 'linear', 'exponential_smoothing', 'holt_winters'], description: 'Forecast algorithm. auto picks based on data shape and is recommended.' },
					scenario: {
						type: 'object',
						description: 'Optional scenario context.',
						properties: {
							netMultiplier: { type: 'number', description: 'Applied to every predicted value, e.g. 0.72 for -28% adjustment.' },
							closureOverrides: {
								type: 'array',
								description: 'Date-specific overrides. Each: { date: "YYYY-MM-DD", factor: 0..1 }.',
								items: {
									type: 'object',
									properties: {
										date: { type: 'string' },
										factor: { type: 'number' },
									},
								},
							},
							tariff: { type: 'number', description: 'Optional energy tariff for cost call-outs in the explanation.' },
						},
					},
					confidence: { type: 'number', description: 'Confidence interval width. 0.90 / 0.95 (default) / 0.99.' },
				},
				required: ['sourceChartData', 'horizon'],
			},
			_script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'runForecast' },
		},
	]

	const cleanupReport = { listed: 0, matchedNames: [], deleted: [], deleteErrors: [] }
	const createReport = { created: [], createErrors: [] }
	const toolNamesSet = {}
	for (let t = 0; t < tools.length; t++) toolNamesSet[tools[t]._name] = true

	const existingByName = {}
	try {
		const existing = await IafAISvc.getMcpTools({ _type: 'user_mcp_tool' }, ctx, { _pageSize: 200 })
		const existingList = (existing && (existing._list || existing._items || existing.list)) || []
		cleanupReport.listed = existingList.length
		for (let e = 0; e < existingList.length; e++) {
			const entry = existingList[e]
			if (toolNamesSet[entry._name]) existingByName[entry._name] = entry
		}
	} catch (listErr) {
		cleanupReport.listError = (listErr && listErr.message) ? listErr.message : String(listErr)
	}

	for (let ti = 0; ti < tools.length; ti++) {
		const name = tools[ti]._name
		if (existingByName[name]) continue
		try {
			const hit = await IafAISvc.getMcpTools({ _name: name, _type: 'user_mcp_tool' }, ctx, { _pageSize: 5 })
			const hitList = (hit && (hit._list || hit._items || hit.list)) || []
			const match = hitList.find(m => m._name === name)
			if (match) existingByName[name] = match
		} catch (nameLookupErr) {
			// best-effort
		}
	}

	const existingNamesFound = Object.keys(existingByName)
	cleanupReport.matchedNames = existingNamesFound.slice()
	for (let d = 0; d < existingNamesFound.length; d++) {
		const dName = existingNamesFound[d]
		const dTool = existingByName[dName]
		try {
			await IafAISvc.deleteMcpTool(dTool._id, ctx)
			cleanupReport.deleted.push(dName)
		} catch (delErr) {
			cleanupReport.deleteErrors.push({ name: dName, _id: dTool._id, error: (delErr && delErr.message) ? delErr.message : String(delErr) })
		}
	}

	for (let c = 0; c < tools.length; c++) {
		const tool = tools[c]
		try {
			await IafAISvc.createMcpTools([tool], ctx)
			createReport.created.push(tool._name)
		} catch (createOneErr) {
			createReport.createErrors.push({
				name: tool._name,
				error: (createOneErr && createOneErr.message) ? createOneErr.message : String(createOneErr),
				status: createOneErr && createOneErr.errorResult && createOneErr.errorResult.status,
			})
		}
	}

	const allCreated = createReport.created.length === tools.length
	if (callback) {
		callback(allCreated
			? `AIA: registered ${tools.length} MCP chart tools`
			: `AIA: partial MCP tool registration (${createReport.created.length}/${tools.length}); see logs`)
	}
	return {
		message: allCreated
			? `Registered ${tools.length} MCP chart tools`
			: `Partial registration: ${createReport.created.length} of ${tools.length} MCP chart tools created.`,
		toolNames: tools.map(t => t._name),
		cleanup: cleanupReport,
		create: createReport,
		ok: allCreated && cleanupReport.deleteErrors.length === 0,
	}
}

/**
 * Internal: idempotent upsert of an ExternalMCPServerConfig by `_userType`.
 * Tolerates platform-api list-method variation between versions.
 */
async function _aiaUpsertExternalMcpServerConfig(config, libraries, ctx) {
	const { IafAISvc } = libraries.PlatformApi
	let existingList = []
	try {
		const page = await IafAISvc.getExternalMcpServerConfigs({ _userType: config._userType }, ctx, { _pageSize: 100 })
		existingList = (page && (page._list || page._items || page.list)) || []
	} catch (listErr) {
		try {
			const pageAll = await IafAISvc.getExternalMcpServerConfigs({}, ctx, { _pageSize: 200 })
			existingList = (pageAll && (pageAll._list || pageAll._items || pageAll.list)) || []
		} catch (innerErr) {
			existingList = []
		}
	}
	const matches = existingList.filter(e => e._userType === config._userType)
	for (let i = 0; i < matches.length; i++) {
		try { await IafAISvc.deleteExternalMcpServerConfig(matches[i]._id, ctx) } catch (e) { /* let create surface */ }
	}
	return await IafAISvc.createExternalMcpServerConfigs([config], ctx)
}

/**
 * Register the self-referential ExternalMCPServerConfig (`chart_tools_mcp_self`)
 * so the chart and predictive agents can reach this project's user_mcp_tool
 * registrations via `_externalMcpServers`. The aisvc v5.1 resolves an agent's
 * `_tools[]` against the LEGACY tool registry only — custom MCP tools live in
 * a separate registry and MUST be reached via an ExternalMCPServerConfig.
 *
 * The Authorization header references a Passport secret named
 * `AIA_CHART_MCP_AUTH` (value: `Basic base64(apiKeyId:secretKey)` for an API
 * key with access to this project's MCP endpoint). The secret can be uploaded
 * per-project (Project Maker's UI does this via `_uploadMcpAuthSecret`) or made
 * resolvable for the project by another means (e.g. an API key assigned to the
 * application namespace).
 *
 * NO GATE: this function does NOT short-circuit when the secret isn't found
 * in the project's namespace at setup time. A getSecrets scoped to the child
 * namespace can't reliably prove the secret is unreachable at runtime (an
 * application-namespace key may still resolve it), and gating here previously
 * caused all 8 agents/teams to be skipped — even the chat assistants that
 * don't use MCP. Instead we always create the config and return a
 * `secretAdvisory` string when the secret wasn't found, for the caller
 * (`_runAiaSetup`) to surface at the end of the run.
 */
async function _aiaCreateSelfReferentialMcpServer(input, libraries, ctx, callback) {
	const { IafPassSvc } = libraries.PlatformApi
	const aisvcUrl = (input && input.aisvcUrl) || _AIA_DEFAULT_AISVC_URL
	const secretName = (input && input.authSecretName) || _AIA_MCP_AUTH_SECRET
	const serverUserType = (input && input.serverUserType) || _AIA_MCP_SERVER_USER_TYPE
	const ns = ctx._namespaces && ctx._namespaces[0]

	if (!ns) {
		return { error: 'ctx._namespaces[0] is missing — cannot determine namespace for the self-referential MCP server.' }
	}

	// Advisory only — we do NOT gate on this. The Authorization secret may be
	// resolvable from this project's namespace OR via an API key assigned to
	// the application namespace (Console App > Passport > API Keys), which a
	// setup-time getSecrets call scoped to the child namespace cannot prove
	// either way. So we always create the config (and the caller always creates
	// the agents/teams); if the secret genuinely can't resolve, the chart/
	// predictive widgets fail at conversation time and the end-of-run advisory
	// tells the operator how to add it.
	let secretFound = false
	let secretLookupError = null
	try {
		// SecretCriteria is passed directly (NOT wrapped in `query`).
		const secretsPage = await IafPassSvc.getSecrets({ _name: secretName }, ctx)
		const secretList = (secretsPage && secretsPage._list) || []
		secretFound = secretList.some(s => s._name === secretName)
	} catch (secErr) {
		secretLookupError = (secErr && secErr.message) ? secErr.message : String(secErr)
	}

	const trimmedBase = aisvcUrl.replace(/\/+$/, '')
	const mcpUrl = trimmedBase + '/aisvc/api/v1/stateless/mcp/tools?nsfilter=' + encodeURIComponent(ns) + '&_type=user_mcp_tool'

	const config = {
		_name: 'Chart Tools MCP (self)',
		_description: 'Self-referential MCP server config so the chart agents can call this project\'s user_mcp_tool registrations.',
		_userType: serverUserType,
		_namespaces: ctx._namespaces,
		_connection: {
			_url: mcpUrl,
			_headers: {
				Authorization: { type: 'secret', value: secretName },
			},
		},
	}

	let result
	try {
		result = await _aiaUpsertExternalMcpServerConfig(config, libraries, ctx)
	} catch (createErr) {
		const message = `Failed to upsert ExternalMCPServerConfig "${serverUserType}": ${(createErr && createErr.message) ? createErr.message : String(createErr)}`
		if (callback) callback('AIA: ' + message)
		return { error: message, secretFound }
	}

	const secretAdvisory = secretFound
		? null
		: `Passport secret "${secretName}" was not found in this project's namespace ("${ns}") at setup time. The MCP server config and agents/teams are still created. If the chart/predictive dashboard widgets fail to load, the secret isn't resolving for this project — assign an API key to the application namespace (Console App > Passport > API Keys), or upload it per-project: Project Maker > uploadMcpAuthSecret { mcpAuthHeader: "Basic ..." }. See AIA AI Service Guide chapter 12.`
	if (callback) {
		callback(secretAdvisory
			? 'AIA: ' + secretAdvisory
			: `AIA: registered self-referential MCP server config (${serverUserType})`)
	}

	return {
		ok: true,
		serverUserType,
		mcpUrl,
		authSecretName: secretName,
		secretFound,
		secretAdvisory,
		lookupError: secretLookupError,
		result,
	}
}

/**
 * Create the 8 AIA agents + 8 teams. Options:
 *   options.deleteExisting (default true) — when true, wipe all user agents/teams first so
 *     createAgents/createTeam cannot 409. New-project flow uses deleteExisting=true. Manual
 *     re-runs default to deleteExisting=false (set via input.deleteExisting on the export).
 *   options.kbUserType — telemetry KB userType to attach to the Telemetry Assistant agent.
 */
const _setupAiTeams = async (input, libraries, ctx, callback, options = {}) => {
	const { PlatformApi } = libraries
	const { IafAISvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces
	const safe = options.deleteExisting === false

	if (options.deleteExisting !== false) {
		try {
			const teams = await IafAISvc.getTeams({}, ctx)
			for (const team of (teams._list || [])) {
				await IafAISvc.deleteTeam(team._id, ctx)
			}
			const agents = await IafAISvc.getAgents({}, ctx)
			for (const agent of (agents._list || [])) {
				if (agent._type !== 'system_agent') {
					await IafAISvc.deleteAgent(agent._id, ctx)
				}
			}
			if (callback) callback('AIA: cleared existing user agents/teams')
		} catch (err) {
			if (callback) callback(`AIA: failed to clear existing agents/teams (${err.message || err}); continuing`)
		}
	}

	const aiConfig = { _model: 'gpt-4o', _provider: 'openai' }
	const aiTools = ['GetSchemaDefinitionsTool', 'GetNamedUserItemsTool', 'GetRelatedItemsTool', 'GraphQueryTool']

	// Helper to build the per-agent `_externalMcpServers` entry that narrows the
	// self-referential MCP server's surface to just the tools each agent needs.
	const mcpServerFor = (toolNames) => ([{
		_userType: _AIA_MCP_SERVER_USER_TYPE,
		_filter: { _names: toolNames },
	}])

	const telAgent = await _aiaCreateAgent({
		_name: 'Telemetry Assistant Agent',
		_background: _AIA_TELEMETRY_AGENT_BG,
		_userType: 'telemetry_assistant_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
		// Telemetry chat reaches GetTelemetrySeriesForChart + BuildChartSpec via
		// the self-referential MCP server so the chat can answer reading questions
		// inline (legacy GetRelatedItemsTool returns metadata only, not readings).
		_externalMcpServers: mcpServerFor(['GetTelemetrySeriesForChart', 'BuildChartSpec']),
		_knowledgebases: options.kbUserType ? [options.kbUserType] : [],
	}, libraries, ctx, safe)

	const genAgent = await _aiaCreateAgent({
		_name: 'General Assistant Agent',
		_background: _AIA_GENERAL_AGENT_BG,
		_userType: 'general_assistant_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
		_externalMcpServers: mcpServerFor(['GetTelemetrySeriesForChart', 'BuildChartSpec']),
	}, libraries, ctx, safe)

	const rawAgent = await _aiaCreateAgent({
		_name: 'Raw Data Assistant Agent',
		_background: _AIA_RAW_DATA_AGENT_BG,
		_userType: 'raw_data_assistant_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
	}, libraries, ctx, safe)

	const chartTelAgent = await _aiaCreateAgent({
		_name: 'Chart Telemetry Agent',
		_background: _AIA_CHART_TELEMETRY_AGENT_BG,
		_userType: 'chart_telemetry_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
		_externalMcpServers: mcpServerFor(['GetTelemetrySeriesForChart', 'BuildChartSpec']),
	}, libraries, ctx, safe)

	const chartGenAgent = await _aiaCreateAgent({
		_name: 'Chart General Agent',
		_background: _AIA_CHART_GENERAL_AGENT_BG,
		_userType: 'chart_general_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
		_externalMcpServers: mcpServerFor(['AggregateItemsForChart', 'CrossReferenceItemsForChart', 'BuildChartSpec']),
	}, libraries, ctx, safe)

	const chartSkyAgent = await _aiaCreateAgent({
		_name: 'Chart SkySpark Agent',
		_background: _AIA_CHART_SKYSPARK_AGENT_BG,
		_userType: 'chart_skyspark_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
		_externalMcpServers: mcpServerFor(['GetSkySparkTelemetrySeriesForChart', 'BuildChartSpec']),
	}, libraries, ctx, safe)

	const skyAgent = await _aiaCreateAgent({
		_name: 'SkySpark Assistant Agent',
		_background: _AIA_SKYSPARK_AGENT_BG,
		_userType: 'skyspark_assistant_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		_tools: aiTools,
	}, libraries, ctx, safe)

	const predictAgent = await _aiaCreateAgent({
		_name: 'Predictive Analytics Agent',
		_background: _AIA_PREDICTIVE_AGENT_BG,
		_userType: 'predictive_analytics_agent',
		_type: 'user_agent',
		_namespaces: namespaces,
		_config: aiConfig,
		// Predictive agent runs fully on MCP (RunForecast). No legacy system tools.
		_tools: [],
		_externalMcpServers: mcpServerFor(['RunForecast', 'BuildChartSpec']),
	}, libraries, ctx, safe)

	const telTeam = await _aiaCreateTeam({
		_name: 'Telemetry Assistant',
		_description: 'AI team for answering questions about BMS systems, sensors, and telemetry data — provides concise, contextual answers with charts',
		_agents: [{ _userType: 'telemetry_assistant_agent' }],
		_flow: [
			{ from: '__start__', to: 'telemetry_assistant_agent' },
			{ from: 'telemetry_assistant_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const genTeam = await _aiaCreateTeam({
		_name: 'General Assistant',
		_description: 'AI team for querying assets, maintenance, and building data — provides concise, targeted answers',
		_agents: [{ _userType: 'general_assistant_agent' }],
		_flow: [
			{ from: '__start__', to: 'general_assistant_agent' },
			{ from: 'general_assistant_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const rawTeam = await _aiaCreateTeam({
		_name: 'Raw Data Assistant',
		_description: 'AI team that returns complete item data with all properties listed — use when you need full detail',
		_agents: [{ _userType: 'raw_data_assistant_agent' }],
		_flow: [
			{ from: '__start__', to: 'raw_data_assistant_agent' },
			{ from: 'raw_data_assistant_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const chartTelTeam = await _aiaCreateTeam({
		_name: 'Chart Widget Team (Telemetry)',
		_description: 'AI team that generates chart data from BMS sensors and telemetry readings for dashboard widgets',
		_agents: [{ _userType: 'chart_telemetry_agent' }],
		_flow: [
			{ from: '__start__', to: 'chart_telemetry_agent' },
			{ from: 'chart_telemetry_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const chartGenTeam = await _aiaCreateTeam({
		_name: 'Chart Widget Team (General)',
		_description: 'AI team that generates chart data from assets, maintenance, and structural data for dashboard widgets',
		_agents: [{ _userType: 'chart_general_agent' }],
		_flow: [
			{ from: '__start__', to: 'chart_general_agent' },
			{ from: 'chart_general_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const chartSkyTeam = await _aiaCreateTeam({
		_name: 'Chart Widget Team (SkySpark)',
		_description: 'AI team that generates chart data from live SkySpark telemetry for dashboard widgets',
		_agents: [{ _userType: 'chart_skyspark_agent' }],
		_flow: [
			{ from: '__start__', to: 'chart_skyspark_agent' },
			{ from: 'chart_skyspark_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const skyTeam = await _aiaCreateTeam({
		_name: 'SkySpark Assistant',
		_description: 'AI team for querying live SkySpark BMS data from The Exchange / Iput building',
		_agents: [{ _userType: 'skyspark_assistant_agent' }],
		_flow: [
			{ from: '__start__', to: 'skyspark_assistant_agent' },
			{ from: 'skyspark_assistant_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	const predictTeam = await _aiaCreateTeam({
		_name: 'Chart Widget Team (Predictive)',
		_description: 'AI team that generates predictive forecast charts from historical telemetry and sensor data for dashboard widgets',
		_agents: [{ _userType: 'predictive_analytics_agent' }],
		_flow: [
			{ from: '__start__', to: 'predictive_analytics_agent' },
			{ from: 'predictive_analytics_agent', to: '__end__' },
		],
		_namespaces: namespaces,
	}, libraries, ctx, safe)

	if (callback) callback('AIA: created 8 agents and 8 teams')

	return {
		message: 'AIA agents and teams created (8 agents, 8 teams)',
		knowledgeBase: { userType: options.kbUserType || null },
		agents: {
			telemetry: telAgent,
			general: genAgent,
			rawData: rawAgent,
			chartTelemetry: chartTelAgent,
			chartGeneral: chartGenAgent,
			chartSkySpark: chartSkyAgent,
			skySpark: skyAgent,
			predictive: predictAgent,
		},
		teams: {
			telemetry: telTeam,
			general: genTeam,
			rawData: rawTeam,
			chartTelemetry: chartTelTeam,
			chartGeneral: chartGenTeam,
			chartSkySpark: chartSkyTeam,
			skySpark: skyTeam,
			predictive: predictTeam,
		},
	}
}

const _getCollection = async (IafItemSvc, _userType, ctx, query = {}) => {
	const res = await IafItemSvc.getNamedUserItems({
		query: { _userType, _kind: 'collection', ...query },
	}, ctx)
	return res._list
}

/** Wipe AIA seed collections + AIA agents/teams. Does not touch telemetry orchs (wipeTelemetrySetup handles those). */
const _wipeAiaSetup = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafItemSvc, IafAISvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)

	const aiaCollectionUserTypes = [
		'bms_systems_coll',
		'bms_components_coll',
		'bms_spaces_coll',
		'bms_sensor_points_coll',
		'ai_demo_assets_coll',
		'ai_demo_maintenance_coll',
	]
	for (const userType of aiaCollectionUserTypes) {
		const collections = await _getCollection(IafItemSvc, userType, ctx)
		if (!Array.isArray(collections) || collections.length === 0) continue
		for (const coll of collections) {
			const cid = coll._userItemId || coll._id
			if (!cid) continue
			await IafItemSvc.deleteRelatedItemsBulk(cid, { query: {} }, ctx, {})
			await IafItemSvc.deleteNamedUserItem(cid, ctx, {})
		}
	}

	try {
		const teams = await IafAISvc.getTeams({}, ctx)
		for (const team of (teams._list || [])) {
			if (_AIA_TEAM_NAMES.includes(team._name)) {
				await IafAISvc.deleteTeam(team._id, ctx)
			}
		}
		const agents = await IafAISvc.getAgents({}, ctx)
		for (const agent of (agents._list || [])) {
			if (agent._type !== 'system_agent' && _AIA_AGENT_USER_TYPES.includes(agent._userType)) {
				await IafAISvc.deleteAgent(agent._id, ctx)
			}
		}
	} catch (err) {
		if (callback) callback(`AIA: agent/team wipe encountered an error (${err.message || err})`)
	}

	if (callback) callback('AIA: wipe complete (collections + agents + teams)')
	return { message: 'AIA seed collections + AIA agents/teams wiped' }
}

/**
 * Orchestrate the full AIA setup (MCP Tools v2):
 *   1. seedBmsData / seedGeneralData / applySchemaDefinitions / createKnowledgeBase
 *   2. validateModelAvailability (warn-only)
 *   3. createChartMcpTools (non-fatal; needs `chart_tools_scripts` script pre-uploaded)
 *   4. createSelfReferentialMcpServer (no gate — always creates the config;
 *      returns a `secretAdvisory` string if the AIA_CHART_MCP_AUTH secret wasn't
 *      found in the project's namespace at setup time, which we surface to the
 *      operator at the end of the run)
 *   5. setupAiTeams (8 agents + 8 teams) — runs unconditionally; chart/predictive
 *      widgets only fail at conversation time if the secret can't be resolved
 *
 * Steps 1-3 are best-effort and never throw. Step 4 only short-circuits the
 * run on a hard creation failure (config upsert threw); missing-secret is an
 * advisory, not a gate. Step 5 always runs.
 */
const _runAiaSetup = async (input, libraries, ctx, callback, options = {}) => {
	const bms = await _seedBmsData(input, libraries, ctx, callback)
	const general = await _seedGeneralData(input, libraries, ctx, callback)
	const schemas = await _applySchemaDefinitions(input, libraries, ctx, callback)
	const kb = await _createTelemetryKnowledgeBase(input, libraries, ctx, callback)

	let modelCheck = null
	try {
		modelCheck = await _aiaValidateModelAvailability(input, libraries, ctx)
		if (callback) {
			if (modelCheck && modelCheck.warning) callback(`AIA: ${modelCheck.warning}`)
			else if (modelCheck && modelCheck.ok === false) callback(`AIA: model pre-flight WARNING — ${modelCheck.message}`)
			else if (modelCheck && modelCheck.ok) callback(`AIA: model "${modelCheck.requiredModel}" available`)
		}
	} catch (modelErr) {
		modelCheck = { ok: true, warning: 'model pre-flight skipped: ' + (modelErr && modelErr.message ? modelErr.message : modelErr) }
		if (callback) callback(`AIA: ${modelCheck.warning}`)
	}

	let mcpTools = null
	try {
		mcpTools = await _aiaCreateChartMcpTools(input, libraries, ctx, callback)
	} catch (mcpToolsErr) {
		mcpTools = {
			error: 'MCP tool registration failed. Ensure chartToolsTemplate is uploaded with _userType "' + _AIA_CHART_SCRIPT_USER_TYPE + '" before re-running.',
			details: mcpToolsErr && mcpToolsErr.message ? mcpToolsErr.message : String(mcpToolsErr),
		}
		console.error('AIA: MCP tool registration failed:', mcpTools.details)
		if (callback) callback(`AIA: MCP tool registration failed — ${mcpTools.details}`)
	}

	let mcpServer = null
	try {
		mcpServer = await _aiaCreateSelfReferentialMcpServer(input, libraries, ctx, callback)
	} catch (mcpServerErr) {
		mcpServer = {
			error: 'Self-referential MCP server config setup threw: ' + (mcpServerErr && mcpServerErr.message ? mcpServerErr.message : String(mcpServerErr)),
		}
		if (callback) callback(`AIA: ${mcpServer.error}`)
	}

	// Only short-circuit on a real config-creation failure. A missing secret is
	// an advisory (mcpServer.secretAdvisory) — agents/teams still get created.
	if (mcpServer && mcpServer.error) {
		if (callback) callback(`AIA: skipping agent/team creation — ${mcpServer.error}`)
		return {
			message: 'AIA setup completed without agents/teams (MCP server config not provisioned)',
			bms, general, schemas, kb,
			modelCheck, mcpTools, mcpServer,
			teams: null,
		}
	}

	const teams = await _setupAiTeams(input, libraries, ctx, callback, {
		deleteExisting: options.deleteExisting !== false,
		kbUserType: kb && kb.kbUserType ? kb.kbUserType : null,
	})

	return {
		message: 'AIA setup complete',
		bms, general, schemas, kb,
		modelCheck, mcpTools, mcpServer,
		// Advisory (not a failure): set when AIA_CHART_MCP_AUTH wasn't found in
		// this project's namespace at setup time. Agents/teams were still created.
		secretAdvisory: (mcpServer && mcpServer.secretAdvisory) || null,
		teams,
	}
}

/**
 * Operator one-call to refresh AIA provisioning. Useful after adding or
 * rotating the AIA_CHART_MCP_AUTH Passport secret (per-project via
 * uploadMcpAuthSecret or at the application namespace). Skips the seed /
 * schema / KB steps (assumed already done by createNewQuickModelViewProject
 * or a prior runAiaSetup) and re-runs MCP tools + server config + 8
 * agents/teams. The MCP config is always created; if the secret isn't found
 * in the project's namespace at runtime the returned `secretAdvisory` says so.
 *
 * Same args as runAiaSetup; idempotent — safe to re-run.
 */
const _completeAiSetup = async (input, libraries, ctx, callback, options = {}) => {
	let modelCheck = null
	try {
		modelCheck = await _aiaValidateModelAvailability(input, libraries, ctx)
		if (callback && modelCheck && modelCheck.ok === false) callback(`AIA: model pre-flight WARNING — ${modelCheck.message}`)
	} catch (modelErr) {
		modelCheck = { ok: true, warning: 'model pre-flight skipped: ' + (modelErr && modelErr.message ? modelErr.message : modelErr) }
	}

	const mcpTools = await _aiaCreateChartMcpTools(input, libraries, ctx, callback)
	const mcpServer = await _aiaCreateSelfReferentialMcpServer(input, libraries, ctx, callback)
	// Only abort on a real config-creation failure. A missing secret is an
	// advisory (mcpServer.secretAdvisory) — agents/teams still get rebuilt.
	if (mcpServer && mcpServer.error) {
		return { message: 'completeAiSetup aborted: ' + mcpServer.error, modelCheck, mcpTools, mcpServer, teams: null }
	}

	// Look up the existing telemetry KB userType so the telemetry agent gets KB attached on rebuild.
	let kbUserType = null
	try {
		const ns = ctx._namespaces && ctx._namespaces[0]
		if (ns) kbUserType = ns + '_telemetry_reference_guide'
	} catch (kbErr) { /* best-effort */ }

	const teams = await _setupAiTeams(input, libraries, ctx, callback, {
		deleteExisting: options.deleteExisting !== false,
		kbUserType,
	})
	return {
		message: 'completeAiSetup finished — 8 agents and 8 teams provisioned',
		modelCheck, mcpTools, mcpServer,
		secretAdvisory: (mcpServer && mcpServer.secretAdvisory) || null,
		teams,
	}
}

/**
 * Upload an OpenAI API key as a Twinit Secret in the currently-active project.
 * Idempotent: if a secret with _name 'OPENAI_API_KEY' already exists, the value
 * is rotated via IafPassSvc.updateSecret instead of throwing a 409. When the
 * caller passes no input.openAiApiKey (or empty string) the helper skips with a
 * clear callback message so the create flow can continue.
 *
 * Never throws — returns a status object so the surrounding create flow stays
 * resilient even if the secret service fails.
 */
const _uploadOpenAiSecret = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafPassSvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces

	const raw = input && input.openAiApiKey
	const value = typeof raw === 'string' ? raw.trim() : ''
	if (!value) {
		if (callback) callback('STEP 18b: No OpenAI API key provided - AI agents/teams will be skipped. Upload key + run setupAiTeams to finish later.')
		return { uploaded: false, status: 'skipped (no key provided)' }
	}

	try {
		// Detect existing secret by _name to avoid 409 on re-runs (matches the
		// "already exists" error the Twinit IDE workbench raises).
		const existingResp = await IafPassSvc.getSecrets({ _name: 'OPENAI_API_KEY' }, ctx)
		const existingList = existingResp && existingResp._list ? existingResp._list : []
		if (existingList.length > 0) {
			const id = existingList[0]._id
			await IafPassSvc.updateSecret(id, { _value: value }, ctx)
			if (callback) callback('STEP 18b: Rotated existing OPENAI_API_KEY secret')
			return { uploaded: true, status: 'rotated', id }
		}

		const created = await IafPassSvc.createSecrets([{
			_name: 'OPENAI_API_KEY',
			_value: value,
			_description: 'OpenAI API key for the AIA AI agents/teams',
			_userType: 'system_secrets',
			_namespaces: namespaces,
		}], ctx)
		if (callback) callback('STEP 18b: Uploaded OPENAI_API_KEY secret')
		return { uploaded: true, status: 'created', result: created }
	} catch (err) {
		const msg = err && err.message ? err.message : String(err)
		console.error('AIA: OpenAI key upload failed', err)
		if (callback) callback(`STEP 18b: Failed to upload OpenAI API key (${msg}); AIA teams will likely fail`)
		return { uploaded: false, status: 'failed', error: msg }
	}
}

/**
 * Upload (or rotate) the AIA_CHART_MCP_AUTH Passport secret into the currently-
 * active project's own namespace. Mirrors _uploadOpenAiSecret: detects an
 * existing same-named secret and rotates via IafPassSvc.updateSecret instead of
 * throwing a 409.
 *
 * The value (input.mcpAuthHeader) is the full `Basic base64(apiKeyId:secretKey)`
 * header that the self-referential chart_tools_mcp_self ExternalMCPServerConfig
 * sends back to the AI Service when chart/predictive agents call this project's
 * MCP endpoint. The underlying API key can be scoped to the application
 * namespace (Console App > Passport > API Keys) so the same `Basic` value is
 * reusable across every project under that application — only the secret
 * record has to live in each project's namespace.
 *
 * Never throws — returns a status object so the surrounding create flow stays
 * resilient even if the secret service fails.
 */
const _uploadMcpAuthSecret = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafPassSvc, IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)
	const namespaces = proj._namespaces

	const secretName = (input && input.mcpAuthSecretName) || _AIA_MCP_AUTH_SECRET
	const raw = input && input.mcpAuthHeader
	const value = typeof raw === 'string' ? raw.trim() : ''
	if (!value) {
		if (callback) callback(`STEP 26b: No ${secretName} value provided - chart/predictive MCP widgets may not load. Run uploadMcpAuthSecret + completeAiSetup later to finish.`)
		return { uploaded: false, status: 'skipped (no value provided)' }
	}

	try {
		const existingResp = await IafPassSvc.getSecrets({ _name: secretName }, ctx)
		const existingList = existingResp && existingResp._list ? existingResp._list : []
		if (existingList.length > 0) {
			const id = existingList[0]._id
			await IafPassSvc.updateSecret(id, { _value: value }, ctx)
			if (callback) callback(`STEP 26b: Rotated existing ${secretName} secret`)
			return { uploaded: true, status: 'rotated', id }
		}

		const created = await IafPassSvc.createSecrets([{
			_name: secretName,
			_value: value,
			_description: 'Self-referential MCP Authorization header used by the AIA chart/predictive agents',
			_userType: 'system_secrets',
			_namespaces: namespaces,
		}], ctx)
		if (callback) callback(`STEP 26b: Uploaded ${secretName} secret`)
		return { uploaded: true, status: 'created', result: created }
	} catch (err) {
		const msg = err && err.message ? err.message : String(err)
		console.error('AIA: MCP auth secret upload failed', err)
		if (callback) callback(`STEP 26b: Failed to upload ${secretName} (${msg}); chart/predictive widgets may not load`)
		return { uploaded: false, status: 'failed', error: msg }
	}
}

const aiaSetupTemplate = {
	runAiaSetup(input, libraries, ctx, callback) {
		return _runAiaSetup(input || {}, libraries, ctx, callback, {
			deleteExisting: !!(input && input.deleteExisting),
		})
	},

	completeAiSetup(input, libraries, ctx, callback) {
		return _completeAiSetup(input || {}, libraries, ctx, callback, {
			deleteExisting: !(input && input.deleteExisting === false),
		})
	},

	createChartMcpTools(input, libraries, ctx, callback) {
		return _aiaCreateChartMcpTools(input || {}, libraries, ctx, callback)
	},

	createSelfReferentialMcpServer(input, libraries, ctx, callback) {
		return _aiaCreateSelfReferentialMcpServer(input || {}, libraries, ctx, callback)
	},

	seedBmsData(input, libraries, ctx, callback) {
		return _seedBmsData(input || {}, libraries, ctx, callback)
	},

	seedGeneralData(input, libraries, ctx, callback) {
		return _seedGeneralData(input || {}, libraries, ctx, callback)
	},

	applySchemaDefinitions(input, libraries, ctx, callback) {
		return _applySchemaDefinitions(input || {}, libraries, ctx, callback)
	},

	createTelemetryKnowledgeBase(input, libraries, ctx, callback) {
		return _createTelemetryKnowledgeBase(input || {}, libraries, ctx, callback)
	},

	setupAiTeams(input, libraries, ctx, callback) {
		return _setupAiTeams(input || {}, libraries, ctx, callback, {
			deleteExisting: !!(input && input.deleteExisting),
			kbUserType: input && input.kbUserType ? input.kbUserType : null,
		})
	},

	wipeAiaSetup(input, libraries, ctx, callback) {
		return _wipeAiaSetup(input || {}, libraries, ctx, callback)
	},

	uploadOpenAiSecret(input, libraries, ctx, callback) {
		return _uploadOpenAiSecret(input || {}, libraries, ctx, callback)
	},

	uploadMcpAuthSecret(input, libraries, ctx, callback) {
		return _uploadMcpAuthSecret(input || {}, libraries, ctx, callback)
	},
}

export default aiaSetupTemplate
