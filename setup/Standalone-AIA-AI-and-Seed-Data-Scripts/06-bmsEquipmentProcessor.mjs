const telemetryCollUserType = "iaf_telemetry_timeseries";

const groupBy = (arr, keyFn) => {
	const out = {};
	(arr || []).forEach((el) => {
		const key = keyFn(el);
		if (key == null || key === undefined) return;
		if (!out[key]) out[key] = [];
		out[key].push(el);
	});
	return out;
};

const getCollection = async (IafItemSvc, _userType, ctx, query = {}) => {
	let res = await IafItemSvc.getNamedUserItems({
		query: {_userType, _kind: "collection", ...query}
	}, ctx)

	return res._list
}

const getCurrentReadings = async (input, libraries, ctx, callback) => {

	const { telemetryCollections, minTime, maxTime } = input;

	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi

	const query = {"_tsMetadata.readingKey": { $exists:true }, _ts: { $gt: minTime, $lt: maxTime }};
	const readings = []

	for(let telemetryCollection of telemetryCollections){
		const r = await IafItemSvc.getRelatedReadingItems(telemetryCollection._userItemId, { query }, ctx, { page: {_pageSize: 1000} });
		readings.push(...r._list);
	}

	return readings.map(r => r?._tsMetadata?.readingKey).filter((r, i, s) => r && s.indexOf(r) === i);
}

const handleHistoricalData = (groupedCols, assetsDictionary, groupedReadings, evalData, telemetryItemsDictionary, singleCollectionName, currentReadings) => {

	evalData.rows.forEach(r => {
		const timeStamp = new Date(r.ts.val);
		timeStamp.setSeconds(0, 0);

		for(let [sensorId, cols] of Object.entries(groupedCols)){
			const asset = assetsDictionary[sensorId] || assetsDictionary[`@${sensorId}`];

			if(!asset) continue;

			const assetSourceId = asset.properties.revitGuid.val ? asset.properties.revitGuid.val : asset.properties["Asset Equipment ID"].val;
			const telemetryItemKey = assetSourceId+'_'+asset.properties["Asset Equipment ID"].val;
			const telemetryItem = telemetryItemsDictionary[telemetryItemKey];

			if(!telemetryItem) continue;

			const telemetryCollectionName = singleCollectionName;

			if(!groupedReadings[telemetryCollectionName]) groupedReadings[telemetryCollectionName] = []

			for(let col of cols.filter(c => r[c.name])){
				let rowValue = r[col.name];

				const readingKey = `${+timeStamp}_${col?.meta?.id?.val}`;
				const existingReading = currentReadings.find(r => r === readingKey)

				const isAllowedReadingTypePerSensor = allowedDataTypesPerSensorType[asset.properties.dtType.val].indexOf(col.meta.navName) !== -1;

				if(!existingReading && isAllowedReadingTypePerSensor){

					if(typeof rowValue !== "object" && col.meta.navName !== "count"){
						rowValue = {val: rowValue}
					}
					if(typeof rowValue !== "object" && col.meta.navName === "count"){
						rowValue = {val: rowValue >= 0 ? rowValue : 0, unit: 'people count' }
					}

					groupedReadings[telemetryCollectionName].push({
						_ts: timeStamp.toISOString(),
						_tsMetadata: {
							_telItemId: telemetryItem._id,
							_sourceId: telemetryItem._sourceId,
							type: col.meta.navName,
							pointId: col?.meta?.id?.val,
							readingKey
						},
						...rowValue
					})
				}
			}
		}
	});
}

