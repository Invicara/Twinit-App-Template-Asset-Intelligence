const CURRENT_MAKER_VERSION = '2.3.0'
const MIGRATE_PROJECT_VERSIONS = ['2.0.0', '2.1.0', '2.2.0', '2.2.1', '2.2.2']

/** quick-temp template name; composed into iaf_bms_helper at project create. */
const BMS_DATASOURCE_ADAPTER_SCRIPT_NAME = 'bmsDatasourceAdapterTemplate'
/** Child-project script _userType for the editable datasource adapter copy. */
const BMS_DATASOURCE_ADAPTER_USER_TYPE = 'iaf_bms_datasource_adapter'

// =============================================================================
// TELEMETRY DATASOURCE CONFIG
// =============================================================================
// Set activeTelemetryProvider to the key of the provider you configure below.

// You must complete TELEMETRY_DATASOURCE_PROVIDERS with your datasource details
// before running telemetry setup. Add at least one provider (e.g. "skyspark")
// with: connectorName, connection (url, uname, pwd, project), processorScript,
// orchestratorIds, and cmd.query.
// Optional cmd keys for the real-time fetcher (hisRead window), same semantics as 02b step 4:
//   fetcherEvalExpr — full Axon eval (overrides everything below if non-empty)
//   fetcherHisReadSpanAxon — only the DateSpan inside hisRead(...), e.g. "now()-7day..now()"
//   fetcherQueryIntervalMinutes — number; default 15; used when span is not set (minute-based window)
// Optional: 02b steps 6–7 (SkySpark point limits → bms_point_limits_coll). Set processorScript.pointLimitsSyncScriptName,
//   orchestratorIds.limitsSyncUserType / limitsSyncName, and optionally cmd.limitsQuery (defaults to cmd.query).
//   Pass input.runPointLimitsAfterTelemetry: true to runFullTelemetrySetup / createNewQuickModelViewProject to run 6+7 after
//   the rest of telemetry setup, or call script export runPointLimitsSetup (or enablePointLimitsOrchestrator + runPointLimitsSync).
// wipeTelemetrySetup — same role as 02b wipeEverything: removes telemetry orchestrators + BMS collections so you can run
//   runFullTelemetrySetup again from a clean slate (includes Project Maker alert orchestrators and bms_alert_coll).
//   tickets_coll, ticket_records_coll, and notifications_coll are not wiped (app data); all three are created if
//   missing during runFullTelemetrySetup. Call ensureTicketsCollection, ensureTicketRecordsCollection, or
//   ensureNotificationsCollection to repair any NUC without full telemetry.
// const TELEMETRY_DATASOURCE_PROVIDERS = {
	// Example shape – replace with your values or add your own provider key:
	// skyspark: {
	//   connectorName: "J2_connector",
	//   connection: { url: "", uname: "", pwd: "", project: "" },
	//   processorScript: { userType: "iaf_bms_helper", uploadScriptName: "uploadBMSAssets", firstSyncScriptName: "secondStepFirstSyncOrch", scheduledSyncScriptName: "secondStepScheduledSyncOrch", pointLimitsSyncScriptName: "secondStepPointLimitsSyncOrch" },
	//   orchestratorIds: { ..., limitsSyncUserType: "skyspark_point_limits_sync", limitsSyncName: "SkySpark point limits sync", fetcherUserType: "sbg_aia_fetcher", fetcherName: "sbg_aia_fetcher" },
	//   cmd: { query: `readAll(equip).sort("dis").map(...)` }
	// },
// };

const activeTelemetryProvider = "skyspark"
const TELEMETRY_DATASOURCE_PROVIDERS = {
	skyspark: {
        connectorName: "J2_connector",
        connection: {
            url: "https://sbg.invicara.com/api",
            uname: "assetintel",
            pwd: "J2P28-YV5N4-2K67C",
            project: "iputExchange"
        },
        processorScript: {
            userType: "iaf_bms_helper",
            adapterScriptUserType: "iaf_bms_datasource_adapter",
            uploadScriptName: "uploadBMSAssets",
            firstSyncScriptName: "secondStepFirstSyncOrch",
            scheduledSyncScriptName: "secondStepScheduledSyncOrch",
			pointLimitsSyncScriptName: "secondStepPointLimitsSyncOrch",
			alertsBackfillSyncScriptName: "processAlertsBackfill",
			alertsScheduledSyncScriptName: "processAlertsScheduled",
			spaceComfortScriptUserType: "metric_setup_scripts",
			spaceComfortScheduledScriptName: "processSpaceComfortMetricsScheduled",
			spaceComfortBackfillScriptName: "processSpaceComfortMetricsBackfill",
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
			limitsSyncUserType: "skyspark_point_limits_sync",
			limitsSyncName: "SkySpark point limits sync",
			alertBackfillUserType: "alerts_backfill_sync",
			alertBackfillName: "Alerts 90-day backfill",
			alertUserType: "alerts_scheduled_sync",
			alertName: "Alerts scheduled sync",
			spaceComfortBackfillUserType: "space_comfort_metrics_backfill",
			spaceComfortBackfillName: "Space comfort metrics backfill",
			spaceComfortScheduledUserType: "space_comfort_metrics_sync",
			spaceComfortScheduledName: "Space comfort metrics sync",
        },
        cmd: {
            query: `readAll(equip).sort("dis").map(e => do
                    points: readAll(point and equipRef==e->id)
                    e.set("points", points)
                    end)`,
            // Wider hisRead on each fetcher run (see buildSkysparkFetcherEvalExpr):
            // fetcherHisReadSpanAxon: "now()-7day..now()",
            // fetcherQueryIntervalMinutes: 15,
            fetcherEvalExpr: "readAll(point).hisRead(now()-7day..now())",
			spaceComfortMetricsQuery: 'readAll((humidity or temperature or co2) and spaceRef).hisRead(now()-15min..now())',
			spaceComfortMetricsQueryBackfill: 'readAll((humidity or temperature or co2) and spaceRef).hisRead(now()-7day..now())',
        }
    },
}

function _assertTelemetryConfigCompleted(provider, key) {
	const missing = []
	if (!provider.connectorName) missing.push('connectorName')
	if (!provider.connection || typeof provider.connection !== 'object') missing.push('connection')
	else {
		if (!provider.connection.url) missing.push('connection.url')
		if (provider.connection.uname === undefined && provider.connection.pwd === undefined) missing.push('connection.uname/pwd')
	}
	if (!provider.processorScript || !provider.processorScript.userType) missing.push('processorScript.userType')
	if (!provider.orchestratorIds || !provider.orchestratorIds.syncUserType) missing.push('orchestratorIds')
	if (!provider.cmd || !provider.cmd.query) missing.push('cmd.query')

	if (missing.length > 0) {
		throw new Error(
			`TELEMETRY_DATASOURCE_PROVIDERS["${key}"] is not complete. Missing or empty: ${missing.join(', ')}. ` +
			'Complete TELEMETRY_DATASOURCE_PROVIDERS in ProjectMaker.js (connection, processorScript, orchestratorIds, cmd.query) before running telemetry setup.'
		)
	}
}

function getActiveTelemetryDatasourceConfig(input) {
	const key = (input && input.datasourceProvider) || activeTelemetryProvider
	const base = TELEMETRY_DATASOURCE_PROVIDERS[key]
	if (!base) {
		throw new Error(
			`TELEMETRY_DATASOURCE_PROVIDERS["${key}"] is not defined. ` +
			`Available keys: ${Object.keys(TELEMETRY_DATASOURCE_PROVIDERS).join(', ') || '(none)'}. ` +
			'Complete TELEMETRY_DATASOURCE_PROVIDERS in ProjectMaker.js before running telemetry setup.'
		);
	}
	let provider = base
	const connPatch = input && (input.skysparkConnection || input.connection)
	if (connPatch && typeof connPatch === 'object') {
		provider = { ...provider, connection: { ...provider.connection, ...connPatch } }
	}
	if (input && input.cmd && typeof input.cmd === 'object') {
		provider = { ...provider, cmd: { ...provider.cmd, ...input.cmd } }
	}
	_assertTelemetryConfigCompleted(provider, key)
	return provider
}

function buildConnectorTaskParams(provider, options = {}) {
	const { connection, connectorName } = provider
	if (connectorName === "J2_connector") {
		return {
			action: options.action || "eval",
			...connection,
			...(options.cmd != null && { cmd: options.cmd })
		};
	}
	return { ...connection, ...options }
}

/** Axon for fetcher orchestrator: readAll(point).hisRead(...) — aligns with 02b createDatasourceFetcher. */
function buildSkysparkFetcherEvalExpr(provider) {
	const cmd = provider && provider.cmd && typeof provider.cmd === 'object' ? provider.cmd : {}
	const full = cmd.fetcherEvalExpr != null && String(cmd.fetcherEvalExpr).trim()
	if (full) return String(cmd.fetcherEvalExpr).trim()
	const spanOnly = cmd.fetcherHisReadSpanAxon != null && String(cmd.fetcherHisReadSpanAxon).trim()
	if (spanOnly) {
		return `readAll(point).hisRead(${String(cmd.fetcherHisReadSpanAxon).trim()})`
	}
	const n = Number(cmd.fetcherQueryIntervalMinutes)
	const queryInterval = Number.isFinite(n) && n > 0 ? Math.round(n) : 15
	return `readAll(point).hisRead(now()- ${queryInterval}minute..now())`
}

const _getCollection = async (IafItemSvc, _userType, ctx, query = {}) => {
	const res = await IafItemSvc.getNamedUserItems({
		query: { _userType, _kind: "collection", ...query }
	}, ctx)
	return res._list
}

