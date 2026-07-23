/*
 * seedGeneralData.mjs
 *
 * Populates the Item Service with general building data:
 *   - Assets collection with ~20 items
 *   - Maintenance records collection with ~10 work orders
 *   - Relationships between assets and their maintenance records
 *
 */

// ASSETS: Static seed data for 23 building assets (AV, safety, security, electrical, lighting, plumbing, IT) stored in ai_demo_assets_coll
const ASSETS = [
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
  // Elevators serve every floor; pinning Floor/Room to the ground-floor Lobby
  // gives cross-collection location queries (which expect a real bms_spaces_coll
  // name) a single resolvable address. Previously Floor='All' / Room='Central Core'
  // — neither of which exists as a floor or space name in 01-seedBMSData.mjs.
  { name: 'Elevator - 01', dtCategory: 'Vertical Transport', dtType: 'Elevator', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'Otis', Model: 'Gen3-MRL', Status: 'Active', InstallDate: '2021-08-12' },
  { name: 'Elevator - 02', dtCategory: 'Vertical Transport', dtType: 'Elevator', Floor: 'Ground', Room: 'Lobby', Manufacturer: 'Otis', Model: 'Gen3-MRL', Status: 'Under Maintenance', InstallDate: '2021-08-12' },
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
  // Solar inverter unit lives in the basement Plant Room with the rest of the
  // electrical gear; the "- Roof" suffix identifies the PV array it's wired to.
  // Previous Floor='Roof' didn't match any bms_spaces_coll floor and contradicted
  // Room='Plant Room' (which is in the Basement).
  { name: 'Solar Inverter - Roof', dtCategory: 'Electrical', dtType: 'Solar Inverter', Floor: 'Basement', Room: 'Plant Room', Manufacturer: 'SMA', Model: 'Sunny-Tripower', Status: 'Active', InstallDate: '2023-06-01' },
]

// daysAgo / daysFromNow: Date helpers that generate YYYY-MM-DD strings relative to today for maintenance DueDate fields
const now = new Date()
const daysAgo = (d) => { const dt = new Date(now); dt.setDate(dt.getDate() - d); return dt.toISOString().split('T')[0] }
const daysFromNow = (d) => { const dt = new Date(now); dt.setDate(dt.getDate() + d); return dt.toISOString().split('T')[0] }

// MAINTENANCE_RECORDS: Static seed data for 12 work orders with priority, status, and assignee stored in ai_demo_maintenance_coll
const MAINTENANCE_RECORDS = [
  { WorkOrderId: 'WO-2025-001', AssetName: 'Elevator - 02', Priority: 'Critical', Status: 'In Progress', DueDate: daysAgo(2), AssignedTo: 'John Smith', Description: 'Annual safety inspection and cable replacement' },
  { WorkOrderId: 'WO-2025-002', AssetName: 'UPS Unit - 02', Priority: 'High', Status: 'Open', DueDate: daysAgo(5), AssignedTo: 'Maria Garcia', Description: 'Battery replacement — capacity below threshold' },
  { WorkOrderId: 'WO-2025-003', AssetName: 'Fire Extinguisher - L02', Priority: 'Medium', Status: 'Open', DueDate: daysFromNow(3), AssignedTo: 'James Lee', Description: 'Annual pressure gauge inspection' },
  { WorkOrderId: 'WO-2025-004', AssetName: 'Large Screen TV - 01', Priority: 'Low', Status: 'Scheduled', DueDate: daysFromNow(14), AssignedTo: 'Sarah Chen', Description: 'Firmware update and calibration' },
  { WorkOrderId: 'WO-2025-005', AssetName: 'CCTV Camera - 01', Priority: 'Medium', Status: 'Completed', DueDate: daysAgo(10), AssignedTo: 'John Smith', Description: 'Lens cleaning and angle adjustment' },
  { WorkOrderId: 'WO-2025-006', AssetName: 'LED Panel Light - F1-01', Priority: 'Low', Status: 'Completed', DueDate: daysAgo(15), AssignedTo: 'James Lee', Description: 'Replace failed driver module' },
  { WorkOrderId: 'WO-2025-007', AssetName: 'Water Heater - 01', Priority: 'High', Status: 'Open', DueDate: daysFromNow(1), AssignedTo: 'Maria Garcia', Description: 'Thermostat malfunction — temperature fluctuating' },
  { WorkOrderId: 'WO-2025-008', AssetName: 'Access Control Panel - 01', Priority: 'Critical', Status: 'In Progress', DueDate: daysAgo(1), AssignedTo: 'Sarah Chen', Description: 'Card reader failure on main entrance' },
  { WorkOrderId: 'WO-2025-009', AssetName: 'Server Rack - 01', Priority: 'Medium', Status: 'Scheduled', DueDate: daysFromNow(7), AssignedTo: 'John Smith', Description: 'Cable management and airflow optimization' },
  { WorkOrderId: 'WO-2025-010', AssetName: 'WiFi Access Point - F1', Priority: 'Low', Status: 'Open', DueDate: daysFromNow(10), AssignedTo: 'James Lee', Description: 'Configuration update for new SSID policy' },
  { WorkOrderId: 'WO-2025-011', AssetName: 'Power Quality Monitor', Priority: 'Low', Status: 'Scheduled', DueDate: daysFromNow(21), AssignedTo: 'James Lee', Description: 'Quarterly calibration check and data export verification' },
  { WorkOrderId: 'WO-2025-012', AssetName: 'Main Distribution Board', Priority: 'Medium', Status: 'Open', DueDate: daysFromNow(5), AssignedTo: 'John Smith', Description: 'Thermal imaging inspection of circuit breakers' },
]