const handleCurrentData = (groupedCols, assetsDictionary, groupedReadings, telemetryItemsDictionary, singleCollectionName) => {
	const timeStamp = new Date().toISOString();
	console.log('handleCurrentData', Object.keys(assetsDictionary).join(","))

	for(let [sensorId, cols] of Object.entries(groupedCols)){
		const asset = assetsDictionary[sensorId] || assetsDictionary[`@${sensorId}`];

		if(!asset) continue;
		console.log("handleCurrentData, asset found")

		// const assetSourceId = asset.properties.revitGuid.val ? asset.properties.revitGuid.val : asset.properties["Asset Equipment ID"].val;
		const telemetryItemKey = asset.properties["Asset Equipment ID"].val;
		const telemetryItem = telemetryItemsDictionary[telemetryItemKey];

		if(!telemetryItem) continue;
		console.log("handleCurrentData, telemetryItem found")

		const telemetryCollectionName = singleCollectionName;

		if(!groupedReadings[telemetryCollectionName]) groupedReadings[telemetryCollectionName] = []

		for(let col of cols){
			let rowValue = col?.meta?.curVal;

			if(rowValue !== undefined && allowedDataTypesPerSensorType[asset.properties.dtType.val].indexOf(col.meta.navName) !== -1){

				if(typeof rowValue !== "object" && col.meta.navName !== "count"){
					rowValue = {val: rowValue}
				}
				if(typeof rowValue !== "object" && col.meta.navName === "count"){
					rowValue = {val: rowValue >= 0 ? rowValue : 0, unit: 'people count' }
				}

				groupedReadings[telemetryCollectionName].push({
					_ts: timeStamp,
					_tsMetadata: {
						_telItemId: telemetryItem._id,
						_sourceId: telemetryItem._sourceId,
						type: col.meta.navName,
						pointId: col?.meta?.id?.val
					},
					...rowValue
				})
			}
		}
	}
}