const _recreateTelemetryCollections = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)

	const existingEquipCollection = await _getCollection(IafItemSvc, 'bms_equip_coll', ctx)
	const existingPointsCollection = await _getCollection(IafItemSvc, 'bms_points_coll', ctx)

	const existingEquip = existingEquipCollection?.[0]
	if (existingEquip?._id) {
		await IafItemSvc.deleteNamedUserItem(existingEquip._id, ctx, {})
	}

	const bmsTelemetryCollectionInfo = {
		_name: 'bms_equip_coll',
		_shortName: 'bms_equip_coll',
		_namespaces: proj._namespaces,
		_description: 'BMS equipment from datasource',
		_userType: 'bms_equip_coll',
	}

	const telemetryCollectionRes = await IafItemSvc.createNamedUserItems(
		[bmsTelemetryCollectionInfo],
		'NamedTelemetryCollection',
		ctx
	)

	const createdEquipColl = telemetryCollectionRes._list?.[0] || telemetryCollectionRes[0]
	const equipCollId = createdEquipColl?._id || createdEquipColl?._userItemId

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

	const existingPoints = existingPointsCollection?.[0]
	if (existingPoints?._id) {
		await IafItemSvc.deleteNamedUserItem(existingPoints._id, ctx, {})
	}

	const pointsTelemetryCollectionInfo = {
		_name: 'bms_points_coll',
		_shortName: 'bms_points_coll',
		_namespaces: proj._namespaces,
		_description: 'BMS sensor points from datasource',
		_userType: 'iaf_telemetry_timeseries',
	}

	const pointsCollectionRes = await IafItemSvc.createNamedUserItems(
		[pointsTelemetryCollectionInfo],
		'NamedTelemetryCollection',
		ctx
	)

	const createdPointsColl = pointsCollectionRes._list?.[0] || pointsCollectionRes[0]
	const pointsCollId = createdPointsColl?._id || createdPointsColl?._userItemId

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

	if (callback) callback('STEP 14: Recreated telemetry collections')
}

const _enableDatasourceIntegration = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const { IafProj } = PlatformApi
	const proj = await IafProj.getCurrent(ctx)

	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, connection, processorScript, orchestratorIds: ids } = provider

	const bms_coll = await IafScriptEngine.createOrRecreateCollection(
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

	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)

	const syncOrch = datasources.filter(d => d._userType === ids.syncUserType && d._name === ids.syncName)
	if (syncOrch.length > 0) {
		await IafScriptEngine.removeDatasource({ orchId: syncOrch[0].id }, ctx)
	}

	const syncConnectorParams = buildConnectorTaskParams(provider, { action: "config" })

	// skyspark SYNC
	await IafScriptEngine.addDatasource(
		{
			_name: "skyspark SYNC",
			_description: "Telemetry datasource integration SYNC",
			_namespaces: proj._namespaces,
			_userType: "skyspark_sync",
			_instant: true,
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: syncConnectorParams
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

	const realtimeOrch = datasources.filter(d => d._userType === ids.realtimeUserType && d._name === ids.realtimeName)
	if (realtimeOrch.length > 0) {
		await IafScriptEngine.removeDatasource({ orchId: realtimeOrch[0].id }, ctx)
	}

	const realtimeConnectorParams = buildConnectorTaskParams(provider)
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

	const filteredDatasources = datasources.filter(d => d._userType === ids.firstSyncUserType && d._name === ids.firstSyncName)
	for (const datasource of filteredDatasources) {
		await IafScriptEngine.removeDatasource({ orchId: datasource.id }, ctx);
	}

	const evalExpr = provider.cmd.query
	const firstSyncConnectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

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

	if (callback) callback('STEP 16: Enabled datasource integration')
}

/** Start an orchestrator run during telemetry setup (fire-and-forget, non-blocking). */
function _triggerOrchestratorRun(IafScriptEngine, proj, orchestratorId, ctx, label) {
	IafScriptEngine.runDatasource({ _namespaces: proj._namespaces, orchestratorId }, ctx).catch((err) => {
		console.warn(`Telemetry: ${label || orchestratorId} trigger failed (non-blocking):`, err)
	})
	return { triggered: true, label, orchestratorId }
}

const _runIntialDatasourceSync = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)

	const syncOrch = datasources.filter(d => d._userType === ids.syncUserType && d._name === ids.syncName)
	if (syncOrch.length === 0) throw new Error(`Orchestrator "${ids.syncName}" not found. Run "Enable/Reset Telemetry Datasource Integration" first.`)
	await _triggerOrchestratorRun(IafScriptEngine, proj, syncOrch[0].id, ctx, ids.syncName)

	const firstSyncOrch = datasources.filter(d => d._userType === ids.firstSyncUserType && d._name === ids.firstSyncName)
	if (firstSyncOrch.length === 0) throw new Error(`Orchestrator "${ids.firstSyncName}" not found. Run "Enable/Reset Telemetry Datasource Integration" first.`)
	return _triggerOrchestratorRun(IafScriptEngine, proj, firstSyncOrch[0].id, ctx, ids.firstSyncName)
}

const _createDatasourceFetcher = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const namespaces = proj?._namespaces ?? ctx?._namespaces
	if (!namespaces) {
		throw new Error('_createDatasourceFetcher: could not resolve _namespaces (getCurrent or ctx missing).')
	}
	const evalExpr = buildSkysparkFetcherEvalExpr(provider)
	const connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

	await IafScriptEngine.addDatasource({
		_name: provider.orchestratorIds.fetcherName,
		_description: "Real-time telemetry fetcher",
		_namespaces: namespaces,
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
	if (callback) callback('STEP 18: Created datasource fetcher')
}

const _createOrRecreateScheduledSBGSyncDatasource = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids } = provider

	const query = { _namespaces: proj._namespaces, _userType: ids.scheduledUserType }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const filtered = datasources.filter(d => d._userType === ids.scheduledUserType && d._name === ids.scheduledName)
	for (const datasource of filtered) {
		await IafScriptEngine.removeDatasource({ orchId: datasource.id }, ctx)
	}

	const isCurrentDataSync = true
	const orchInterval = 5
	const evalExpr = provider.cmd.query
	const connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.scheduledName,
			_description: "Orchestrator to do a scheduled sync of telemetry data",
			_namespaces: proj._namespaces,
			_userType: ids.scheduledUserType,
			_orchschedule: { runinterval: `* * ${60 * orchInterval}` },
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
							isCurrentDataSync
						}
					}
				]
			}
		}, ctx
	)

	if (callback) callback('STEP 19: Created/recreated scheduled SBG sync datasource')
}

/** 02b step 6: collection + index + point limits sync orchestrator (secondStepPointLimitsSyncOrch). */
const _enablePointLimitsOrchestrator = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids } = provider

	if (!processorScript.pointLimitsSyncScriptName) {
		throw new Error(
			'processorScript.pointLimitsSyncScriptName is required for point limits (02b step 6), e.g. "secondStepPointLimitsSyncOrch".'
		)
	}
	if (!ids.limitsSyncUserType || !ids.limitsSyncName) {
		throw new Error(
			'orchestratorIds.limitsSyncUserType and limitsSyncName are required for point limits (e.g. skyspark_point_limits_sync / "SkySpark point limits sync").'
		)
	}

	const limitsColl = await IafScriptEngine.createOrRecreateCollection(
		{
			_name: 'bms_point_limits_coll',
			_shortName: 'bms_point_limits_coll',
			_namespaces: proj._namespaces,
			_description: 'Flat SkySpark point rows (curVal, highLimit, lowLimit, sp, etc.) for limit/status UI',
			_userType: 'bms_point_limits_coll'
		},
		ctx
	)

	await IafScriptEngine.createOrRecreateIndex({
		_id: limitsColl._id,
		indexDefs: [
			{
				key: {
					navName: 'text',
					'id.display': 'text',
					'ipa_data.properties.id.val': 'text',
					'ipa_data.Haystack Tags': 'text',
					_equipDis: 'text',
					_equipRef: 'text'
				},
				options: {
					name: 'bms_point_limits_search_index',
					default_language: 'english'
				}
			}
		]
	}, ctx)

	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const existing = datasources.filter(
		d => d._userType === ids.limitsSyncUserType && d._name === ids.limitsSyncName
	)
	for (const d of existing) {
		await IafScriptEngine.removeDatasource({ orchId: d.id }, ctx)
	}

	const limitsExpr =
		provider.cmd.limitsQuery != null && String(provider.cmd.limitsQuery).trim()
			? String(provider.cmd.limitsQuery).trim()
			: provider.cmd.query
	const limitsConnectorParams = buildConnectorTaskParams(provider, { action: 'eval', cmd: limitsExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.limitsSyncName,
			_description: 'Eval SkySpark equip+points query and persist one item per point to bms_point_limits_coll',
			_namespaces: proj._namespaces,
			_userType: ids.limitsSyncUserType,
			_instant: true,
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: limitsConnectorParams
					},
					{
						name: 'default_script_target',
						_sequenceno: 2,
						_actualparams: {
							userType: processorScript.userType,
							_scriptName: processorScript.pointLimitsSyncScriptName
						}
					}
				]
			}
		},
		ctx
	)

	if (callback) callback('Telemetry: enabled SkySpark point limits orchestrator')
}

/** 02b step 7: run the point limits sync orchestrator once. */
const _runPointLimitsSync = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const orch = datasources.filter(
		d => d._userType === ids.limitsSyncUserType && d._name === ids.limitsSyncName
	)
	if (orch.length === 0) {
		throw new Error(
			`Orchestrator "${ids.limitsSyncName}" not found. Run enablePointLimitsOrchestrator (02b step 6) first.`
		)
	}
	return IafScriptEngine.runDatasource(
		{ _namespaces: proj._namespaces, orchestratorId: orch[0].id },
		ctx
	)
}

const _runPointLimitsSetup = async (input, libraries, ctx, callback) => {
	await _enablePointLimitsOrchestrator(input, libraries, ctx, callback)
	await _runPointLimitsSync(input, libraries, ctx)
	if (callback) callback('Telemetry: point limits sync run complete (02b steps 6–7)')
}

/** Collect orchestrator _userTypes from every provider (02b-style) + Project Maker alert orchestrators. */
function _collectTelemetryOrchestratorUserTypesToRemove() {
	const keys = [
		'syncUserType',
		'realtimeUserType',
		'firstSyncUserType',
		'scheduledUserType',
		'fetcherUserType',
		'limitsSyncUserType',
		'sparksSyncUserType',
		'sparkExplainSyncUserType',
		'rulesCatalogSyncUserType',
		'rulesSyncUserType',
		'alertBackfillUserType',
		'alertUserType',
		'spaceComfortBackfillUserType',
		'spaceComfortScheduledUserType',
	]
	const out = []
	for (const provKey of Object.keys(TELEMETRY_DATASOURCE_PROVIDERS)) {
		const ids = TELEMETRY_DATASOURCE_PROVIDERS[provKey]?.orchestratorIds
		if (!ids) continue
		for (const k of keys) {
			const ut = ids[k]
			if (ut && !out.includes(ut)) out.push(ut)
		}
	}
	return out
}

