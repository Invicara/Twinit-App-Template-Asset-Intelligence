/*
 * 02b-setupTelemetryDatasource.mjs
 *
 * Sets up the SkySpark telemetry integration for the project:
 *   - Creates bms_equip_coll (NamedTelemetryCollection) with search indexes
 *   - Creates bms_points_coll / iaf_telemetry_timeseries (NamedTelemetryCollection) with search indexes
 *   - Creates bms_assets (NamedUserCollection) with search indexes
 *   - Sets up SYNC, REALTIME, and Initial Telemetry Sync datasource orchestrators
 *   - Runs the initial sync to populate BMS equipment and sensor point data
 *   - Creates a real-time fetcher orchestrator
 *   - Creates a scheduled sync orchestrator
 *
 * Based on the original AI Dashboard Project-Setup.mjs
 *
 * Prerequisites:
 *   - The BMS Equipment processor script (bmsHelperTemplate → iaf_bms_equipments.js) must already be deployed,
 *     with secondStepFirstSyncOrch, secondStepScheduledSyncOrch, and uploadBMSAssets (see 06-bmsEquipmentProcessor / Project Maker).
 *
 * Feature: AI Dashboard
 */

const RunnableScripts = [
  { name: "Run full telemetry setup (all steps)", script: "runAll" },
  { name: "1. Recreate telemetry collections", script: "recreateTelemetryCollections" },
  { name: "2. Enable/Reset datasource integration", script: "enableDatasourceIntegration" },
  { name: "3. Run initial datasource sync", script: "runInitialDatasourceSync" },
  { name: "4. Create real-time data fetcher", script: "createDatasourceFetcher" },
  { name: "5. Create scheduled sync orchestrator", script: "createScheduledSync" },
  { name: "Wipe everything", script: "wipeEverything" },
]

const activeTelemetryProvider = "skyspark"

const TELEMETRY_DATASOURCE_PROVIDERS = {
  skyspark: {
    connectorName: "J2_connector",
    connection: {
      // Required for any J2 eval (limits sync, first sync, fetcher). Example: "https://host:port/..." per your connector docs.
      url: "",
      uname: "",
      pwd: "",
      project: ""
    },
    processorScript: {
      userType: "iaf_bms_equipments.js",
      uploadScriptName: "uploadBMSAssets",
      firstSyncScriptName: "secondStepFirstSyncOrch",
      scheduledSyncScriptName: "secondStepScheduledSyncOrch",
    },
    orchestratorIds: {
      syncUserType: "skyspark_sync",
      syncName: "skyspark SYNC",
      realtimeUserType: "skyspark_realtime",
      realtimeName: "skyspark REALTIME",
      firstSyncUserType: "bms_first_sync",
      firstSyncName: "Initial telemetry sync",
      scheduledUserType: "sbg_scheduled_sync",
      scheduledName: "SBG Scheduled Sync",
      fetcherUserType: "sbg_aia_fetcher",
      fetcherName: "sbg_aia_fetcher",
    },
    cmd: {
      query: `readAll(equip).sort("dis").map(e => do
          points: readAll(point and equipRef==e->id)
          e.set("points", points)
          end)`,
      // Step 4 fetcher (hisRead): optional — same keys as Project Maker TELEMETRY_DATASOURCE_PROVIDERS.cmd
      // fetcherEvalExpr: "",
      // fetcherHisReadSpanAxon: "now()-7day..now()",
      // fetcherQueryIntervalMinutes: 15
    }
  },
}

/**
 * Axon eval for step 4 real-time fetcher — readAll(point).hisRead(...).
 * Precedence: fetcherEvalExpr > fetcherHisReadSpanAxon > minute window (default 15).
 */
function buildSkysparkFetcherEvalExpr(provider) {
  var cmd = provider && provider.cmd ? provider.cmd : {}
  if (cmd.fetcherEvalExpr != null && String(cmd.fetcherEvalExpr).trim()) {
    return String(cmd.fetcherEvalExpr).trim()
  }
  if (cmd.fetcherHisReadSpanAxon != null && String(cmd.fetcherHisReadSpanAxon).trim()) {
    return 'readAll(point).hisRead(' + String(cmd.fetcherHisReadSpanAxon).trim() + ')'
  }
  var n = Number(cmd.fetcherQueryIntervalMinutes)
  var queryInterval = Number.isFinite(n) && n > 0 ? Math.round(n) : 15
  return 'readAll(point).hisRead(now()- ' + queryInterval + 'minute..now())'
}