const inputSensorData = async (input, libraries, ctx, callback) => {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi

	const { evalData, isCurrentDataSync } = input;

	const groupedReadings = {};
	let assetsDictionary = {};
	const rows = evalData?.rows || [];
	const firstRow = rows[0];

	// Detect BMS equipment grid: rows are equipment, each has nested .points grid (no top-level .ts)
	const isBmsEquipmentGrid = firstRow && firstRow.points && firstRow.points._kind === "grid" && !firstRow.ts;

	let groupedCols;
	if (isBmsEquipmentGrid) {
		// For BMS grid we don't use time-series groupedCols; we'll build readings from nested points below
		groupedCols = {};
	} else {
		// Time-series grid: cols have meta.equipRef / weatherStationRef, rows have ts
		groupedCols = groupBy((evalData.cols || []).slice(1), el => el?.meta?.equipRef?.val || el?.meta?.weatherStationRef?.val);
	}

	// Optional: populate assets from getIoTAssets when available (uncomment and ensure getIoTAssets exists)
	// const sensorIds = Object.keys(groupedCols);
	// const assets = (await getIoTAssets({}, libraries, ctx, callback))._list.filter(a => { ... });
	// if (assets.length) assetsDictionary = assets.map(a => ({ [a.properties["Asset Equipment ID"].val.toLowerCase()]: a })).reduce((c, n) => ({ ...c, ...n }), {});

	// Single telemetry collection for sensor points (no dtType-based multiple collections)
	const allCollections = await getCollection(IafItemSvc, telemetryCollUserType, ctx);
	const telemetryCollection = Array.isArray(allCollections) && allCollections.length > 0 ? allCollections[0] : null;

	if (!telemetryCollection) {
		console.log("inputSensorData: no telemetry collection found; skipping.");
		return { telemetryResults: [] };
	}

	const telemetryCollections = [telemetryCollection];
	const singleCollectionName = telemetryCollection._name;

	const telemetryItems = telemetryCollection
		? (await IafItemSvc.getRelatedItems(telemetryCollection._userItemId, {}, ctx, { page: { _pageSize: 1000 } }))._list
		: [];

	const telemetryCollectionsDictionary = telemetryCollection ? { [telemetryCollection._name]: telemetryCollection } : {};

	// Telemetry items: either existing (from collection) or we create them for BMS (one per sensor point)
	let telemetryItemsDictionary = telemetryItems
		.map(ti => ({ [ti._equipmentId]: ti }))
		.reduce((c, n) => ({ ...c, ...n }), {});

	// BMS equipment grid: create one telemetry item per sensor point, then build readings
	if (isBmsEquipmentGrid && telemetryCollection) {
		// 1) Flatten all points from all equipment rows; use point id as unique key
		const pointsById = new Map();
		for (const equipRow of rows) {
			for (const pt of equipRow.points?.rows || []) {
				const pointId = pt.id?.val ?? pt.id?.dis;
				if (pointId != null && !pointsById.has(pointId)) {
					pointsById.set(pointId, { pt, equipRow });
				}
			}
		}
		const pointList = Array.from(pointsById.entries());

		// 2) Create telemetry items (one per sensor point) if we don't have them yet
		const existingIds = new Set(Object.keys(telemetryItemsDictionary));
		const pointItemsToCreate = pointList
			.filter(([pointId]) => !existingIds.has(pointId))
			.map(([pointId, { pt }]) => ({
				_equipmentId: pointId,
				_sourceId: pointId,
				name: pt.navName ?? pt.id?.dis ?? pointId
			}));

		if (pointItemsToCreate.length > 0) {
			const itemBatchSize = 200;
			for (let i = 0; i < pointItemsToCreate.length; i += itemBatchSize) {
				const batch = pointItemsToCreate.slice(i, i + itemBatchSize);
				await IafItemSvc.createRelatedItemsBulk(telemetryCollection._userItemId, batch, ctx);
			}
			// Re-fetch so we have _id for the new items
			const allItems = (await IafItemSvc.getRelatedItems(telemetryCollection._userItemId, {}, ctx, { page: { _pageSize: 10000 } }))._list;
			telemetryItemsDictionary = allItems
				.map(ti => ({ [ti._equipmentId]: ti }))
				.reduce((c, n) => ({ ...c, ...n }), {});
		}

		// 3) Build readings (one per point, using created/existing telemetry item)
		const now = new Date().toISOString();
		if (!groupedReadings[singleCollectionName]) groupedReadings[singleCollectionName] = [];
		for (const [pointId, { pt }] of pointList) {
			const telemetryItem = telemetryItemsDictionary[pointId];
			if (!telemetryItem) continue;
			const curVal = pt.curVal?.val ?? pt.curVal;
			const navName = pt.navName ?? "value";
			groupedReadings[singleCollectionName].push({
				_ts: now,
				_tsMetadata: {
					_telItemId: telemetryItem._id,
					_sourceId: telemetryItem._sourceId,
					type: navName,
					pointId: pointId
				},
				val: curVal,
				...(typeof pt.curVal === "object" && pt.curVal?.unit != null && { unit: pt.curVal.unit })
			});
		}
	}
	// Time-series path: import eval data via handlers
	else if (!isBmsEquipmentGrid) {

	if(!isCurrentDataSync){
		const queryInterval = 10;
		const endDate = +new Date();
		const startDate = +new Date(endDate - 1000*60*queryInterval);

		evalData.rows = (evalData.rows || []).filter(r => new Date(endDate) > new Date(r?.ts?.val) && new Date(startDate) < new Date(r?.ts?.val));
		const dates = evalData.rows.map(r => +(new Date(r?.ts?.val))).sort((c, n) => c - n);

		if (dates.length > 0) {
			const currentReadings = await getCurrentReadings({ telemetryCollections, minTime: new Date(dates[0] - 1000*60*10), maxTime: new Date(dates[dates.length - 1] + 1000*60*10) }, libraries, ctx, callback);
			handleHistoricalData(groupedCols, assetsDictionary, groupedReadings, evalData, telemetryItemsDictionary, singleCollectionName, currentReadings);
		}
	}
	else {
		handleCurrentData(groupedCols, assetsDictionary, groupedReadings, telemetryItemsDictionary, singleCollectionName);
	}
	} // end time-series path (!isBmsEquipmentGrid)

	const telemetryResults = [];
	const bulkSize = 90;

	for (const [collectionName, readings] of Object.entries(groupedReadings)) {
		const collection = telemetryCollectionsDictionary[collectionName];
		if (!collection || !readings.length) continue;

		console.log(`inputSensorData Submitting readings (${readings.length}) for collection ${collectionName}`);
		const steps = readings.length % bulkSize === 0 ? readings.length / bulkSize : Math.floor(readings.length / bulkSize) + 1;
		const readingChunks = [...Array(steps).keys()].map(i => readings.slice(i * bulkSize, i * bulkSize + bulkSize));
		for (const chunk of readingChunks) {
			const callResult = await IafItemSvc.createRelatedReadingItems(collection._userItemId, chunk, ctx);
			telemetryResults.push(callResult);
		}
	}

	return { telemetryResults, groupedReadings };
}