/**
 * Same idea as 02b-setupTelemetryDatasource wipeEverything: remove telemetry-related datasources and wipe BMS collections
 * so runFullTelemetrySetup can recreate everything from scratch.
 */
const _wipeTelemetrySetup = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const query = { _namespaces: proj._namespaces }

	const datasourceUserTypesToRemove = _collectTelemetryOrchestratorUserTypesToRemove()
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const toRemove = datasources.filter(d => datasourceUserTypesToRemove.includes(d._userType))
	for (const d of toRemove) {
		await IafScriptEngine.removeDatasource({ orchId: d.id }, ctx)
	}

	const collectionUserTypesToWipe = [
		'bms_assets',
		'bms_equip_coll',
		'bms_point_limits_coll',
		'bms_rule_sparks_coll',
		'bms_spark_explain_coll',
		'bms_rules_coll',
		'iaf_telemetry_timeseries',
		'bms_alert_coll',
		'space_comfort_telemetry_coll',
	]

	for (const userType of collectionUserTypesToWipe) {
		const collections = await _getCollection(IafItemSvc, userType, ctx)
		if (!Array.isArray(collections) || collections.length === 0) continue
		for (const coll of collections) {
			const cid = coll._userItemId || coll._id
			if (!cid) continue
			await IafItemSvc.deleteRelatedItemsBulk(cid, { query: {} }, ctx, {})
			await IafItemSvc.deleteNamedUserItem(cid, ctx, {})
		}
	}

	if (callback) callback('Telemetry: wiped all telemetry datasources and BMS collections')
	return { message: 'All telemetry datasources and collections wiped' }
}

const _ensureAlertNamedUserCollection = async (input, libraries, ctx) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const existing = await _getCollection(IafItemSvc, 'bms_alert_coll', ctx)
	if (existing?.length) return
	await IafItemSvc.createNamedUserItems(
		[
			{
				_name: "Alert Collection",
				_shortName: "alert_coll",
				_description: "Named User Collection to store alert data",
				_namespaces: proj._namespaces,
				_userType: "bms_alert_coll",
			},
		],
		"NamedUserCollection",
		ctx
	)
}

/** Named user collection for live ticket rows (UI / ticketService use _userType tickets_coll). Idempotent. */
const _ensureTicketsNamedUserCollection = async (input, libraries, ctx) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const existing = await _getCollection(IafItemSvc, 'tickets_coll', ctx)
	if (existing?.length) return
	await IafItemSvc.createNamedUserItems(
		[
			{
				_name: "Tickets Collection",
				_shortName: "tickets_coll",
				_description: "Named User Collection for ticketing data",
				_namespaces: proj._namespaces,
				_userType: "tickets_coll",
			},
		],
		"NamedUserCollection",
		ctx
	)
}

/** Named user collection for ticket audit / historical records (related items; _userType ticket_records_coll). Idempotent. */
const _ensureTicketRecordsNamedUserCollection = async (input, libraries, ctx) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const existing = await _getCollection(IafItemSvc, 'ticket_records_coll', ctx)
	if (existing?.length) return
	await IafItemSvc.createNamedUserItems(
		[
			{
				_name: "Ticket records Collection",
				_shortName: "ticket_records_coll",
				_description: "Named User Collection for ticket audit and historical ticket records",
				_namespaces: proj._namespaces,
				_userType: "ticket_records_coll",
			},
		],
		"NamedUserCollection",
		ctx
	)
}

/** Named user collection for ticket assignment notifications (notificationService _userType notifications_coll). Idempotent. */
const _ensureNotificationsNamedUserCollection = async (input, libraries, ctx) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const existing = await _getCollection(IafItemSvc, 'notifications_coll', ctx)
	if (existing?.length) return
	await IafItemSvc.createNamedUserItems(
		[
			{
				_name: "Notifications Collection",
				_shortName: "notifications_coll",
				_description: "Named User Collection for ticket assignment notifications",
				_namespaces: proj._namespaces,
				_userType: "notifications_coll",
			},
		],
		"NamedUserCollection",
		ctx
	)
}

const _setupAlertsBackfillOrchestrator = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids } = provider

	if (!ids.alertBackfillUserType || !ids.alertBackfillName) {
		throw new Error(
			'TELEMETRY_DATASOURCE_PROVIDERS orchestratorIds must define alertBackfillUserType and alertBackfillName for alert backfill.'
		)
	}

	// ~3 calendar months via 90 days (same 30-day month convention)
	let evalExpr = `do
					span: now()-90day..now()
					sparks: ruleSparks(null, span, null)
					hisGrid: ruleSparkHis(sparks)
					sparkExplains: sparks.map(s => ruleSparkExplain(s))
					return [hisGrid, sparkExplains]
					end`
	

	const connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.alertBackfillName,
			_description: "One-time orchestrator to pull historical alert data (90 days) into bms_alert_coll",
			_namespaces: proj._namespaces,
			_userType: ids.alertBackfillUserType,
			_instant: true,
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: connectorParams,
					},
					{
						name: "default_script_target",
						_sequenceno: 2,
						_actualparams: {
							userType: processorScript.userType,
							_scriptName: processorScript.alertsScheduledSyncScriptName,
						},
					},
				],
			},
		},
		ctx
	)
}

const _runAlertsBackfillOrchestratorOnce = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const backfillOrch = datasources.filter(
		d => d._userType === ids.alertBackfillUserType && d._name === ids.alertBackfillName
	)
	if (backfillOrch.length === 0) {
		throw new Error(
			`Orchestrator "${ids.alertBackfillName}" not found. Run alert orchestrator setup first.`
		)
	}
	return _triggerOrchestratorRun(
		IafScriptEngine,
		proj,
		backfillOrch[0].id,
		ctx,
		ids.alertBackfillName
	)
}

const _setupAlertsScedhuldeOrchestrator = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids } = provider

	const orchInterval = 5
	const evalExpr = `do
					span: now()-5minute..now()
					sparks: ruleSparks(null, span, null)
					hisGrid: ruleSparkHis(sparks)
					sparkExplains: sparks.map(s => ruleSparkExplain(s))
					return [hisGrid, sparkExplains]
					end`
	const connectorParams = buildConnectorTaskParams(provider, { action: "eval", cmd: evalExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.alertName,
			_description: "Scheduled orchestrator to sync alerts from the last 5 minutes into bms_alert_coll",
			_namespaces: proj._namespaces,
			_userType: ids.alertUserType,
			_orchschedule: { runinterval: `* * ${60 * orchInterval}` },
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: connectorParams,
					},
					{
						name: "default_script_target",
						_sequenceno: 2,
						_actualparams: {
							userType: processorScript.userType,
							_scriptName: processorScript.alertsScheduledSyncScriptName,
						},
					},
				],
			},
		},
		ctx
	)
}

const _removeSpaceComfortOrchestrators = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const userTypes = new Set([
		ids.spaceComfortBackfillUserType,
		ids.spaceComfortScheduledUserType,
	].filter(Boolean))
	const datasources = await IafScriptEngine.getDatasources({ _namespaces: proj._namespaces }, ctx)
	for (const d of datasources) {
		if (userTypes.has(d._userType)) {
			await IafScriptEngine.removeDatasource({ orchId: d.id }, ctx)
		}
	}
}

const _ensureSpaceComfortTelemetryCollection = async (input, libraries, ctx) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const existing = await _getCollection(IafItemSvc, 'space_comfort_telemetry_coll', ctx)
	if (existing?.length) return existing[0]

	const createRes = await IafItemSvc.createNamedUserItems(
		[
			{
				_name: 'Space Comfort Telemetry',
				_shortName: 'spaceComfort',
				_description: 'NamedTelemetryCollection for home-page space comfort metrics (humidity, temperature, CO2)',
				_namespaces: proj._namespaces,
				_userType: 'space_comfort_telemetry_coll',
				_tsProperties: { _granularity: 'minutes' },
			},
		],
		'NamedTelemetryCollection',
		ctx
	)

	const created = createRes._list?.[0] || createRes[0]
	const collId = created?._id || created?._userItemId
	if (collId) {
		await libraries.IafScriptEngine.createOrRecreateIndex(
			{
				_id: collId,
				indexDefs: [
					{
						key: {
							measurementType: 'text',
							name: 'text',
							navName: 'text',
							spaceName: 'text',
							equipName: 'text',
							_sourceId: 'text',
						},
						options: {
							name: 'space_comfort_search_index',
							default_language: 'english',
						},
					},
				],
			},
			ctx
		)
	}
	return created
}

const _setupSpaceComfortBackfillOrchestrator = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids, cmd } = provider
	const evalExpr = cmd.spaceComfortMetricsQueryBackfill
	if (!evalExpr) {
		throw new Error('Missing cmd.spaceComfortMetricsQueryBackfill in TELEMETRY_DATASOURCE_PROVIDERS')
	}

	const connectorParams = buildConnectorTaskParams(provider, { action: 'eval', cmd: evalExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.spaceComfortBackfillName,
			_description: 'One-time backfill for humidity, temperature, and CO2 space comfort metrics into space_comfort_telemetry_coll',
			_namespaces: proj._namespaces,
			_userType: ids.spaceComfortBackfillUserType,
			_instant: true,
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: connectorParams,
					},
					{
						name: 'default_script_target',
						_sequenceno: 2,
						_actualparams: {
							userType: processorScript.spaceComfortScriptUserType,
							_scriptName: processorScript.spaceComfortBackfillScriptName,
						},
					},
				],
			},
		},
		ctx
	)
}

const _runSpaceComfortBackfillOnce = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const query = { _namespaces: proj._namespaces }
	const datasources = await IafScriptEngine.getDatasources(query, ctx)
	const backfillOrch = datasources.filter(
		d => d._userType === ids.spaceComfortBackfillUserType && d._name === ids.spaceComfortBackfillName
	)
	if (backfillOrch.length === 0) {
		throw new Error(
			`Orchestrator "${ids.spaceComfortBackfillName}" not found. Run space comfort orchestrator setup first.`
		)
	}
	return _triggerOrchestratorRun(
		IafScriptEngine,
		proj,
		backfillOrch[0].id,
		ctx,
		ids.spaceComfortBackfillName
	)
}