let seedGeneralData = {

  // createCollections: Creates Assets and Maintenance NamedUserCollections on the Item Service via IafScriptEngine.createOrRecreateCollection
  async createCollections(input, libraries, ctx) {
    const { IafScriptEngine } = libraries

    const assetsColl = await IafScriptEngine.createOrRecreateCollection({
      _name: 'Assets Collection',
      _shortName: 'aidemoacoll',
      _userType: 'ai_demo_assets_coll',
      _description: 'Building assets for AI demo',
      _namespaces: ctx._namespaces,
    }, ctx)

    const maintColl = await IafScriptEngine.createOrRecreateCollection({
      _name: 'Maintenance Collection',
      _shortName: 'aidemomcoll',
      _userType: 'ai_demo_maintenance_coll',
      _description: 'Maintenance work orders for AI demo',
      _namespaces: ctx._namespaces,
    }, ctx)

    return { assetsColl, maintColl }
  },

  // createItems: Inserts asset and maintenance items via IafScriptEngine.createItems, then creates asset-to-maintenance RelatedItems via IafScriptEngine.createRelations
  async createItems(input, libraries, ctx) {
    const { IafItemSvc } = libraries.PlatformApi
    const { IafScriptEngine } = libraries

    const assetsColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'ai_demo_assets_coll' } }, ctx))._list[0]
    const maintColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'ai_demo_maintenance_coll' } }, ctx))._list[0]

    const assetItems = await IafScriptEngine.createItems({
      _userItemId: assetsColl._userItemId,
      _namespaces: ctx._namespaces,
      items: ASSETS,
    }, ctx)

    const maintItems = await IafScriptEngine.createItems({
      _userItemId: maintColl._userItemId,
      _namespaces: ctx._namespaces,
      items: MAINTENANCE_RECORDS,
    }, ctx)

    // Relate assets → their maintenance records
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
      _namespaces: ctx._namespaces,
      relations,
    }, ctx)

    return {
      assetsCreated: assetItems.length,
      maintenanceCreated: maintItems.length,
      relationsCreated: relations.length,
    }
  },

  // runAll: Orchestrates collection creation then item/relationship insertion and returns a summary of counts
  async runAll(input, libraries, ctx) {
    await seedGeneralData.createCollections(input, libraries, ctx)
    const result = await seedGeneralData.createItems(input, libraries, ctx)
    return { message: 'General seed data created successfully', ...result }
  },
}

export default seedGeneralData