async function secondStepFirstSyncOrch(params, libraries, ctx){
	const { evalData } = params?.inparams
	const { isCurrentDataSync } = params?.actualParams

	const { telemetryResults } = await inputSensorData({ evalData, isCurrentDataSync }, libraries, ctx);
	const { equipment } = await bmsEquipmentSync({evalData, isCurrentDataSync}, libraries, ctx)

	return { telemetryResults, equipment }
}
async function secondStepScheduledSyncOrch(params, libraries, ctx) { 
	const { evalData} = params?.inparams;
	const {pointValues,isCurrentDataSync} = params?.actualParams;
	
	return await inputSensorData({
	  evalData,
	  pointValues,
	  isCurrentDataSync
	}, libraries, ctx);
}

function flattenBmsEquipPointsGridForLimits(evalData) {
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData;
	const equipRows = grid && Array.isArray(grid.rows) ? grid.rows : [];
	const items = [];
	for (const equipRow of equipRows) {
		const nest = equipRow && equipRow.points;
		if (!nest || nest._kind !== 'grid' || !Array.isArray(nest.rows)) continue;
		const normalizedEquip = normalizeSkysparkRow(equipRow, { skipKeys: ['points'] });
		const equipDis = normalizedEquip.dis ?? normalizedEquip.id?.display ?? '';
		const equipIdVal = normalizedEquip.id?.val ?? normalizedEquip.id?.value ?? '';
		for (const pt of nest.rows) {
			const normalized = normalizeSkysparkRow(pt);
			const idVal = normalized.id?.value ?? normalized.id?.val ?? '';
			const withSourceId = normalized._sourceId != null
				? normalized
				: { ...normalized, _sourceId: idVal };
			items.push({
				...withSourceId,
				_equipDis: equipDis,
				_equipRef: equipIdVal,
				ipa_data: buildSkysparkIpaData(normalized)
			});
		}
	}
	return items;
}

async function secondStepPointLimitsSyncOrch(params, libraries, ctx) {
	const evalData = params?.inparams?.evalData;
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData;
	const rowCount = grid && Array.isArray(grid.rows) ? grid.rows.length : 0;
	if (!rowCount) {
		console.warn('secondStepPointLimitsSyncOrch: no evalData.rows; confirm SkySpark returns equip+points grid');
		return { pointLimitsCount: 0 };
	}
	const items = flattenBmsEquipPointsGridForLimits(evalData);
	if (items.length === 0) {
		console.warn('secondStepPointLimitsSyncOrch: no nested points; use same Axon shape as initial BMS sync (equip with points grid)');
		return { pointLimitsCount: 0 };
	}

	const { PlatformApi } = libraries;
	const { IafItemSvc } = PlatformApi;
	const colls = await getCollection(IafItemSvc, 'bms_point_limits_coll', ctx);
	const coll = colls && colls[0];
	if (!coll || !coll._userItemId) {
		console.warn('secondStepPointLimitsSyncOrch: bms_point_limits_coll not found; run enablePointLimitsOrchestrator first');
		return { error: 'bms_point_limits_coll missing', pointLimitsCount: 0 };
	}

	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {});
	await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx);
	return { pointLimitsCount: items.length };
}