const _setupSpaceComfortScheduledOrchestrator = async (input, libraries, ctx) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const provider = getActiveTelemetryDatasourceConfig(input)
	const { connectorName, processorScript, orchestratorIds: ids, cmd } = provider
	const evalExpr = cmd.spaceComfortMetricsQuery
	if (!evalExpr) {
		throw new Error('Missing cmd.spaceComfortMetricsQuery in TELEMETRY_DATASOURCE_PROVIDERS')
	}

	const orchIntervalMinutes = 5
	const connectorParams = buildConnectorTaskParams(provider, { action: 'eval', cmd: evalExpr })

	await IafScriptEngine.addDatasource(
		{
			_name: ids.spaceComfortScheduledName,
			_description: 'Scheduled sync for humidity, temperature, and CO2 space comfort metrics (last 5 minutes) into space_comfort_telemetry_coll',
			_namespaces: proj._namespaces,
			_userType: ids.spaceComfortScheduledUserType,
			_orchschedule: { runinterval: `* * ${60 * orchIntervalMinutes}` },
			_params: {
				tasks: [
					{
						name: connectorName,
						_sequenceno: 1,
						_actualparams: connectorParams,
					},
					{
						name: 'default_script_target',
						_sequenceno: 2,
						_actualparams: {
							userType: processorScript.spaceComfortScriptUserType,
							_scriptName: processorScript.spaceComfortScheduledScriptName,
						},
					},
				],
			},
		},
		ctx
	)
}

const _setupSpaceComfortOrchestrators = async (input, libraries, ctx, callback) => {
	await _ensureSpaceComfortTelemetryCollection(input, libraries, ctx)
	await _removeSpaceComfortOrchestrators(input, libraries, ctx)
	await _setupSpaceComfortBackfillOrchestrator(input, libraries, ctx)

	try {
		await _runSpaceComfortBackfillOnce(input, libraries, ctx)
		if (callback) callback('STEP 22a: Space comfort metrics backfill triggered')
	} catch (backfillErr) {
		const msg = backfillErr && backfillErr.message ? backfillErr.message : String(backfillErr)
		console.error('Telemetry: space comfort metrics backfill run failed:', backfillErr)
		if (callback) {
			callback(`STEP 22: Space comfort metrics backfill failed (${msg}); orchestrator was created, retry later`)
		}
	}

	await _setupSpaceComfortScheduledOrchestrator(input, libraries, ctx)

	const proj = await libraries.PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const datasources = await libraries.IafScriptEngine.getDatasources({ _namespaces: proj._namespaces }, ctx)
	const scheduledOrch = datasources.filter(
		d => d._userType === ids.spaceComfortScheduledUserType && d._name === ids.spaceComfortScheduledName
	)
	if (scheduledOrch[0]?.id) {
		_triggerOrchestratorRun(
			libraries.IafScriptEngine,
			proj,
			scheduledOrch[0].id,
			ctx,
			ids.spaceComfortScheduledName
		)
	}

	if (callback) callback('STEP 22: Space comfort metrics orchestrators configured')
}

const _setupAlertOrchestrators = async (input, libraries, ctx, callback) => {
	await _ensureAlertNamedUserCollection(input, libraries, ctx)
	await _setupAlertsBackfillOrchestrator(input, libraries, ctx)
	try {
		await _runAlertsBackfillOrchestratorOnce(input, libraries, ctx)
		if (callback) callback('STEP 21a: Alert backfill triggered')
	} catch (backfillErr) {
		const msg = backfillErr && backfillErr.message ? backfillErr.message : String(backfillErr)
		console.error('Telemetry: alert backfill run failed:', backfillErr)
		if (callback) callback(`STEP 21: Alert backfill run failed (${msg}); orchestrator was created, retry from the platform later`)
	}
	await _setupAlertsScedhuldeOrchestrator(input, libraries, ctx)
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const datasources = await IafScriptEngine.getDatasources({ _namespaces: proj._namespaces }, ctx)
	const scheduledOrch = datasources.filter(
		d => d._userType === ids.alertUserType && d._name === ids.alertName
	)
	if (scheduledOrch[0]?.id) {
		_triggerOrchestratorRun(
			IafScriptEngine,
			proj,
			scheduledOrch[0].id,
			ctx,
			ids.alertName
		)
	}
	if (callback) callback('STEP 21: Alert orchestrators configured')
}

// =============================================================================
// =============================================================================
// AIA SETUP (delegates to aiaSetupTemplate quick-temp script)
// =============================================================================

const CHART_TOOLS_SCRIPT_USER_TYPE = 'chart_tools_scripts'
/** Runtime _userType for AIA setup script copied into each new child project. */
const AIA_SETUP_SCRIPT_USER_TYPE = 'aia_setup_scripts'

function _buildProjectCtx(libraries, project) {
	const { IafSession } = libraries.PlatformApi
	return {
		_namespaces: project && project._namespaces ? project._namespaces : [],
		authToken: IafSession.getAuthToken(),
	}
}

function _resolveAiaSetupTemplate(scriptTemplates) {
	if (!scriptTemplates || !scriptTemplates.length) return null
	return scriptTemplates.find(st => st._name === 'aiaSetupTemplate') || null
}

/** Import ES module source already stored on a script version (_userData). */
async function _importScriptUserData(source) {
	if (!source || typeof source !== 'string') return null
	const blob = new Blob([source], { type: 'application/javascript' })
	const url = URL.createObjectURL(blob)
	try {
		let mod
		try {
			mod = await import(/* webpackIgnore: true */ url)
		} catch (nativeImportErr) {
			console.warn('aiaSetupTemplate native import failed, trying eval import:', nativeImportErr)
			mod = await eval('import("' + url + '")')
		}
		return mod && mod.default ? mod.default : mod
	} finally {
		URL.revokeObjectURL(url)
	}
}

/** Load aiaSetupTemplate from child aia_setup_scripts or manager quick-temp _userData. */
async function _loadAiaSetupModule(libraries, ctx, scriptTemplates) {
	const { PlatformApi } = libraries
	const { IafProj } = PlatformApi

	// Prefer copy deployed on the current (child) project during manual re-runs.
	try {
		const currentProject = await IafProj.getCurrent(ctx)
		const childScripts = await IafProj.getScripts(currentProject, { query: { _userType: AIA_SETUP_SCRIPT_USER_TYPE } })
		if (childScripts && childScripts.length) {
			const childTpl = childScripts[0]
			const childVersion = childTpl._versions && childTpl._versions.length
				? (childTpl._versions.find(v => v._version === childTpl._tipVersion) || childTpl._versions[0])
				: null
			if (childVersion && childVersion._userData) {
				const mod = await _importScriptUserData(childVersion._userData)
				if (mod) {
					console.log('aiaSetupTemplate loaded from child project aia_setup_scripts')
					return mod
				}
			}
		}
	} catch (childLoadErr) {
		console.warn('aiaSetupTemplate child-project load skipped:', childLoadErr)
	}

	let tpl = _resolveAiaSetupTemplate(scriptTemplates)
	if (!tpl) {
		const project = await IafProj.getCurrent(ctx)
		const templates = await IafProj.getScripts(project, { query: { _userType: 'quick-temp' } })
		tpl = _resolveAiaSetupTemplate(templates)
		scriptTemplates = templates
	}

	if (!tpl) {
		const names = (scriptTemplates || []).map(st => st._name).join(', ') || '(none)'
		throw new Error(`aiaSetupTemplate not in manager quick-temp scripts. Found: ${names}. Redeploy the template package.`)
	}

	const tipVersion = tpl._versions && tpl._versions.length
		? (tpl._versions.find(v => v._version === tpl._tipVersion) || tpl._versions[0])
		: null
	const userData = tipVersion && tipVersion._userData

	if (!userData) {
		throw new Error('aiaSetupTemplate has no _userData on its tip version. Redeploy the template package.')
	}

	const mod = await _importScriptUserData(userData)
	if (!mod) {
		throw new Error('aiaSetupTemplate _userData import returned empty module. Check the browser console.')
	}
	console.log('aiaSetupTemplate loaded from _userData')
	return mod
}

async function _withAiaSetupModule(libraries, ctx, scriptTemplates, fn) {
	const aia = await _loadAiaSetupModule(libraries, ctx, scriptTemplates)
	return fn(aia)
}

function _getScriptTipUserData(scriptTpl) {
	if (!scriptTpl) return ''
	const tipVersion =
		scriptTpl._versions && scriptTpl._versions.length
			? scriptTpl._versions.find(v => v._version === scriptTpl._tipVersion) || scriptTpl._versions[0]
			: null
	return (tipVersion && tipVersion._userData) || ''
}

/** Concatenate adapter + helper source for the runtime BMS processor script (orchestrator target). */
function _composeBmsProcessorScript(adapterUserData, helperUserData) {
	if (!adapterUserData || !String(adapterUserData).trim()) {
		return helperUserData
	}
	return (
		'/* === Datasource adapter (edit bmsDatasourceAdapterTemplate.mjs) === */\n' +
		adapterUserData +
		'\n\n/* === BMS helper (platform ingest — do not edit for datasource swaps) === */\n' +
		helperUserData
	)
}

/**
 * Upload BMS processor scripts to a project: editable adapter + composed iaf_bms_helper.
 * @returns {Promise<{ adapterUploaded: boolean, helperUploaded: boolean }>}
 */
async function _deployBmsProcessorScripts(project, scriptTemplates, bmsScriptUserType, adapterScriptUserType, libraries) {
	const { IafProj } = libraries.PlatformApi
	const bmsTemplate = scriptTemplates.find(st => st._name === 'bmsHelperTemplate')
	if (!bmsTemplate) {
		return { adapterUploaded: false, helperUploaded: false }
	}
	const adapterTemplate = scriptTemplates.find(st => st._name === BMS_DATASOURCE_ADAPTER_SCRIPT_NAME)
	const adapterUserData = _getScriptTipUserData(adapterTemplate)
	const helperUserData = _getScriptTipUserData(bmsTemplate)
	const composedUserData = _composeBmsProcessorScript(adapterUserData, helperUserData)
	const adapterUserType = adapterScriptUserType || BMS_DATASOURCE_ADAPTER_USER_TYPE

	let adapterUploaded = false
	if (adapterTemplate && adapterUserData) {
		await IafProj.addScript(project, {
			_name: 'BMS Datasource Adapter',
			_shortName: 'bmsDatasourceAdapter',
			_userType: adapterUserType,
			_version: { _userData: adapterUserData },
		})
		adapterUploaded = true
	}

	await IafProj.addScript(project, {
		_name: bmsTemplate._name,
		_shortName: bmsTemplate._shortName,
		_userType: bmsScriptUserType,
		_version: { _userData: composedUserData },
	})
	return { adapterUploaded, helperUploaded: true }
}