function getActiveTelemetryDatasourceConfig(input) {
  var key = (input && input.datasourceProvider) || activeTelemetryProvider
  var base = TELEMETRY_DATASOURCE_PROVIDERS[key]
  if (!base) {
    throw new Error('Unknown telemetry datasource provider: "' + key + '". Available: ' + Object.keys(TELEMETRY_DATASOURCE_PROVIDERS).join(', '))
  }
  var out = base
  var connPatch = input && (input.skysparkConnection || input.connection)
  if (connPatch) {
    out = Object.assign({}, base, {
      connection: Object.assign({}, base.connection, connPatch)
    })
  }
  if (input && input.cmd && typeof input.cmd === 'object') {
    out = Object.assign({}, out, {
      cmd: Object.assign({}, out.cmd, input.cmd)
    })
  }
  return out
}

function assertJ2SkysparkUrl(connection) {
  var url = connection && connection.url != null ? String(connection.url).trim() : ''
  if (url) return
  throw new Error(
    'J2_connector requires a non-empty SkySpark base URL in connection.url (see TELEMETRY_DATASOURCE_PROVIDERS.skyspark.connection in this script). ' +
    'Empty url produces "Invalid uri format: /". You can also pass input.connection or input.skysparkConnection when running setup (e.g. url, uname, pwd, project).'
  )
}

function buildConnectorTaskParams(provider, options) {
  options = options || {}
  var connection = provider.connection
  var connectorName = provider.connectorName
  if (connectorName === "J2_connector") {
    assertJ2SkysparkUrl(connection)
    var params = { action: options.action || "eval" }
    for (var k in connection) { params[k] = connection[k] }
    if (options.cmd != null) { params.cmd = options.cmd }
    return params
  }
  var result = {}
  for (var ck in connection) { result[ck] = connection[ck] }
  for (var ok in options) { result[ok] = options[ok] }
  return result
}

var getCollection = async function (IafItemSvc, _userType, ctx, query) {
  query = query || {}
  var q = { _userType: _userType, _kind: "collection" }
  for (var qk in query) { q[qk] = query[qk] }
  var res = await IafItemSvc.getNamedUserItems({ query: q }, ctx)
  if (res == null || typeof res !== 'object') return []
  var list = res._list
  return Array.isArray(list) ? list : []
}