function refDisValSpark(ref) {
	if (ref == null) return { dis: '', val: '' };
	if (typeof ref === 'object') {
		const dis = ref.dis != null ? String(ref.dis) : '';
		const val = ref.val != null ? String(ref.val) : (ref.value != null ? String(ref.value) : '');
		return { dis, val };
	}
	return { dis: '', val: String(ref) };
}

function decodeRuleSparkHisGridToItems(rawEvalData) {
	const grid = rawEvalData && typeof rawEvalData === 'object' ? rawEvalData : {};
	const cols = Array.isArray(grid.cols) ? grid.cols : [];
	const rows = Array.isArray(grid.rows) ? grid.rows : [];
	const items = [];
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue;
		const tsRaw = row.ts;
		const dateTime =
			tsRaw && typeof tsRaw === 'object' && tsRaw.val != null
				? tsRaw.val
				: tsRaw != null
					? String(tsRaw)
					: '';
		const keys = Object.keys(row).filter((k) => k !== 'ts' && /^v\d+$/i.test(k));
		for (const vk of keys) {
			const idx = parseInt(vk.slice(1), 10);
			if (Number.isNaN(idx)) continue;
			const col = cols[idx + 1];
			if (!col) continue;
			const meta = col.meta || {};
			const targetRef = refDisValSpark(meta.targetRef);
			const ruleRef = refDisValSpark(meta.ruleRef);
			const cell = row[vk];
			const duration = cell && typeof cell === 'object' && 'val' in cell ? cell.val : cell;
			const sparkDurationHr = typeof duration === 'number' ? duration : parseFloat(duration);
			if (!Number.isFinite(sparkDurationHr)) continue;
			const sourceId = [ruleRef.val, targetRef.val, String(dateTime), vk].join('|');
			const navName = `${targetRef.dis} — ${ruleRef.dis}`.trim() || sourceId.slice(0, 120);
			items.push({
				_sourceId: sourceId,
				navName,
				spark_dateTime: typeof dateTime === 'string' ? dateTime : String(dateTime),
				spark_duration_hr: sparkDurationHr,
				spark_series_key: vk,
				asset_dis: targetRef.dis,
				asset_ref: targetRef.val,
				rule_dis: ruleRef.dis,
				rule_ref: ruleRef.val,
				ipa_data: {
					properties: {
						spark_dateTime: {
							val: typeof dateTime === 'string' ? dateTime : String(dateTime),
							type: 'text',
							dName: 'Spark time'
						},
						spark_duration_hr: { val: sparkDurationHr, type: 'number', dName: 'Duration (hr)' },
						asset_dis: { val: targetRef.dis, type: 'text', dName: 'Asset' },
						asset_ref: { val: targetRef.val, type: 'text', dName: 'Asset ref' },
						rule_dis: { val: ruleRef.dis, type: 'text', dName: 'Rule' },
						rule_ref: { val: ruleRef.val, type: 'text', dName: 'Rule ref' }
					}
				}
			});
		}
	}
	return items;
}

async function secondStepRuleSparksSyncOrch(params, libraries, ctx) {
	const rawEvalData = params?.inparams?.evalData;
	const items = decodeRuleSparkHisGridToItems(rawEvalData);
	const { PlatformApi } = libraries;
	const { IafItemSvc } = PlatformApi;
	const colls = await getCollection(IafItemSvc, 'bms_rule_sparks_coll', ctx);
	const coll = colls && colls[0];
	if (!coll || !coll._userItemId) {
		console.warn('secondStepRuleSparksSyncOrch: bms_rule_sparks_coll not found; run enableRuleSparksOrchestrator first');
		return { error: 'bms_rule_sparks_coll missing', sparksCount: 0 };
	}
	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {});
	if (items.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx);
	}
	return { sparksCount: items.length };
}