const runFullTelemetrySetup = async (input, libraries, ctx, callback) => {
	await _recreateTelemetryCollections(input, libraries, ctx, callback)
	await _ensureTicketsNamedUserCollection(input, libraries, ctx)
	await _ensureTicketRecordsNamedUserCollection(input, libraries, ctx)
	await _ensureNotificationsNamedUserCollection(input, libraries, ctx)
	if (callback) callback('STEP 15: Ensured tickets, ticket records, and notifications collections')
	await _enableDatasourceIntegration(input, libraries, ctx, callback)
	try {
		await _runIntialDatasourceSync(input, libraries, ctx)
		if (callback) callback('STEP 17: Initial datasource sync triggered')
	} catch (initialSyncErr) {
		const msg = initialSyncErr && initialSyncErr.message ? initialSyncErr.message : String(initialSyncErr)
		console.error('Telemetry: initial datasource sync run failed:', initialSyncErr)
		if (callback) {
			callback(`STEP 17: Initial datasource sync failed (${msg}); orchestrators were created, retry sync from the platform later`)
		}
	}
	await _createDatasourceFetcher(input, libraries, ctx, callback)
	await _createOrRecreateScheduledSBGSyncDatasource(input, libraries, ctx, callback)
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const datasources = await IafScriptEngine.getDatasources({ _namespaces: proj._namespaces }, ctx)
	const scheduledOrch = datasources.filter(
		d => d._userType === ids.scheduledUserType && d._name === ids.scheduledName
	)
	if (scheduledOrch[0]?.id) {
		_triggerOrchestratorRun(
			IafScriptEngine,
			proj,
			scheduledOrch[0].id,
			ctx,
			ids.scheduledName
		)
		if (callback) callback('STEP 20: SBG scheduled sync triggered')
	}
	// Belt-and-suspenders: even though _setupAlertOrchestrators already catches
	// its internal backfill-run failure, wrap the whole call so any other
	// failure (network blip on getDatasources, addDatasource, etc.) still
	// allows downstream AIA setup to run instead of aborting project creation.
	try {
		await _setupAlertOrchestrators(input, libraries, ctx, callback)
	} catch (alertSetupErr) {
		const msg = alertSetupErr && alertSetupErr.message ? alertSetupErr.message : String(alertSetupErr)
		console.error('Telemetry: alert orchestrator setup failed:', alertSetupErr)
		if (callback) callback(`STEP 21: Alert orchestrator setup failed (${msg}); continuing with AIA setup`)
	}
	try {
		await _setupSpaceComfortOrchestrators(input, libraries, ctx, callback)
	} catch (spaceComfortErr) {
		const msg = spaceComfortErr && spaceComfortErr.message ? spaceComfortErr.message : String(spaceComfortErr)
		console.error('Telemetry: space comfort orchestrator setup failed:', spaceComfortErr)
		if (callback) callback(`STEP 22: Space comfort orchestrator setup failed (${msg}); continuing with AIA setup`)
	}
	if (input && input.runPointLimitsAfterTelemetry) {
		await _runPointLimitsSetup(input, libraries, ctx, callback)
	}
	return { done: true }
}

/** Fire-and-forget all telemetry orchestrator runs on the current project. */
const _triggerAllTelemetryOrchestratorRuns = async (input, libraries, ctx, callback) => {
	const { PlatformApi, IafScriptEngine } = libraries
	const proj = await PlatformApi.IafProj.getCurrent(ctx)
	const ids = getActiveTelemetryDatasourceConfig(input).orchestratorIds
	const datasources = await IafScriptEngine.getDatasources({ _namespaces: proj._namespaces }, ctx)
	const userTypeKeys = [
		'syncUserType',
		'firstSyncUserType',
		'scheduledUserType',
		'alertBackfillUserType',
		'alertUserType',
		'spaceComfortBackfillUserType',
		'spaceComfortScheduledUserType',
	]
	const triggered = []
	for (const key of userTypeKeys) {
		const ut = ids[key]
		if (!ut) continue
		const orch = datasources.find((d) => d._userType === ut)
		if (!orch?.id) continue
		_triggerOrchestratorRun(IafScriptEngine, proj, orch.id, ctx, orch._name || ut)
		triggered.push(orch._name || ut)
	}
	if (callback) {
		callback(`Telemetry: triggered ${triggered.length} orchestrator run(s)`)
	}
	return { triggered, count: triggered.length }
}

const _enableGis = async (stepNum, project, scriptTemplates, libraries, callback) => {

	const { IafProj, IafPassSvc, IafDataSource, IafPermission } = libraries.PlatformApi
	const { IafScriptEngine } = libraries

	// create or recrate a secrets encrypted collection to store sensitive data
	let secretsCollection = await IafScriptEngine.createOrRecreateCollection({
			_name: `Secrets Collection`,
			_shortName: "secrets_coll",
			_description: "Named User Collection to store secrets data",
			_namespaces: project._namespaces,
			_userType: "secrets",
			_encryptionEnabled: true
		}
	)

	console.log(`STEP ${stepNum}: Created Secrets Collection`, secretsCollection)
	if (callback) callback(`STEP ${stepNum++}: Created Secrets Collection`)

	// add the Mapbox authorization key script that will be run by the
	// Mapbox authorization instant orchestrator. It will use the encrypted
	// mapbox key stored in the above collection to fetch a temporary
	// mapbox access key for the viewer in the user interface.
	let mapboxTemplateScript = scriptTemplates.find(st => st._name === "mapboxTemplate")

	let newMapboxScript = await IafProj.addScript(project, {
		_name: 'mapbox',
		_shortName: 'mapbox',
		_userType: 'mapbox',
		_version: {
			_userData: mapboxTemplateScript._versions[0]._userData
		}
	})
	console.log(`STEP ${stepNum}: mapbox script`, newMapboxScript)
	if (callback) callback(`STEP ${stepNum++}: Created Mapbox Script`)

	// create the permission profile for the Mapbox authorization instant orchestrator
	// so that it can access the secrets collection
	let permProfileResp = await IafPassSvc.createPermissionProfiles(
		[
			{
				_name: "Secrets orchestrator perms",
				_userType: "secrets_perm",
				_namespaces: [project._namespaces[0]],
				_permissions: [
					{
						_actions: ["READ", "SHARE"],
						_namespace: project._namespaces[0],
						_resourceDesc: {
							_irn: `passportsvc:workspace:${project._id}`,
						},
					},
					{
						_actions: ["READ"],
						_namespace: project._namespaces[0],
						_resourceDesc: {
							_irn: secretsCollection._irn,
						}
					},
					{
						_actions: ["READ"],
						_namespace: project._namespaces[0],
						_resourceDesc: {
							_irn: newMapboxScript._irn,
						}
					}
				]
			}
		]
	)

	let permProfile = permProfileResp._list[0]

	console.log(`STEP ${stepNum}: secrets perm profile`, permProfile)
	if (callback) callback(`STEP ${stepNum++}: Created Secrets Perm Profile`)

	// create the Mapbox authorization instant orchestrator
	// assigning the permission profile from above to it
	const mapboxOrchResp = await IafDataSource.createOrchestrator({
		_name: "Request MapBox Token",
		_description: "Requests a MapBox token for a user",
		_namespaces: project._namespaces,
		_userType: "mapbox_temp_token",
		_schemaversion: "2.0",
		_instant: true,
		_permissionprofileid: permProfile._id,
		_params: {
			tasks: [
				{
					name: "default_script_target",
					_actualparams: {
						userType: "mapbox",
						_scriptName: "fetchMapboxToken"
					},
					_sequenceno: 1,
				}
			]
		}
   })

	console.log(`STEP ${stepNum}: mapbox token orchestrator`, mapboxOrchResp)
	if (callback) callback(`STEP ${stepNum++}: Created Mapbox token orchestrator`)

	return stepNum
}