let setupTelemetryDatasource = {

  getRunnableScripts() {
    return RunnableScripts
  },

  async recreateTelemetryCollections(input, libraries, ctx, callback) {
    var PlatformApi = libraries.PlatformApi
    var IafScriptEngine = libraries.IafScriptEngine
    var IafItemSvc = PlatformApi.IafItemSvc
    var proj = await PlatformApi.IafProj.getCurrent(ctx)

    var existingEquipCollection = await getCollection(IafItemSvc, 'bms_equip_coll', ctx)
    var existingPointsCollection = await getCollection(IafItemSvc, 'bms_points_coll', ctx)

    var existingEquip = existingEquipCollection ? existingEquipCollection[0] : null
    if (existingEquip && existingEquip._id) {
      await IafItemSvc.deleteNamedUserItem(existingEquip._id, ctx, {})
    }

    var bmsTelemetryCollectionInfo = {
      _name: 'bms_equip_coll',
      _shortName: 'bms_equip_coll',
      _namespaces: proj._namespaces,
      _description: 'BMS equipment from datasource',
      _userType: 'bms_equip_coll',
    }

    var telemetryCollectionRes = await IafItemSvc.createNamedUserItems(
      [bmsTelemetryCollectionInfo],
      'NamedTelemetryCollection',
      ctx
    )

    var createdEquipColl = telemetryCollectionRes._list ? telemetryCollectionRes._list[0] : telemetryCollectionRes[0]
    var equipCollId = createdEquipColl ? (createdEquipColl._id || createdEquipColl._userItemId) : null

    if (equipCollId) {
      await IafScriptEngine.createOrRecreateIndex({
        _id: equipCollId,
        indexDefs: [
          {
            key: {
              "siteRef.display": "text",
              "ipa_data.floorRef.display": "text",
              "navName": "text",
              "id.display": "text",
              "ipa_data.Haystack Tags": "text"
            },
            options: {
              name: "equip_search_index",
              default_language: "english"
            }
          }
        ]
      }, ctx)
    }

    var existingPoints = existingPointsCollection ? existingPointsCollection[0] : null
    if (existingPoints && existingPoints._id) {
      await IafItemSvc.deleteNamedUserItem(existingPoints._id, ctx, {})
    }

    var pointsTelemetryCollectionInfo = {
      _name: 'bms_points_coll',
      _shortName: 'bms_points_coll',
      _namespaces: proj._namespaces,
      _description: 'BMS sensor points from datasource',
      _userType: 'iaf_telemetry_timeseries',
    }

    var pointsCollectionRes = await IafItemSvc.createNamedUserItems(
      [pointsTelemetryCollectionInfo],
      'NamedTelemetryCollection',
      ctx
    )

    var createdPointsColl = pointsCollectionRes._list ? pointsCollectionRes._list[0] : pointsCollectionRes[0]
    var pointsCollId = createdPointsColl ? (createdPointsColl._id || createdPointsColl._userItemId) : null

    if (pointsCollId) {
      await IafScriptEngine.createOrRecreateIndex({
        _id: pointsCollId,
        indexDefs: [
          {
            key: {
              "name": "text",
              "_equipmentId": "text"
            },
            options: {
              name: "points_search_index",
              default_language: "english"
            }
          }
        ]
      }, ctx)
    }

    return { message: 'Telemetry collections created' }
  },

  async enableDatasourceIntegration(input, libraries, ctx, callback) {
    var PlatformApi = libraries.PlatformApi
    var IafScriptEngine = libraries.IafScriptEngine
    var IafProj = PlatformApi.IafProj
    var proj = await IafProj.getCurrent(ctx)

    var provider = getActiveTelemetryDatasourceConfig(input)
    var connectorName = provider.connectorName
    var processorScript = provider.processorScript
    var ids = provider.orchestratorIds

    var bms_coll = await IafScriptEngine.createOrRecreateCollection(
      {
        _name: 'bms_assets',
        _shortName: 'bms_assets',
        _namespaces: proj._namespaces,
        _description: 'BMS assets from telemetry datasource',
        _userType: 'bms_assets'
      }, ctx)

    await IafScriptEngine.createOrRecreateIndex({
      _id: bms_coll._id,
      indexDefs: [
        {
          key: {
            "siteRef.display": "text",
            "ipa_data.floorRef.display": "text",
            "navName": "text",
            "id.display": "text",
            "ipa_data.Haystack Tags": "text"
          },
          options: {
            name: "bms_search_index",
            default_language: "english"
          }
        }
      ]
    }, ctx)

    var query = { _namespaces: proj._namespaces }
    var datasources = await IafScriptEngine.getDatasources(query, ctx)

    var syncOrch = datasources.filter(function (d) { return d._userType === ids.syncUserType && d._name === ids.syncName })
    if (syncOrch.length > 0) {
      await IafScriptEngine.removeDatasource({ orchId: syncOrch[0].id }, ctx)
    }

    var syncConnectorParams = buildConnectorTaskParams(provider, { action: "config" })
    await IafScriptEngine.addDatasource(
      {
        "_name": ids.syncName,
        "_description": "Telemetry datasource integration SYNC",
        "_namespaces": proj._namespaces,
        "_userType": ids.syncUserType,
        "_params": {
          "tasks": [
            {
              "name": connectorName,
              "_sequenceno": 1,
              "_actualparams": syncConnectorParams
            },
            {
              name: "default_script_target",
              _sequenceno: 2,
              _actualparams: {
                userType: processorScript.userType,
                _scriptName: processorScript.uploadScriptName
              }
            }
          ]
        }
      }, ctx
    )

    var realtimeOrch = datasources.filter(function (d) { return d._userType === ids.realtimeUserType && d._name === ids.realtimeName })
    if (realtimeOrch.length > 0) {
      await IafScriptEngine.removeDatasource({ orchId: realtimeOrch[0].id }, ctx)
    }

    var realtimeConnectorParams = buildConnectorTaskParams(provider)
    await IafScriptEngine.addDatasource(
      {
        "_name": ids.realtimeName,
        "_description": "Telemetry datasource integration REALTIME",
        "_namespaces": proj._namespaces,
        "_userType": ids.realtimeUserType,
        _instant: true,
        "_params": {
          "tasks": [
            {
              "name": connectorName,
              "_sequenceno": 1,
              "_actualparams": realtimeConnectorParams
            }
          ]
        }
      }, ctx
    )

    var filteredDatasources = datasources.filter(function (d) { return d._userType === ids.firstSyncUserType && d._name === ids.firstSyncName })
    for (var i = 0; i < filteredDatasources.length; i++) {
      await IafScriptEngine.removeDatasource({ orchId: filteredDatasources[i].id }, ctx)
    }

    var evalExpr = provider.cmd.query
    var firstSyncConnectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

    await IafScriptEngine.addDatasource(
      {
        _name: ids.firstSyncName,
        _description: "Orchestrator to do a first sync of the BMS equipment and sensor point data",
        _namespaces: proj._namespaces,
        _userType: ids.firstSyncUserType,
        _instant: true,
        _params: {
          tasks: [
            {
              name: connectorName,
              _sequenceno: 1,
              _actualparams: firstSyncConnectorParams
            },
            {
              name: "default_script_target",
              _sequenceno: 2,
              _actualparams: {
                userType: processorScript.userType,
                _scriptName: processorScript.firstSyncScriptName
              }
            }
          ]
        }
      }, ctx
    )

    return { message: 'Datasource integration enabled' }
  },

  async runInitialDatasourceSync(input, libraries, ctx) {
    var PlatformApi = libraries.PlatformApi
    var IafScriptEngine = libraries.IafScriptEngine
    var proj = await PlatformApi.IafProj.getCurrent(ctx)
    var ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
    var query = { _namespaces: proj._namespaces }
    var datasources = await IafScriptEngine.getDatasources(query, ctx)

    var syncOrch = datasources.filter(function (d) { return d._userType === ids.syncUserType && d._name === ids.syncName })
    if (syncOrch.length === 0) throw new Error('Orchestrator "' + ids.syncName + '" not found. Run enableDatasourceIntegration first.')
    await IafScriptEngine.runDatasource({ _namespaces: proj._namespaces, orchestratorId: syncOrch[0].id }, ctx)

    var firstSyncOrch = datasources.filter(function (d) { return d._userType === ids.firstSyncUserType && d._name === ids.firstSyncName })
    if (firstSyncOrch.length === 0) throw new Error('Orchestrator "' + ids.firstSyncName + '" not found. Run enableDatasourceIntegration first.')
    var run = await IafScriptEngine.runDatasource({ _namespaces: proj._namespaces, orchestratorId: firstSyncOrch[0].id }, ctx)
    return run
  },

  async createDatasourceFetcher(input, libraries, ctx, callback) {
    var IafScriptEngine = libraries.IafScriptEngine
    var provider = getActiveTelemetryDatasourceConfig(input)
    var evalExpr = buildSkysparkFetcherEvalExpr(provider)
    var connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

    var datasource = await IafScriptEngine.addDatasource({
      _name: provider.orchestratorIds.fetcherName,
      _description: "Real-time telemetry fetcher",
      _namespaces: ctx._namespaces,
      _userType: provider.orchestratorIds.fetcherUserType,
      _instant: true,
      _params: {
        tasks: [
          {
            name: provider.connectorName,
            _sequenceno: 1,
            _actualparams: connectorParams
          }
        ]
      }
    }, ctx)
    return datasource
  },

  async createScheduledSync(input, libraries, ctx) {
    var PlatformApi = libraries.PlatformApi
    var IafScriptEngine = libraries.IafScriptEngine
    var proj = await PlatformApi.IafProj.getCurrent(ctx)
    var provider = getActiveTelemetryDatasourceConfig(input)
    var connectorName = provider.connectorName
    var processorScript = provider.processorScript
    var ids = provider.orchestratorIds

    var query = { _namespaces: proj._namespaces, _userType: ids.scheduledUserType }
    var datasources = await IafScriptEngine.getDatasources(query, ctx)
    var filtered = datasources.filter(function (d) { return d._userType === ids.scheduledUserType && d._name === ids.scheduledName })
    for (var i = 0; i < filtered.length; i++) {
      await IafScriptEngine.removeDatasource({ orchId: filtered[i].id }, ctx)
    }

    var isCurrentDataSync = true
    var orchInterval = 5
    var evalExpr = provider.cmd.query
    var connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

    var datasourceResult = await IafScriptEngine.addDatasource(
      {
        _name: ids.scheduledName,
        _description: "Orchestrator to do a scheduled sync of telemetry data",
        _namespaces: proj._namespaces,
        _userType: ids.scheduledUserType,
        _orchschedule: { runinterval: '* * ' + (60 * orchInterval) },
        _params: {
          tasks: [
            {
              name: connectorName,
              _sequenceno: 1,
              _actualparams: connectorParams
            },
            {
              name: "default_script_target",
              _sequenceno: 2,
              _actualparams: {
                userType: processorScript.userType,
                _scriptName: processorScript.scheduledSyncScriptName,
                isCurrentDataSync: isCurrentDataSync
              }
            }
          ]
        }
      }, ctx
    )

    return datasourceResult
  },

  async wipeEverything(input, libraries, ctx) {
    var PlatformApi = libraries.PlatformApi
    var IafScriptEngine = libraries.IafScriptEngine
    var IafItemSvc = PlatformApi.IafItemSvc
    var proj = await PlatformApi.IafProj.getCurrent(ctx)
    var query = { _namespaces: proj._namespaces }

    var userTypeKeys = [
      "syncUserType",
      "realtimeUserType",
      "firstSyncUserType",
      "scheduledUserType",
      "fetcherUserType",
    ]
    var datasourceUserTypesToRemove = []
    for (var provKey in TELEMETRY_DATASOURCE_PROVIDERS) {
      var prov = TELEMETRY_DATASOURCE_PROVIDERS[provKey]
      for (var ki = 0; ki < userTypeKeys.length; ki++) {
        var ut = prov.orchestratorIds[userTypeKeys[ki]]
        if (ut && datasourceUserTypesToRemove.indexOf(ut) === -1) {
          datasourceUserTypesToRemove.push(ut)
        }
      }
    }

    var datasources = await IafScriptEngine.getDatasources(query, ctx)
    var toRemove = datasources.filter(function (d) { return datasourceUserTypesToRemove.indexOf(d._userType) !== -1 })
    for (var di = 0; di < toRemove.length; di++) {
      await IafScriptEngine.removeDatasource({ orchId: toRemove[di].id }, ctx)
    }

    var collectionUserTypesToWipe = [
      "bms_assets",
      "bms_equip_coll",
      "bms_point_limits_coll",
      "bms_rule_sparks_coll",
      "bms_spark_explain_coll",
      "bms_rules_coll",
      "iaf_telemetry_timeseries"
    ]
    for (var ci = 0; ci < collectionUserTypesToWipe.length; ci++) {
      var collections = await getCollection(IafItemSvc, collectionUserTypesToWipe[ci], ctx)
      if (!Array.isArray(collections) || collections.length === 0) continue
      for (var cj = 0; cj < collections.length; cj++) {
        var cid = collections[cj]._userItemId || collections[cj]._id
        if (!cid) continue
        await IafItemSvc.deleteRelatedItemsBulk(cid, { query: {} }, ctx, {})
        await IafItemSvc.deleteNamedUserItem(cid, ctx, {})
      }
    }

    return { message: 'All telemetry datasources and collections wiped' }
  },

  async runAll(input, libraries, ctx, callback) {
    await setupTelemetryDatasource.recreateTelemetryCollections(input, libraries, ctx, callback)
    await setupTelemetryDatasource.enableDatasourceIntegration(input, libraries, ctx, callback)
    await setupTelemetryDatasource.runInitialDatasourceSync(input, libraries, ctx)
    await setupTelemetryDatasource.createDatasourceFetcher(input, libraries, ctx, callback)
    await setupTelemetryDatasource.createScheduledSync(input, libraries, ctx)
    return { message: 'Full telemetry datasource setup complete' }
  },
}

export default setupTelemetryDatasource