function transformRulesCatalogRow(ruleRow) {
	const normalized = normalizeSkysparkRow(ruleRow);
	const idVal = normalized.id?.value ?? normalized.id?.val ?? '';
	const withSourceId = normalized._sourceId != null ? normalized : { ...normalized, _sourceId: idVal };
	const navName =
		(normalized.dis != null && String(normalized.dis).trim()) ||
		(typeof normalized.id === 'object' && normalized.id?.display) ||
		String(idVal || 'rule');
	return {
		...withSourceId,
		navName,
		ipa_data: buildSkysparkIpaData(normalized)
	};
}

function transformRulesCatalogGrid(rawData) {
	const grid = Array.isArray(rawData) ? { rows: rawData } : rawData;
	const rows = grid && Array.isArray(grid.rows) ? grid.rows : [];
	return rows.map(transformRulesCatalogRow);
}

async function secondStepRulesCatalogSyncOrch(params, libraries, ctx) {
	const evalData = params?.inparams?.evalData;
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData;
	const rowCount = grid && Array.isArray(grid.rows) ? grid.rows.length : 0;
	if (!rowCount) {
		console.warn('secondStepRulesCatalogSyncOrch: no evalData.rows; confirm rules Axon returns a grid');
		return { rulesCatalogCount: 0 };
	}
	const { PlatformApi } = libraries;
	const { IafItemSvc } = PlatformApi;
	const colls = await getCollection(IafItemSvc, 'bms_rules_coll', ctx);
	const coll = colls && colls[0];
	if (!coll || !coll._userItemId) {
		console.warn('secondStepRulesCatalogSyncOrch: bms_rules_coll not found; run enableRulesCatalogOrchestrator first');
		return { error: 'bms_rules_coll missing', rulesCatalogCount: 0 };
	}
	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {});
	const items = transformRulesCatalogGrid(evalData);
	if (items.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx);
	}
	return { rulesCatalogCount: items.length };
}

// I separated these scripts from BMS Helper as they where not being exported correctly.
const AddRelatedItems = async (params, myCol, PlatformApi, ctx) => {
  console.log('AddRelatedItems called...', params)
 for (let item of params.collectionitems) {
   let tags = Object.keys(item).filter(key => item[key] === 'm:')

   item['ipa_data'] = {
     'Haystack Tags': tags,
     properties: {
       'Haystack Tags': {
         val: tags.join(),
         type: 'text',
         dName: 'Haystack Tags'
       },
       'Display Points': {
         val: 'All',
         type: 'text',
         dName: 'Display Points'
       },
       siteRef: {
         val: item?.siteRef?.display ? item.siteRef.display : '',
         type: 'text',
         dName: 'siteRef'
       },
       floorRef: {
         val: item?.floorRef?.display ? item.floorRef.display : '',
         type: 'text',
         dName: 'floorRef'
       },
       id: {
         val: item?.id?.display ? item.id.display : '',
         type: 'text',
         dName: 'id'
       }
     }
   }
 }

 const allExistingItems = await PlatformApi.IafScriptEngine.getItems(
   {
     collectionDesc: {
       _userItemId: myCol._userItemId,
       _namespaces: ctx._namespaces
     },
     query: {},
     options: {
       page: {
         getAllItems: true
       }
     }
   },
   ctx
 )
console.log('AddRelatedItems allExistingItems', allExistingItems)
 let existingIds = allExistingItems.map(i => i.id.value)

 let updateItems = params.collectionitems.filter(item =>
   existingIds.includes(item.id.value)
 )
 for (let item of updateItems) {
   let existingItem = allExistingItems.find(e => e.id.value === item.id.value)
   if (existingItem) {
     item._id = existingItem._id
     item.ipa_data = existingItem.ipa_data
     item.ipa_data.properties['Display Points'] =
       existingItem.ipa_data.properties['Display Points']
   }
 }

 if (updateItems.length > 0) {
   console.log(
     JSON.stringify({ message: `Updating ${updateItems.length} items` })
   )

   await PlatformApi.IafScriptEngine.updateItemsBulk(
     {
       _userItemId: myCol._userItemId,
       _namespaces: ctx._namespaces,
       items: updateItems
     },
     ctx
   )
 } else {
   console.log(JSON.stringify({ message: 'No Items to Update' }))
 }

 let newItems = params.collectionitems.filter(
   item => !existingIds.includes(item.id.value)
 )
 console.log('AddRelatedItems newItems', newItems)
 if (newItems.length > 0) {
   console.log(
     JSON.stringify({ message: `Adding ${newItems.length} new items` })
   )
   await PlatformApi.IafScriptEngine.createItemsBulk(
     {
       _userItemId: myCol._userItemId,
       _namespaces: ctx._namespaces,
       items: newItems
     },
     ctx
   )
 } else {
   console.log(JSON.stringify({ message: 'No Items to Add' }))
 }
 console.log('AddRelatedItems returning - params.collectionitems', params.collectionitems)
 return params.collectionitems
}