let scriptModule = {
	async getCurrentMakerVersion() {
		return  { CURRENT_MAKER_VERSION, MIGRATE_PROJECT_VERSIONS }
	},
	// input { projName: <REQUIRED>, projDesc: <OPTIONAL> }
	async createNewQuickModelViewProject(input, libraries, ctx, callback) {

		const { IafProj, IafUserGroup, IafWorkspace, IafDataSource, IafPermission, IafPassSvc, IafSession } = libraries.PlatformApi

		if (input == null || typeof input !== 'object') {
			const msg =
				'createNewQuickModelViewProject requires input: { projName: string, projDesc?: string }. The runner passed null/undefined — use Project Maker in the app, or configure the extension/script task to supply JSON input (projName is required).'
			if (callback) callback(msg)
			throw new Error(msg)
		}

		const {
			projName,	// REQUIRED: name of the new project to create
			projDesc 	// description of the new project to create
		} = input

		if (!projName || !projName.length) {
			throw new Error('New projects require a non-empty projName in input.')
		}

		// Require TELEMETRY_DATASOURCE_PROVIDERS to be configured before creating a new project
		try {
			getActiveTelemetryDatasourceConfig(input || {})
		} catch (e) {
			const msg = 'TELEMETRY_DATASOURCE_PROVIDERS must be configured in ProjectMaker.js (connection, processorScript, orchestratorIds, cmd.query) before a new project can be created.'
			if (callback) callback(`Stopped: ${msg}`)
			return msg
		}

		if (callback) callback(`Beginning creation of project: ${projName}. Detailed results in browser console.`)

		let projectMakerProject = await IafProj.getCurrent()

		// retrieve user config templates from this project (the project maker project)
		let userConfigTemplates = await IafProj.getUserConfigs(projectMakerProject, {_userType: 'quick-temp'})
		let scriptTemplates = await IafProj.getScripts(projectMakerProject, {query: {_userType: 'quick-temp'}})
		console.log('STEP 1: userConfigTemplates', userConfigTemplates)
		console.log('STEP 1: scriptTemplates', scriptTemplates)
		const quickTempNames = (scriptTemplates || []).map(st => st._name)
		console.log('STEP 1: quick-temp script names', quickTempNames)
		if (callback) {
			callback(`STEP 1: Retrieved New Project Templates (${quickTempNames.length} scripts: ${quickTempNames.join(', ') || 'none'})`)
		}

		let aiaSetupModule = null
		let aiaLoadErr = null
		try {
			aiaSetupModule = await _loadAiaSetupModule(libraries, ctx, scriptTemplates)
			if (!aiaSetupModule) {
				throw new Error('aiaSetupTemplate import returned empty module')
			}
		} catch (err) {
			aiaLoadErr = err
			console.warn('aiaSetupTemplate not loaded:', err)
			if (callback) {
				callback(`STEP 1b: Warning — aiaSetupTemplate not loaded (${err && err.message ? err.message : err}); AIA automation will be skipped`)
			}
		}

		// create new project
		let newProject = (await IafProj.createProject({
			_name: projName,
			_description: !!projDesc && projDesc.length ? projDesc : projName,
			_shortName: projName.slice(0,6),
			_userAttributes: {
				nextScriptEngine: true,
				quickModelView: {
					originalVersion: CURRENT_MAKER_VERSION,
					currentVersion: CURRENT_MAKER_VERSION
				}
			}
		}))._list[0]
		console.log('STEP 2: newProject', newProject)
		if (callback) callback(`STEP 2: Created New Project: ${newProject._name} ${newProject._id}`)

		try {
			await IafProj.switchProject(newProject._id)
			newProject = await IafProj.getCurrent()
			const childCtx = _buildProjectCtx(libraries, newProject)
			if (callback) callback(`STEP 3: Now working in ${newProject._name}`)

			// create admin user group
			let adminGroup = (await IafProj.addUserGroups(newProject, [{
				_name: 'Admin',
				_shortName: 'Admin',
				_description: 'Admin user group',
				permissions: {
					accessAll: true
				}
			}]))[0]
			console.log('STEP 4: adminGroup', adminGroup)
			if (callback) callback(`STEP 4: Created Admin User Group ${adminGroup._id}`)

			// create admin user config
			let adminUCTemplate = userConfigTemplates.find(uct => uct._name === 'QuickViewAdminConfigTemplate')
			let adminUserConfig = await IafProj.addUserConfig(newProject, {
				_name: 'QuickViewAdminConfig',
				_shortName: 'QuickViewAdminConfig',
				_userType: 'quick-view',
				_version: {
					_userData: adminUCTemplate._versions[0]._userData
				}
			})
			console.log('STEP 5: adminUserConfig', adminUserConfig)
			if (callback) callback(`STEP 5: Created Admin User Config ${adminUserConfig._id}`)

			// relate admin config to admin user group
			// this cannot be done during user group create
			// must be done as a later edit to the user group
			const adminConfigInfo = { _id: adminUserConfig._id, _name: adminUserConfig._name }
			if (!adminGroup._userAttributes) {
				adminGroup._userAttributes = { userConfigs: [ adminConfigInfo ]}
			} else if (!adminGroup._userAttributes.userConfigs) {
				adminGroup._userAttributes.userConfigs = [ adminConfigInfo ]
			} else {
				adminGroup._userAttributes.userConfigs.push(adminConfigInfo)
			}
			let relateAdminConfigResult = await IafUserGroup.update(adminGroup)
			console.log('STEP 6: relateAdminConfigResult', relateAdminConfigResult)
			if (callback) callback(`STEP 6: Related Admin User Config to Admin User Group`)

			// create import helper script
			let importHelperTemplateScript = scriptTemplates.find(st => st._name === "importHelperTemplate")
			console.log(importHelperTemplateScript)
			let newImportScript = await IafProj.addScript(newProject, {
				_name: '_orch Model Import Scripts',
				_shortName: 'importHelper',
				_userType: 'importHelper',
				_version: {
					_userData: importHelperTemplateScript._versions[0]._userData
				}
			})
			console.log('STEP 7: newImportScript', newImportScript)
			if (callback) callback(`STEP 7: Created bimpk Import Script`)

			let notificationsConfigTemplate = scriptTemplates.find(
				(st) => st._name === 'notificationsConfigTemplate'
			)
			if (notificationsConfigTemplate) {
				let newNotificationsScript = await IafProj.addScript(newProject, {
					_name: 'Notifications Config',
					_shortName: 'notifications_config',
					_userType: 'notifications_config',
					_version: {
						_userData: notificationsConfigTemplate._versions[0]._userData,
					},
				})
				console.log('STEP 7b: newNotificationsScript', newNotificationsScript)
				if (callback) callback('STEP 7b: Created notifications_config script')
			} else if (callback) {
				callback('STEP 7b: Skipped notifications_config (no template on manager project)')
			}

			let metricSetupTemplate = scriptTemplates.find(
				(st) => st._name === 'metricSetupTemplate'
			)
			if (metricSetupTemplate) {
				let newMetricSetupScript = await IafProj.addScript(newProject, {
					_name: 'Metric Setup',
					_shortName: 'metric_setup_scripts',
					_userType: 'metric_setup_scripts',
					_version: {
						_userData: metricSetupTemplate._versions[0]._userData,
					},
				})
				console.log('STEP 7c: newMetricSetupScript', newMetricSetupScript)
				if (callback) callback('STEP 7c: Created metric_setup_scripts')
			} else if (callback) {
				callback('STEP 7c: Skipped metric_setup_scripts (no template on manager project)')
			}

			// create import orchestrator
			let importOrch =  await IafDataSource.createOrchestrator({
				_name: 'Import BIMPK Models',
				_description: 'Orchestrator to import model from BIMPK file',
				_namespaces: newProject._namespaces,
				_userType: 'bimpk_importer', // _userType we will use to find the orchestrator when we want to run it
				_schemaversion: '2.0',
				_params: {
					tasks: [
						{
							// our import helper script that runs importModel from the script
							// uses the parameter passed to it at runtime
							_orchcomp: 'default_script_target',
							_name: 'Import Model from bimpk File',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'importModel'
							},
							_sequenceno: 1
						},
						{
							// our import helper script again, but this time running createModelDataCache
							_orchcomp: 'default_script_target',
							_name: 'Post Process Imported Model',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'createModelDataCache'
							},
							_sequenceno: 2
						},
						{
							// our import helper script again, but this time running migrateFileItemRelations
							_orchcomp: 'default_script_target',
							_name: 'Migrate File Item Relations',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'migrateFileItemRelations'
							},
							_sequenceno: 3
						},
					]
				}
			})
			console.log('STEP 8: importOrch', importOrch)
			if (callback) callback(`STEP 8: Created Import Orchestrator`)

			await _enableGis(9, newProject, scriptTemplates, libraries, callback)

			// Full telemetry setup
			const bmsTemplate = scriptTemplates.find(st => st._name === 'bmsHelperTemplate')

			if (bmsTemplate) {
				const provider = getActiveTelemetryDatasourceConfig(input || {})
				const bmsScriptUserType = provider.processorScript?.userType || 'iaf_bms_helper'
				const adapterUserType =
					provider.processorScript?.adapterScriptUserType || BMS_DATASOURCE_ADAPTER_USER_TYPE
				await _deployBmsProcessorScripts(
					newProject,
					scriptTemplates,
					bmsScriptUserType,
					adapterUserType,
					libraries
				)
				if (callback) callback('STEP 13: Deployed BMS processor scripts (adapter + composed helper)')
				try {
					await runFullTelemetrySetup(input || {}, libraries, childCtx, callback)
					if (callback) callback('STEP 23: Completed full telemetry setup')
				} catch (telemetrySetupErr) {
					const msg =
						telemetrySetupErr && telemetrySetupErr.message
							? telemetrySetupErr.message
							: String(telemetrySetupErr)
					console.error('Telemetry setup failed during project creation:', telemetrySetupErr)
					if (callback) {
						callback(`STEP 23: Telemetry setup failed (${msg}); continuing with AIA setup — retry telemetry from Project Maker later`)
					}
				}
			} else if (callback) {
				callback('STEP 23: Skipped telemetry setup (no bmsHelperTemplate script in project maker)')
			}

			// Upload the chartToolsTemplate script under the runtime _userType
			// `chart_tools_scripts` so the MCP chart-tool registrations (which
			// reference _script: { _userType: 'chart_tools_scripts', _scriptName: ... })
			// can resolve to real top-level functions. Without this script, the
			// 6 MCP tools created in runAiaSetup register fine but fail at
			// invocation with "script not found" — every chart/predictive widget
			// then surfaces the LLM paraphrasing of a script-engine error.
			//
			// Wrapped in its own try/catch so a missing template (e.g. when this
			// Project Maker package was built before chartToolsTemplate was added
			// to scriptInfo.json) never breaks project creation; downstream AIA
			// chart agents will still skip cleanly via the MCP tool error path.
			try {
				const chartToolsTpl = scriptTemplates.find(st => st._name === 'chartToolsTemplate')
				if (chartToolsTpl) {
					await IafProj.addScript(newProject, {
						_name: 'chartToolsScripts',
						_shortName: 'chartToolsScripts',
						_userType: CHART_TOOLS_SCRIPT_USER_TYPE,
						_version: { _userData: chartToolsTpl._versions[0]._userData }
					})
					if (callback) callback(`STEP 24: Added chart tools script (${CHART_TOOLS_SCRIPT_USER_TYPE})`)
				} else if (callback) {
					callback('STEP 24: Skipped chart tools script (no chartToolsTemplate in project maker — rebuild template package)')
				}
			} catch (chartToolsErr) {
				console.error('chartToolsTemplate upload failed:', chartToolsErr)
				if (callback) callback(`STEP 24: Chart tools script upload failed: ${chartToolsErr && chartToolsErr.message ? chartToolsErr.message : chartToolsErr}`)
			}

			// Deploy consolidated AIA setup script (01–04 standalone logic) into the child
			// project so seeds/schemas/KB/MCP/agents can be re-run via ScriptHelper.
			try {
				const aiaTpl = scriptTemplates.find(st => st._name === 'aiaSetupTemplate')
				if (aiaTpl) {
					await IafProj.addScript(newProject, {
						_name: 'AIA Setup Scripts',
						_shortName: 'aiaSetupScripts',
						_userType: AIA_SETUP_SCRIPT_USER_TYPE,
						_version: { _userData: aiaTpl._versions[0]._userData },
					})
					if (callback) callback(`STEP 25: Added AIA setup script (${AIA_SETUP_SCRIPT_USER_TYPE})`)
				} else if (callback) {
					callback('STEP 25: Skipped AIA setup script (no aiaSetupTemplate on manager project)')
				}
			} catch (aiaScriptErr) {
				console.error('aiaSetupTemplate upload failed:', aiaScriptErr)
				if (callback) callback(`STEP 25: AIA setup script upload failed: ${aiaScriptErr && aiaScriptErr.message ? aiaScriptErr.message : aiaScriptErr}`)
			}

			// Upload the OpenAI API key (if the UI provided one) as a Twinit Secret
			// in the new project so the AIA AI agents have credentials available
			// when runAiaSetup runs below. Wrapped in its own try/catch so any
			// secret-service failure cannot break project creation; the AIA step
			// then gracefully skips agent creation and logs a recovery message.
			if (aiaSetupModule) {
				try {
					if (callback) callback('STEP 26: Uploading OpenAI API key (if provided)')
					await aiaSetupModule.uploadOpenAiSecret(input || {}, libraries, childCtx, callback)
				} catch (keyErr) {
					console.error('OpenAI key upload failed:', keyErr)
					if (callback) callback(`STEP 26: OpenAI key upload failed: ${keyErr && keyErr.message ? keyErr.message : keyErr}`)
				}

				// Upload the AIA_CHART_MCP_AUTH header (if the UI provided one) as a
				// Twinit Secret in THIS new project's namespace, like the OpenAI key
				// above. Passport secrets resolve against the current context's
				// namespace; uploading it here makes the self-referential MCP server
				// config able to resolve the Authorization secret at conversation
				// time. Wrapped in its own try/catch so any secret-service failure
				// cannot break project creation.
				try {
					if (callback) callback('STEP 26b: Uploading MCP auth header (if provided)')
					await aiaSetupModule.uploadMcpAuthSecret(input || {}, libraries, childCtx, callback)
				} catch (mcpKeyErr) {
					console.error('MCP auth secret upload failed:', mcpKeyErr)
					if (callback) callback(`STEP 26b: MCP auth secret upload failed: ${mcpKeyErr && mcpKeyErr.message ? mcpKeyErr.message : mcpKeyErr}`)
				}

				// AIA automation (seeds + schemas + KB + MCP Tools v2 + AI teams).
				// Wrapped in its own try/catch so AIA failures never break the
				// existing project-creation pipeline. The pipeline does NOT gate on
				// the AIA_CHART_MCP_AUTH secret: runAiaSetup always creates the MCP
				// config and all 8 agents/teams. If the secret wasn't found in this
				// project's namespace at setup time, runAiaSetup returns a
				// `secretAdvisory` string; we surface it via the callback so the
				// operator can add the secret at the application namespace or per-
				// project (uploadMcpAuthSecret + completeAiSetup) — without
				// re-provisioning agents.
				try {
					if (callback) callback('STEP 27: Running AIA automation (seeds, schemas, KB, MCP tools, AI teams)')
					const aiaResult = await aiaSetupModule.runAiaSetup({ ...(input || {}), deleteExisting: true }, libraries, childCtx, callback)
					console.log('STEP 27: AIA automation result', aiaResult)
					if (callback) {
						callback(`STEP 28: AIA automation complete — ${aiaResult && aiaResult.message ? aiaResult.message : 'done'}`)
						if (aiaResult && aiaResult.secretAdvisory) {
							callback(`STEP 28: NOTE — ${aiaResult.secretAdvisory}`)
						}
					}
				} catch (aiaErr) {
					console.error('AIA automation failed:', aiaErr)
					if (callback) callback(`STEP 27: AIA automation failed (project still created): ${aiaErr && aiaErr.message ? aiaErr.message : aiaErr}`)
				}
			} else if (callback) {
				const hint = aiaLoadErr && aiaLoadErr.message
					? aiaLoadErr.message
					: 'aiaSetupTemplate not loaded at STEP 1 — see browser console'
				callback(`STEP 26–28: Skipped AIA automation (${hint})`)
			}

		} catch (error) {
			await IafProj.switchProject(projectMakerProject._id)	
			console.error('ERROR: New project creation failed!')
			console.error(error)
			if (callback) callback(`ERROR: New project creation failed! Please check browser console more details.`)
			throw(`ERROR: New project creation failed! Please check browser console more details.`)
		}

		await IafProj.switchProject(projectMakerProject._id)		
		return `New project creation complete!`

	},
	// input { project, version }
	async updateQuickModelViewProject(input, libraries, ctx, callback) {

		const { IafProj, IafScripts, IafUserConfig, IafPassSvc, IafPermission, IafDataSource } = libraries.PlatformApi
		const { 	project,	// REQUIRED: the project to migrate
					version 	// REQUIRED: the current version of the project to migrate
		} = input

		if (!project || !version) {
			throw("Project and Version are required!")
		}

		const migrate_2_0_0_to_2_1_0 = async (userConfigTemplates, scriptTemplates) => {

			callback(`Updating project ${project._name}`)
			console.log(`STEP 0: Updating project`, project)
			await IafProj.switchProject(project._id)
			let updateProject = await IafProj.getCurrent()

			let userConfigs = await IafProj.getUserConfigs(updateProject)

			let adminConfig = userConfigs.find(uc => uc._name === 'QuickViewAdminConfig')
			let adminConfigVersion = adminConfig._versions[0]
			let adminTemplate = userConfigTemplates.find(uc => uc._name === 'QuickViewAdminConfigTemplate')._versions[0]
			adminConfigVersion._userData = adminTemplate._userData

			let adminUpdateResult = await IafUserConfig.createVersion(adminConfig._id, adminConfigVersion)
			console.log('STEP 1:', adminConfigVersion, adminUpdateResult)
			callback('STEP 1: Updated Admin User Config')

			let step = await _enableGis(2, updateProject, scriptTemplates, libraries, callback)

			// project updates onyl allowed if _description is present
			if (!updateProject._description) {
				updateProject._description = updateProject._name
			}
			
			if (updateProject._userAttributes?.quickModelView) {
				updateProject._userAttributes.quickModelView.currentVersion = '2.1.0'
			} else if (updateProject._userAttributes?.projectMaker) {
				updateProject._userAttributes.quickModelView = Object.assign({}, updateProject._userAttributes.projectMaker)
				updateProject._userAttributes.quickModelView.currentVersion = '2.1.0'
			}
			let projUpdateResult = await IafProj.update(updateProject)
			console.log(`STEP ${step}:`, updateProject, projUpdateResult)
			callback(`STEP ${step++}: Updated Project Current Version -> 2.1.0`)

		}

		const migrate_2_1_0_to_2_1_1 = async (userConfigTemplates, scriptTemplates) => {

			callback(`Applying 2.1.1 patch to project ${project._name}`)
			console.log(`STEP 0: Updating project`, project)
			await IafProj.switchProject(project._id)
			let updateProject = await IafProj.getCurrent()

			// update import script
			let scripts = await IafProj.getScripts(updateProject)
			let importScript = scripts.find(s => s._userType === 'importHelper')
			let importScriptTemplate = scriptTemplates.find(s => s._name === "importHelperTemplate")
			
			let newVersion = importScript._versions[0]
			newVersion._userData = importScriptTemplate._versions[0]._userData

			let verResult = await IafScripts.createVersion(importScript._id, newVersion)
			console.log('STEP 1:', importScript, importScriptTemplate, verResult)
			callback('STEP 1: Updated bimpk Import Script')

			// update import orchestrator by deleting the exsting one and creating a new one
			let currentImportOrch = (await IafDataSource.getOrchestratorBasedOnUserType('bimpk_importer'))[0]
			if (currentImportOrch) {
				await IafDataSource.deleteOrchestrator(currentImportOrch.id)
			}
			currentImportOrch = (await IafDataSource.getOrchestratorBasedOnUserType('bimpk_importer'))[0]
			if (currentImportOrch) {
				throw('Failed to delete existing Import Orchestrator')
			}

			// recreate import orchestrator with updatd steps
			let importOrch =  await IafDataSource.createOrchestrator({
				_name: 'Import BIMPK Models',
				_description: 'Orchestrator to import model from BIMPK file',
				_namespaces: updateProject._namespaces,
				_userType: 'bimpk_importer', // _userType we will use to find the orchestrator when we want to run it
				_schemaversion: '2.0',
				_params: {
					tasks: [
						{
							// our import helper script that runs importModel from the script
							// uses the parameter passed to it at runtime
							_orchcomp: 'default_script_target',
							_name: 'Import Model from bimpk File',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'importModel'
							},
							_sequenceno: 1
						},
						{
							// our import helper script again, but this time running createModelDataCache
							_orchcomp: 'default_script_target',
							_name: 'Post Process Imported Model',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'createModelDataCache'
							},
							_sequenceno: 2
						},
						{
							// our import helper script again, but this time running migrateFileItemRelations
							_orchcomp: 'default_script_target',
							_name: 'Migrate File Item Relations',
							'_actualparams': {
								'userType': 'importHelper',
								'_scriptName': 'migrateFileItemRelations'
							},
							_sequenceno: 3
						},
					]
				}
			})
			console.log('STEP 2: importOrch', importOrch)
			if (callback) callback(`STEP 2: Recreated Import Orchestrator`)

			// project updates onyl allowed if _description is present
			if (!updateProject._description) {
				updateProject._description = updateProject._name
			}
			
			if (updateProject._userAttributes?.quickModelView) {
				updateProject._userAttributes.quickModelView.currentVersion = '2.1.1'
			}
			let projUpdateResult = await IafProj.update(updateProject)
			console.log(`STEP 3:`, updateProject, projUpdateResult)
			callback(`STEP 3: Updated Project Current Version -> 2.1.0`)

		}

		const migrations = [
			{ from: '2.0.0', to: '2.1.0', migrateFunction: migrate_2_0_0_to_2_1_0 },
			{ from: '2.1.0', to: '2.1.1', migrateFunction: migrate_2_1_0_to_2_1_1 }
		]

		const managerProject = await IafProj.getCurrent()

		let currentVer = version
		let nextMigration = migrations.find(m => m.from === currentVer)

		while (nextMigration) {
			callback(`Beginning ${nextMigration.from} -> ${nextMigration.to} migration`)
			try {
				// retrieve user config templates from this project (the project maker project)
				let userConfigTemplates = await IafProj.getUserConfigs(managerProject, {_userType: 'quick-temp'})
				let scriptTemplates = await IafProj.getScripts(managerProject, {query: {_userType: 'quick-temp'}})
				console.log('userConfigTemplates', userConfigTemplates)
				console.log('scriptTemplates', scriptTemplates)
				if (callback) callback(`Retrieved Project Templates`)

				await nextMigration.migrateFunction(userConfigTemplates, scriptTemplates)
				callback(`Completed ${nextMigration.from} -> ${nextMigration.to} migration`)
				currentVer = nextMigration.to
				nextMigration = migrations.find(m => m.from === currentVer)

			} catch (error) {

				console.error(error)
				callback(`ERROR during ${nextMigration.from} -> ${nextMigration.to} migration; check bowser console for more info!`)
				await IafProj.switchProject(managerProject._id)
				return 'ERROR during migration!'

			}
		}

		await IafProj.switchProject(managerProject._id)
		return 'All migrations complete'
	},

	// Full telemetry setup
	async runFullTelemetrySetup(input, libraries, ctx, callback) {
		return runFullTelemetrySetup(input, libraries, ctx, callback)
	},

	/**
	 * Trigger runs for all telemetry orchestrators on the current project (non-blocking).
	 * Use on existing projects where setup created orchs but never started them.
	 */
	async triggerTelemetryOrchestratorRuns(input, libraries, ctx, callback) {
		return _triggerAllTelemetryOrchestratorRuns(input, libraries, ctx, callback)
	},

	/**
	 * Ensure the `tickets_coll` Named User Collection exists (idempotent).
	 * Use when full telemetry setup did not create it or you need the collection without re-running telemetry.
	 */
	async ensureTicketsCollection(input, libraries, ctx, callback) {
		await _ensureTicketsNamedUserCollection(input, libraries, ctx)
		if (callback) callback('Tickets: ensured tickets_coll Named User Collection')
		return { ok: true, message: 'tickets_coll is present or was created' }
	},

	/**
	 * Ensure the `ticket_records_coll` Named User Collection exists (idempotent).
	 * Use when full telemetry setup did not create it or you need the collection without re-running telemetry.
	 */
	async ensureTicketRecordsCollection(input, libraries, ctx, callback) {
		await _ensureTicketRecordsNamedUserCollection(input, libraries, ctx)
		if (callback) callback('Ticket records: ensured ticket_records_coll Named User Collection')
		return { ok: true, message: 'ticket_records_coll is present or was created' }
	},

	/**
	 * Ensure the `notifications_coll` Named User Collection exists (idempotent).
	 * Use for projects created before notifications_coll was added to setup, or without re-running telemetry.
	 */
	async ensureNotificationsCollection(input, libraries, ctx, callback) {
		await _ensureNotificationsNamedUserCollection(input, libraries, ctx)
		if (callback) callback('Notifications: ensured notifications_coll Named User Collection')
		return { ok: true, message: 'notifications_coll is present or was created' }
	},

	/** 02b step 6 — register point limits orchestrator (bms_point_limits_coll). */
	async enablePointLimitsOrchestrator(input, libraries, ctx, callback) {
		return _enablePointLimitsOrchestrator(input, libraries, ctx, callback)
	},

	/** 02b step 7 — run point limits sync once. */
	async runPointLimitsSync(input, libraries, ctx) {
		return _runPointLimitsSync(input, libraries, ctx)
	},

	/** 02b steps 6 then 7 — same as optional runPointLimitsAfterTelemetry on runFullTelemetrySetup. */
	async runPointLimitsSetup(input, libraries, ctx, callback) {
		return _runPointLimitsSetup(input, libraries, ctx, callback)
	},

	/** Remove telemetry orchestrators + BMS collections (aligned with 02b wipeEverything; includes alerts + point limits orchs). */
	async wipeTelemetrySetup(input, libraries, ctx, callback) {
		return _wipeTelemetrySetup(input, libraries, ctx, callback)
	},

	// ── AIA AUTOMATION EXPORTS ─────────────────────────────────────────────
	// Delegates to aiaSetupTemplate (quick-temp). Called automatically inside
	// createNewQuickModelViewProject for new projects; also exposed here so
	// admins can run them manually against existing projects.
	//
	// runAiaSetup defaults to deleteExisting=false for safety on manual re-runs;
	// pass input.deleteExisting=true to force a clean rebuild of agents/teams.
	//
	// MCP Tools v2: agents reach the 6 custom chart tools via the self-referential
	// ExternalMCPServerConfig (chart_tools_mcp_self). That config references a
	// Passport secret named AIA_CHART_MCP_AUTH whose value is the full
	// `Basic base64(apiKeyId:secretKey)` Authorization header. The secret is
	// uploaded per-project (Project Maker UI -> _uploadMcpAuthSecret) into the
	// new project's namespace; the underlying API key can be scoped to the
	// application namespace so the same `Basic` value is reusable across every
	// project. The pipeline does NOT gate on the secret: runAiaSetup always
	// creates the MCP config and all 8 agents/teams; if the secret wasn't found
	// in the project's namespace at setup time, runAiaSetup returns a
	// secretAdvisory string and we surface it via the callback so the operator
	// can add the secret (app namespace or per-project) without re-provisioning.

	/** Full AIA setup: seeds + schemas + KB + MCP tools + self MCP server + 8 agents/teams. */
	async runAiaSetup(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.runAiaSetup(input, libraries, ctx, callback))
	},

	/**
	 * Re-run the MCP-dependent portion of AIA setup. Registers (or refreshes)
	 * the 6 MCP chart tools, the chart_tools_mcp_self ExternalMCPServerConfig,
	 * and the 8 agents + 8 teams. Skips seed / schema / KB steps (assumed
	 * already done by createNewQuickModelViewProject or runAiaSetup). Pass
	 * input.deleteExisting=true to force a clean rebuild of agents/teams.
	 * Useful after adding the AIA_CHART_MCP_AUTH secret per-project via
	 * uploadMcpAuthSecret (or at the application namespace).
	 */
	async completeAiSetup(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.completeAiSetup(input, libraries, ctx, callback))
	},

	/**
	 * Register the 6 MCP chart tools (user_mcp_tool) against the project's
	 * `chart_tools_scripts` script. Idempotent: existing tools are deleted then
	 * recreated. Use this after editing chartToolsTemplate / 07-chartToolsScripts
	 * to push new schemas without rebuilding agents.
	 */
	async createChartMcpTools(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.createChartMcpTools(input, libraries, ctx, callback))
	},

	/**
	 * Create or refresh the self-referential ExternalMCPServerConfig
	 * (chart_tools_mcp_self) so chart/predictive agents can reach this project's
	 * user_mcp_tool registrations. The Authorization header references the
	 * Passport secret AIA_CHART_MCP_AUTH (uploaded per-project via
	 * uploadMcpAuthSecret, or resolvable via an API key assigned to the
	 * application namespace). Always creates the config; if the secret isn't
	 * found in this project's namespace at setup time, the result includes a
	 * `secretAdvisory` string rather than an error.
	 */
	async createSelfReferentialMcpServer(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.createSelfReferentialMcpServer(input, libraries, ctx, callback))
	},

	/** Seed BMS demo collections (systems, components, spaces, sensor points + readings). */
	async seedBmsData(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.seedBmsData(input, libraries, ctx, callback))
	},

	/** Seed general demo collections (assets, maintenance records + relations). */
	async seedGeneralData(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.seedGeneralData(input, libraries, ctx, callback))
	},

	/** Apply AIA schema definitions and stamp collections with _itemTypes. */
	async applySchemaDefinitions(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.applySchemaDefinitions(input, libraries, ctx, callback))
	},

	/**
	 * Create the Telemetry Reference Guide knowledge base from telemetry-reference-guide.md
	 * if it exists in File Service. Returns kbUserType: null with a status message if the
	 * file is absent (graceful skip — file upload remains manual).
	 */
	async createTelemetryKnowledgeBase(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.createTelemetryKnowledgeBase(input, libraries, ctx, callback))
	},

	/**
	 * Create the 8 AIA agents and 8 teams. Pass input.deleteExisting=true to wipe all
	 * existing user agents/teams first (use this when the project is in a broken state).
	 * Pass input.kbUserType to attach a knowledge base to the Telemetry Assistant agent.
	 *
	 * Requires the chart_tools_mcp_self ExternalMCPServerConfig to already exist —
	 * 6 of the 8 agents reference it via _externalMcpServers and v5.1 aisvc refuses
	 * to create an agent that references a missing config. The config's
	 * Authorization header references the AIA_CHART_MCP_AUTH Passport secret;
	 * agents are created either way (no setup-time gate), and the chart/predictive
	 * widgets only fail at runtime if the secret can't be resolved. Use
	 * completeAiSetup if you need MCP tools + server config + agents in one call,
	 * and uploadMcpAuthSecret to set the secret per-project.
	 */
	async setupAiTeams(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.setupAiTeams(input, libraries, ctx, callback))
	},

	/** Remove AIA seed collections + AIA agents/teams. Telemetry orchestrators are not affected. */
	async wipeAiaSetup(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.wipeAiaSetup(input, libraries, ctx, callback))
	},

	/**
	 * Upload (or rotate) the OPENAI_API_KEY secret in the currently-active project.
	 * Use this against projects created before Project Maker 2.2.1 (or for any
	 * project that was created without a key in the UI) to enable AIA agents/teams,
	 * then call setupAiTeams to create them. Pass input.openAiApiKey with the key value.
	 */
	async uploadOpenAiSecret(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.uploadOpenAiSecret(input, libraries, ctx, callback))
	},

	/**
	 * Upload (or rotate) the AIA_CHART_MCP_AUTH secret in the currently-active
	 * project's namespace. Use this against any project whose chart/predictive
	 * MCP widgets need the auth secret, then call completeAiSetup (or
	 * setupAiTeams) to refresh agents/teams. Pass input.mcpAuthHeader with the
	 * full "Basic <base64(apiKeyId:secretKey)>" header value (optionally
	 * input.mcpAuthSecretName to override the default AIA_CHART_MCP_AUTH).
	 */
	async uploadMcpAuthSecret(input, libraries, ctx, callback) {
		return _withAiaSetupModule(libraries, ctx, null, aia => aia.uploadMcpAuthSecret(input, libraries, ctx, callback))
	},
}

export default scriptModule