async function uploadBMSAssets (params, PlatformApi, ctx) {
 let my_bms_coll = await PlatformApi.IafScriptEngine.getCollection(
   {
     _userType: 'bms_assets',
     _shortName: 'bms_assets',
     _itemClass: 'NamedUserCollection'
   },
   ctx
 )
 let outparams = {
   j2assets: await AddRelatedItems(
     params.inparams,
     my_bms_coll,
     PlatformApi,
     ctx
   )
 }
 return outparams
}

// Removing export default as it was causing a 'unexpected token: error' message during the orchestrator run
// export default uploadBMSAssets

// ----------------------------------------------------------------------------------------------------------
// ------------------------------- Skyspark equipment grid transformer --------------------------------------
const SKYSPARK_RESERVED_KEYS = ['points', 'ipa_data', '_id', '_metadata'];

function normalizeHaystackValue (v) {
 if (v == null) return v;
 if (typeof v === 'object' && v._kind === 'ref') {
   return { display: v.dis ?? '', value: v.val ?? '' };
 }
 if (typeof v === 'object' && v._kind === 'marker') return 'm:';
 if (typeof v === 'object' && v._kind === 'dateTime') return v;
 if (typeof v === 'object' && v._kind === 'number') return v.unit != null ? { ...v } : (v.val ?? v);
 if (typeof v === 'object' && v._kind === 'coord') return v;
 if (typeof v === 'object' && typeof v.val !== 'undefined') return v.val;
 return v;
}

function normalizeSkysparkRow (row, options = {}) {
 const skipKeys = new Set(options.skipKeys || []);
 const out = {};
 for (const [k, v] of Object.entries(row)) {
   if (skipKeys.has(k)) continue;
   out[k] = normalizeHaystackValue(v);
 }
 return out;
}

function buildSkysparkIpaData (normalizedRow) {
 const haystackTags = Object.keys(normalizedRow).filter(
   (key) => normalizedRow[key] === 'm:' && !SKYSPARK_RESERVED_KEYS.includes(key)
 );
 const getDisplay = (key) => {
   const val = normalizedRow[key];
   return val && typeof val === 'object' && 'display' in val ? val.display : (val ?? '');
 };
 return {
   'Haystack Tags': haystackTags,
   properties: {
     'Haystack Tags': { val: haystackTags.join(','), dName: 'Haystack Tags', type: 'text' },
     'Display Points': { val: 'All', dName: 'Display Points', type: 'text' },
     siteRef: { val: getDisplay('siteRef'), dName: 'siteRef', type: 'text' },
     floorRef: { val: getDisplay('floorRef'), dName: 'floorRef', type: 'text' },
     id: { val: getDisplay('id'), dName: 'id', type: 'text' }
   }
 };
}

function transformSkysparkPointsGrid (pointsGrid) {
 if (!pointsGrid || pointsGrid._kind !== 'grid' || !Array.isArray(pointsGrid.rows)) return [];
 return pointsGrid.rows.map((pointRow) => normalizeSkysparkRow(pointRow));
}

function transformSkysparkEquipmentRow (equipRow) {
 const pointsGrid = equipRow.points && equipRow.points._kind === 'grid' ? equipRow.points : null;
 const normalizedEquip = normalizeSkysparkRow(equipRow, { skipKeys: ['points'] });
 const points = transformSkysparkPointsGrid(pointsGrid || {});
 const idVal = normalizedEquip.id?.value ?? normalizedEquip.id?.val;
 const withSourceId = normalizedEquip._sourceId != null
   ? normalizedEquip
   : { ...normalizedEquip, _sourceId: idVal ?? '' };
 return {
   ...withSourceId,
   points,
   ipa_data: buildSkysparkIpaData(normalizedEquip)
 };
}
function transformSkysparkEquipmentGrid (rawData) {
 const grid = Array.isArray(rawData) ? { rows: rawData } : rawData;
 const rows = grid && Array.isArray(grid.rows) ? grid.rows : [];
 const equipment = rows.map(transformSkysparkEquipmentRow);
 return { equipment, ...(grid.meta && { meta: grid.meta }) };
}

// ------------------------------------------------------------------------------------------------

async function bmsEquipmentSync(input, libraries, ctx) {
  const { evalData, isCurrentDataSync } = input;
  const {IafScriptEngine, PlatformApi} = libraries;
  const {IafItemSvc} = PlatformApi;

  const telemetryCollections = await IafItemSvc.getAllNamedUserItems({
    query: {
      _itemClass: "NamedTelemetryCollection"
    }},
    ctx,
    undefined
  );

  const bms_equip_coll = telemetryCollections.find(c => c._userType === 'bms_equip_coll');
//   const bms_points_coll = telemetryCollections.find(c => c._userType === 'bms_points_coll');

  await Promise.all([bms_equip_coll]
      .filter(c => c?._userItemId)
      .map(c => IafItemSvc.deleteRelatedItemsBulk(c._userItemId, { query: {} }, ctx, {}))
  );

  if (!bms_equip_coll) {
    console.warn('secondStepScheduledSyncOrch: bms_equip_coll or bms_points_coll not found; skipping bulk create.');
    return { error: 'no collections found'};
  }

  const { equipment, meta } = transformSkysparkEquipmentGrid(evalData);

  // 1) Equipment only (no nested points) -> bms_equip_coll
  const equipmentItems = equipment.map(({ points, ...equipRest }) => equipRest);
  if (equipmentItems.length > 0) {
    await IafItemSvc.createRelatedItemsBulk(bms_equip_coll._userItemId, equipmentItems, ctx);
  }

  return { 
    equipment
  };

  // Retrieves the latest sensor point data.
  async function sensorPointsSync(params, libraries, ctx) {
    const { evalData } = params?.inparams
    const {IafScriptEngine, PlatformApi} = libraries;
    const {IafItemSvc} = PlatformApi;
  
    const telemetryCollections = await IafItemSvc.getAllNamedUserItems({
      query: {
        _itemClass: "NamedTelemetryCollection"
      }},
      ctx,
      undefined
    );
  
    const bms_points_coll = telemetryCollections.find(c => c._userType === 'bms_points_coll');

    await IafItemSvc.deleteRelatedItemsBulk(bms_points_coll._userItemId, { query: {} }, ctx, {})
  
    if (!bms_points_coll) {
      console.warn('secondStepScheduledSyncOrch: bms_points_coll not found; skipping bulk create.');
      return { error: 'no collections found'};
    }
  
    const { equipment, meta } = transformSkysparkEquipmentGrid(evalData);
  
    // Points only -> bms_points_coll; ensure each point has _sourceId (default to point.id.value)
    const pointItems = equipment.flatMap((equip) => equip.points || []).map((point) => {
      return {
        pointId: point.id?.value,
        time: new Date(),
        currentValue: {
          curVal: point.curVal?.val ?? point.curVal,
          unit: point.curVal?.unit ?? bool
        },
        kind: point.kind,
        _sourceId: point.id?.value,
      };
    });
    if (pointItems.length > 0) {
      await IafItemSvc.createRelatedItemsBulk(bms_points_coll._userItemId, pointItems, ctx);
    }
  
    return {
      pointItems
    }
  }
}

