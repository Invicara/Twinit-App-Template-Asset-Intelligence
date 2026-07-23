/**
 * BMS / telemetry / alerts platform scripts (ingest + orchestrators).
 *
 * **Datasource mapping** lives in `bmsDatasourceAdapterTemplate.mjs`. Project Maker composes that
 * file ahead of this one into the runtime `iaf_bms_helper` script so `transformToStandardEvalData*`
 * entry points are available here without editing this file.
 *
 * To use another datasource, edit **`bmsDatasourceAdapterTemplate.mjs`** only (see
 * `docs/developer guide/implementation/data/bms-and-telemetry-datasource-setup.md`).
 *
 * Sections (top → bottom):
 *   1. Constants + shared Haystack helpers (alert ingest)
 *   2. Standard-shape → platform (expand grid, alert items)
 *   3. Telemetry ingest — helpers + inputSensorData
 *   4. Scheduled alerts — helpers
 *   5. Orchestrator entrypoints (secondStep*, processAlerts)
 *   6. BMS assets — AddRelatedItems, uploadBMSAssets
 *   7. Equipment grid transforms + bmsEquipmentSync
 *
 */

// =============================================================================
// 1. Constants + shared Haystack helpers (used after adapter standard shapes)
// =============================================================================

const telemetryCollUserType = "iaf_telemetry_timeseries";

function coerceHaystackNumberVal(val) {
	if (val == null) return 0
	if (typeof val === 'number' && isFinite(val)) return val
	if (typeof val === 'string') {
		const n = parseFloat(val)
		return isNaN(n) ? 0 : n
	}
	if (typeof val === 'object') {
		if (typeof val.toNumber === 'function') {
			try {
				const tn = val.toNumber()
				return isFinite(tn) ? tn : 0
			} catch (e) {}
		}
		if (val.naN === true) return 0
		if (val.infinite === true) return 0
		if (val._kind === 'number' && val.val != null) {
			return coerceHaystackNumberVal(val.val)
		}
		if (typeof val.valueOf === 'function' && val.valueOf !== Object.prototype.valueOf) {
			const vo = val.valueOf()
			if (typeof vo === 'number' && isFinite(vo)) return vo
		}
		const s = String(val)
		const pn = parseFloat(s)
		if (!isNaN(pn) && s.trim() !== '' && s !== '[object Object]') return pn
	}
	const num = Number(val)
	return isFinite(num) ? num : 0
}

/**
 * Normalize a rule-spark history cell (duration) to Haystack number form (dur.val is always a JS number).
 * @param {unknown} dur
 * @returns {object}
 */
function normalizeRuleSparkDurationCell(dur) {
	if (dur && typeof dur === 'object' && dur._kind === 'number') {
		return {
			val: coerceHaystackNumberVal(dur.val).toFixed(2),
			unit: dur.unit != null ? dur.unit : 'h',
			_kind: 'number'
		}
	}
	if (typeof dur === 'number') {
		return { val: coerceHaystackNumberVal(dur).toFixed(2), unit: 'h', _kind: 'number' }
	}
	return dur
}

function getFirstSparkFromSparks(sparks) {
	if (sparks == null) return null
	if (Array.isArray(sparks)) return sparks.length ? sparks[0] : null
	if (typeof sparks === 'object') {
		const keys = Object.keys(sparks).sort()
		return keys.length ? sparks[keys[0]] : null
	}
	return null
}

/** Haystack date tag or ISO string → YYYY-MM-DD */
function haystackDateToKey(d) {
	if (d == null) return null
	if (typeof d === 'string') return d.slice(0, 10)
	if (typeof d === 'object' && d.val != null) return String(d.val).slice(0, 10)
	return null
}

/** Haystack dateTime row field → YYYY-MM-DD */
function tsToDateKey(ts) {
	if (!ts || typeof ts !== 'object') return null
	const v = ts.val
	if (v == null) return null
	return String(v).slice(0, 10)
}

function ruleTargetKey(ruleRef, targetRef) {
	const r = ruleRef && typeof ruleRef === 'object' ? ruleRef.val : ''
	const t = targetRef && typeof targetRef === 'object' ? targetRef.val : ''
	return `${r}|${t}`
}

// =============================================================================
// 2. Standard-shape → platform (expand grid, alert items)
// =============================================================================

function friendlyEquipValueToHaystack(v) {
	if (v == null) return v
	if (typeof v !== 'object') return v
	if (Array.isArray(v)) return v.map(friendlyEquipValueToHaystack)
	const keys = Object.keys(v)
	if (v._kind === 'grid' && v.note != null) {
		return { _kind: 'grid', rows: [] }
	}
	if (keys.length === 2 && 'id' in v && 'name' in v && typeof v.id === 'string') {
		return { _kind: 'ref', val: v.id, dis: v.name }
	}
	if ('value' in v && typeof v.value === 'number' && 'unit' in v) {
		return { _kind: 'number', val: v.value, unit: v.unit }
	}
	if ('val' in v && typeof v.val === 'string') {
		const o = { _kind: 'dateTime', val: v.val }
		if (v.tz != null) o.tz = v.tz
		return o
	}
	const o = {}
	for (const [k, val] of Object.entries(v)) {
		o[k] = friendlyEquipValueToHaystack(val)
	}
	return o
}

function friendlyRecordWithMarkersToHaystack(rest, haystackMarkers) {
	const out = {}
	for (const [k, v] of Object.entries(rest)) {
		if (k === 'haystackMarkers') continue
		out[k] = friendlyEquipValueToHaystack(v)
	}
	if (Array.isArray(haystackMarkers)) {
		for (let i = 0; i < haystackMarkers.length; i++) {
			const mk = haystackMarkers[i]
			if (mk) out[mk] = { _kind: 'marker' }
		}
	}
	return out
}

function friendlyPointRowToHaystack(pt) {
	if (!pt || typeof pt !== 'object') return {}
	const markers = pt.haystackMarkers
	const { haystackMarkers: _hm, ...rest } = pt
	return friendlyRecordWithMarkersToHaystack(rest, markers)
}

/**
 * Bridges `bms_equipment_points` (from `transformToStandardEvalDataForEquip`) to a Haystack eval grid
 * for `inputSensorData` / `bmsEquipmentSync`. Not part of the standard eval object itself.
 */
function expandBmsEquipmentPointsToHaystackGrid(std) {
	const equipList = std && Array.isArray(std.equipment) ? std.equipment : []
	const outRows = equipList.map((feq) => {
		const pointRows = Array.isArray(feq.points) ? feq.points.map(friendlyPointRowToHaystack) : []
		const { points: __, haystackMarkers, ...feqRest } = feq
		const equipHaystack = friendlyRecordWithMarkersToHaystack(feqRest, haystackMarkers)
		equipHaystack.points = {
			_kind: 'grid',
			meta: { ver: '3.0' },
			rows: pointRows,
		}
		return equipHaystack
	})
	return {
		_kind: 'grid',
		...(std && std.meta ? { meta: std.meta } : {}),
		rows: outRows,
	}
}

/** Index explain rows by rule+target+date (plain objects for Rhino). */
function buildExplainIndexes(explainGrid) {
	const byRuleTargetDate = {}
	const byRuleTarget = {}
	if (!explainGrid || typeof explainGrid !== 'object') {
		return { byRuleTargetDate, byRuleTarget }
	}
	const rows = Array.isArray(explainGrid.rows) ? explainGrid.rows : []
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		const spark = row.spark
		if (!spark || typeof spark !== 'object') continue
		const rr = spark.ruleRef
		const tr = spark.targetRef
		const rt = ruleTargetKey(rr, tr)
		const dk = haystackDateToKey(spark.date)
		const entry = {
			help: typeof row.help === 'string' ? row.help : row.help ?? null,
			tuning: row.tuning && typeof row.tuning === 'object' ? { ...row.tuning } : {},
			sparkDetail: spark,
			points: Array.isArray(row.points) ? row.points : []
		}
		if (rt && dk) {
			byRuleTargetDate[`${rt}|${dk}`] = entry
		}
		if (rt && !Object.prototype.hasOwnProperty.call(byRuleTarget, rt)) {
			byRuleTarget[rt] = entry
		}
	}
	return { byRuleTargetDate, byRuleTarget }
}

function attachExplainExtras(meta, ts, indexes) {
	const rr = meta && meta.ruleRef
	const tr = meta && meta.targetRef
	const rt = ruleTargetKey(rr, tr)
	if (!rt) return null
	const dateKey = tsToDateKey(ts)
	const direct = dateKey ? indexes.byRuleTargetDate[`${rt}|${dateKey}`] : null
	const hit = direct || (indexes.byRuleTarget[rt] ?? null)
	return hit
}

function pointsIdentityKey(points) {
	if (!Array.isArray(points) || points.length === 0) return ''
	return points
		.map(function (p) {
			return p && p.val != null ? String(p.val) : ''
		})
		.sort()
		.join('|')
}

function explainRowIdentityKey(row) {
	const spark = row && row.spark
	if (!spark || typeof spark !== 'object') return null
	const rt = ruleTargetKey(spark.ruleRef, spark.targetRef)
	const pk = pointsIdentityKey(row.points)
	return rt + '|' + pk
}

function parseSparkDurHours(spark) {
	const d = spark && spark.dur
	if (typeof d === 'number') return d
	if (!d || typeof d !== 'object') return NaN
	if (d._kind === 'number' && d.val != null) return coerceHaystackNumberVal(d.val)
	return NaN
}

function addCalendarDays(dateStr, days) {
	const parts = dateStr.split('-').map(Number)
	const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
	dt.setUTCDate(dt.getUTCDate() + days)
	return dt.toISOString().slice(0, 10)
}

function isNextCalendarDay(prevDateStr, nextDateStr) {
	if (!prevDateStr || !nextDateStr) return false
	return addCalendarDays(prevDateStr, 1) === nextDateStr
}

/**
 * Merge ruleSparkExplain rows: same rule+target+points, dur 24h, consecutive calendar dates → one alert, multiple sparks.
 * Non-24h → separate alert. Date gaps → separate alerts. name = periods|firstDate (periods encodes rule instance; his-grid column names like v4 are not on explain rows).
 */
function mergeRuleSparkExplainRows(explainRows, options) {
	const includeFullExplainRow = options && options.includeFullExplainRow === true
	const rows = Array.isArray(explainRows)
		? explainRows.filter(function (r) {
				return r && r.spark && typeof r.spark === 'object'
		  })
		: []

	const byKey = {}
	for (let r = 0; r < rows.length; r++) {
		const row = rows[r]
		const k = explainRowIdentityKey(row)
		if (!k) continue
		if (!byKey[k]) byKey[k] = []
		byKey[k].push(row)
	}

	const out = []
	const keys = Object.keys(byKey)
	for (let g = 0; g < keys.length; g++) {
		const group = byKey[keys[g]]
		group.sort(function (a, b) {
			const da = haystackDateToKey(a.spark.date) || ''
			const db = haystackDateToKey(b.spark.date) || ''
			return da.localeCompare(db)
		})

		let i = 0
		while (i < group.length) {
			const row0 = group[i]
			const spark0 = row0.spark
			const dateKey0 = haystackDateToKey(spark0.date)
			const durH = parseSparkDurHours(spark0)
			if (!dateKey0 || isNaN(durH)) {
				i++
				continue
			}

			if (Math.abs(durH - 24) > 1e-6) {
				out.push(buildMergedExplainAlertItem([row0], { includeFullExplainRow: includeFullExplainRow }))
				i++
				continue
			}

			const run = [row0]
			let j = i + 1
			while (j < group.length) {
				const next = group[j]
				const ns = next.spark
				const nextDate = haystackDateToKey(ns.date)
				const nextDur = parseSparkDurHours(ns)
				const lastDate = haystackDateToKey(run[run.length - 1].spark.date)
				if (Math.abs(nextDur - 24) > 1e-6) break
				if (!nextDate || !isNextCalendarDay(lastDate, nextDate)) break
				run.push(next)
				j++
			}
			out.push(buildMergedExplainAlertItem(run, { includeFullExplainRow: includeFullExplainRow }))
			i = j
		}
	}
	return out
}

function buildMergedExplainAlertItem(rows, opts) {
	const includeFullExplainRow = opts && opts.includeFullExplainRow === true
	const first = rows[0]
	const spark = first.spark
	const firstDateKey = haystackDateToKey(spark.date) || ''
	const violationId =
		spark.periods != null && String(spark.periods).length > 0 ? String(spark.periods) : 'spark'
	const name = violationId + '|' + firstDateKey

	const sparks = {}
	let totalDurationHours = 0
	for (let ri = 0; ri < rows.length; ri++) {
		const r = rows[ri]
		const s = r.spark
		const dk = haystackDateToKey(s.date) || '_'
		const d = normalizeRuleSparkDurationCell(s.dur)
		const tz = typeof s.tz === 'string' ? s.tz : 'UTC'
		sparks[dk] = {
			dur: d,
			ts: {
				_kind: 'dateTime',
				val: dk !== '_' ? dk + 'T12:00:00' : '',
				tz: tz,
			},
		}
		const v = d && typeof d === 'object' && d.val != null ? coerceHaystackNumberVal(d.val) : 0
		if (!isNaN(v)) totalDurationHours += v
	}

	const meta = {
		targetRef: spark.targetRef,
		ruleRef: spark.ruleRef,
		spark: { _kind: 'marker' },
		dis:
			spark.targetRef && spark.ruleRef
				? String(spark.targetRef.dis || '') + ' • ' + String(spark.ruleRef.dis || '')
				: undefined,
	}

	const item = {
		name: name,
		meta: meta,
		sparks: sparks,
		help: typeof first.help === 'string' ? first.help : first.help ?? null,
		tuning: first.tuning && typeof first.tuning === 'object' ? Object.assign({}, first.tuning) : {},
		points: Array.isArray(first.points) ? first.points : [],
		periods: spark.periods,
		ruleSparkTz: spark.tz,
		sparkDate: firstDateKey,
		totalDurationHours: totalDurationHours,
		acknowledged: {
			read: false,
			readAt: null,
			readBy: null,
		},
	}

	if (includeFullExplainRow) {
		item.explainSource = { rows: rows.slice() }
	}

	return item
}

function friendlyExplainToHaystackExplainRow(erow) {
	if (!erow || typeof erow !== 'object') return null
	return {
		help: erow.help,
		tuning: erow.tuning && typeof erow.tuning === 'object' ? erow.tuning : {},
		points: (Array.isArray(erow.points) ? erow.points : []).map((p) =>
			p && p.id != null
				? { _kind: 'ref', val: p.id, dis: p.name != null ? String(p.name) : '' }
				: p
		),
		spark: {
			targetRef: {
				_kind: 'ref',
				val: erow.targetId,
				dis: erow.targetName != null ? String(erow.targetName) : '',
			},
			ruleRef: {
				_kind: 'ref',
				val: erow.ruleId,
				dis: erow.ruleName != null ? String(erow.ruleName) : '',
			},
			date: { _kind: 'date', val: erow.date },
			dur:
				erow.durationHours != null && Number.isFinite(erow.durationHours)
					? { _kind: 'number', val: erow.durationHours, unit: 'h' }
					: { _kind: 'number', val: 0, unit: 'h' },
			tz: typeof erow.timezone === 'string' ? erow.timezone : 'UTC',
			periods: erow.periods,
			spark: { _kind: 'marker' },
		},
	}
}

function transformStandardHistoryToFlatAlerts(history) {
	const alerts = []
	const list = Array.isArray(history) ? history : []
	for (let i = 0; i < list.length; i++) {
		const h = list[i]
		if (!h || typeof h !== 'object' || h.ts == null) continue
		const durSrc = h.duration && typeof h.duration === 'object' ? h.duration : { value: 0, unit: 'h' }
		const ts = { _kind: 'dateTime', val: h.ts, tz: h.tz != null ? String(h.tz) : 'UTC' }
		const dur = normalizeRuleSparkDurationCell({
			_kind: 'number',
			val: durSrc.value,
			unit: durSrc.unit != null ? durSrc.unit : 'h',
		})
		const meta = {
			ruleRef: {
				_kind: 'ref',
				val: h.ruleId,
				dis: h.ruleName != null ? String(h.ruleName) : '',
			},
			targetRef: {
				_kind: 'ref',
				val: h.targetId,
				dis: h.targetName != null ? String(h.targetName) : '',
			},
			spark: { _kind: 'marker' },
			dis: String(h.targetName || '') + ' • ' + String(h.ruleName || ''),
		}
		const tsVal = h.ts && typeof h.ts === 'string' ? h.ts : ''
		let durVal = dur && typeof dur === 'object' && dur.val != null ? dur.val : ''
		if (typeof durVal === 'object') durVal = ''
		const name = `std|${tsVal}|${durVal}`
		const sparkKey = tsToDateKey(ts) || '0'
		const sparkObj = {}
		sparkObj[sparkKey] = { ts, dur }
		alerts.push({
			name,
			meta,
			sparkDetail: { ts, dur },
			sparks: sparkObj,
		})
	}
	return alerts
}

function attachAckAndExplainToAlertItems(base, indexes, includeFullExplainRow) {
	return base.map((item) => {
		const firstSp = getFirstSparkFromSparks(item.sparks)
		const ts = firstSp && firstSp.ts ? firstSp.ts : null
		const hit = attachExplainExtras(item.meta, ts, indexes)
		const out = { ...item }
		out.acknowledged = {
			read: false,
			readAt: null,
			readBy: null,
		}
		if (hit) {
			out.help = hit.help
			out.tuning = hit.tuning
			out.points = hit.points
			if (hit.sparkDetail) {
				out.periods = hit.sparkDetail.periods
				out.ruleSparkTz = hit.sparkDetail.tz
				if (hit.sparkDetail.date) {
					out.sparkDate = haystackDateToKey(hit.sparkDetail.date)
				}
			}
			if (includeFullExplainRow) {
				out.explainSource = {
					help: hit.help,
					tuning: hit.tuning,
					points: hit.points,
					sparkDetail: hit.sparkDetail,
				}
			}
		}
		return out
	})
}

/**
 * `bms_alert_backfill` → flat alert items for storage.
 */
function transformStandardBmsAlertBackfillToAlertItems(std, options) {
	const includeFullExplainRow = options && options.includeFullExplainRow === true
	const explainHaystackRows = (std.explain || [])
		.map(friendlyExplainToHaystackExplainRow)
		.filter((r) => r && r.spark)

	if (explainHaystackRows.length > 0) {
		return mergeRuleSparkExplainRows(explainHaystackRows, { includeFullExplainRow })
	}

	const explainGridForIndex = { rows: explainHaystackRows }
	const indexes = buildExplainIndexes(explainGridForIndex)
	const base = transformStandardHistoryToFlatAlerts(std.history || [])
	return attachAckAndExplainToAlertItems(base, indexes, includeFullExplainRow)
}

/**
 * Map `ruleId|targetId|YYYY-MM-DD` → latest `{ ts, tz? }` from his-grid **history** (friendly shape).
 * Explain-merge alerts use date-only sparks; this backs real instants onto `sparks[date].ts`.
 */
function buildHistoryTsLookupByRuleTargetDate(history) {
	const lookup = Object.create(null)
	const list = Array.isArray(history) ? history : []
	for (let i = 0; i < list.length; i++) {
		const h = list[i]
		if (!h || h.ts == null) continue
		const ruleId = h.ruleId != null ? String(h.ruleId) : ''
		const targetId = h.targetId != null ? String(h.targetId) : ''
		const tsStr = String(h.ts)
		if (ruleId.length === 0 || targetId.length === 0 || tsStr.length < 10) continue
		const tMs = new Date(tsStr).getTime()
		if (Number.isNaN(tMs)) continue
		const dateKey = tsStr.slice(0, 10)
		const k = ruleId + '|' + targetId + '|' + dateKey
		const prev = lookup[k]
		if (!prev || new Date(String(prev.ts)).getTime() <= tMs) {
			lookup[k] = {
				ts: tsStr,
				...(h.tz != null ? { tz: String(h.tz) } : {}),
			}
		}
	}
	return lookup
}

/**
 * Override synthetic explain-path spark times (`…T12:00:00`) with his-grid timestamps where keys align.
 */
function enrichAlertSparksTsFromHistory(alerts, history) {
	const list = Array.isArray(alerts) ? alerts : []
	if (list.length === 0) return list
	const lookup = buildHistoryTsLookupByRuleTargetDate(history)
	if (Object.keys(lookup).length === 0) return list

	return list.map(function (alert) {
		if (!alert || typeof alert !== 'object' || alert.sparks == null) return alert
		const m = alert.meta
		const rr = m && m.ruleRef
		const tr = m && m.targetRef
		const ruleId = rr && rr.val != null ? String(rr.val) : ''
		const targetId = tr && tr.val != null ? String(tr.val) : ''
		if (!ruleId || !targetId) return alert

		const sparks = alert.sparks
		if (typeof sparks !== 'object' || Array.isArray(sparks)) return alert

		const nextSparks = { ...sparks }
		let changed = false
		const dateKeys = Object.keys(nextSparks)
		for (let di = 0; di < dateKeys.length; di++) {
			const dk = dateKeys[di]
			if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) continue
			const hit = lookup[ruleId + '|' + targetId + '|' + dk]
			if (!hit || hit.ts == null) continue
			const entry = nextSparks[dk]
			if (!entry || typeof entry !== 'object') continue
			const prevTz = entry.ts && entry.ts.tz != null ? String(entry.ts.tz) : undefined
			nextSparks[dk] = Object.assign({}, entry, {
				ts: {
					_kind: 'dateTime',
					val: String(hit.ts),
					tz: hit.tz != null ? String(hit.tz) : prevTz || 'UTC',
				},
			})
			changed = true
		}

		if (!changed) return alert
		const out = Object.assign({}, alert, { sparks: nextSparks })
		if (out.sparkDetail && out.sparkDetail.ts) {
			const sorted = dateKeys.filter(function (k) {
				return /^\d{4}-\d{2}-\d{2}$/.test(k)
			})
			sorted.sort()
			const fk = sorted[0]
			if (fk && nextSparks[fk] && nextSparks[fk].ts) {
				out.sparkDetail = Object.assign({}, out.sparkDetail, { ts: nextSparks[fk].ts })
			}
		}
		return out
	})
}

/**
 * `bms_alert_backfill` from transformToStandardEvalDataForAlerts → flat alert items.
 *
 * @param {unknown} alertBackfillStandard
 * @param {{ includeFullExplainRow?: boolean }} [options]
 */
function transformCombinedRuleSparkToAlertItems(alertBackfillStandard, options) {
	const alerts = transformStandardBmsAlertBackfillToAlertItems(alertBackfillStandard, options)
	const history =
		alertBackfillStandard && typeof alertBackfillStandard === 'object'
			? alertBackfillStandard.history
			: undefined
	return enrichAlertSparksTsFromHistory(alerts, history)
}

// =============================================================================
// 3. Telemetry ingest — helpers + inputSensorData
// =============================================================================
/** Set to false to silence `console.log` for SkySpark explain fields in secondStepRuleSparksSyncOrch. */
const DEBUG_LOG_RULE_SPARKS_EXPLAIN = true

const groupBy = (arr, keyFn) => {
	const out = {}
	(arr || []).forEach((el) => {
		const key = keyFn(el)
		if (key == null || key === undefined) return
		if (!out[key]) out[key] = []
		out[key].push(el)
	})
	return out
}

const getCollection = async (IafItemSvc, _userType, ctx, query = {}) => {
	const res = await IafItemSvc.getNamedUserItems({
		query: {_userType, _kind: "collection", ...query}
	}, ctx)

	return res._list
}

const getCurrentReadings = async (input, libraries, ctx, callback) => {

	const { telemetryCollections, minTime, maxTime } = input

	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi

	const query = {"_tsMetadata.readingKey": { $exists: true }, _ts: { $gt: minTime, $lt: maxTime }}
	const readings = []

	for(let telemetryCollection of telemetryCollections){
		const r = await IafItemSvc.getRelatedReadingItems(telemetryCollection._userItemId, { query }, ctx, { page: {_pageSize: 1000} })
		readings.push(...r._list)
	}

	return readings.map(r => r?._tsMetadata?.readingKey).filter((r, i, s) => r && s.indexOf(r) === i)
}

const handleHistoricalData = (groupedCols, assetsDictionary, groupedReadings, evalData, telemetryItemsDictionary, singleCollectionName, currentReadings) => {

	evalData.rows.forEach(r => {
		const timeStamp = new Date(r.ts.val)
		timeStamp.setSeconds(0, 0)

		for(let [sensorId, cols] of Object.entries(groupedCols)){
			const asset = assetsDictionary[sensorId] || assetsDictionary[`@${sensorId}`]

			if(!asset) continue

			const assetSourceId = asset.properties.revitGuid.val ? asset.properties.revitGuid.val : asset.properties["Asset Equipment ID"].val
			const telemetryItemKey = assetSourceId+'_'+asset.properties["Asset Equipment ID"].val
			const telemetryItem = telemetryItemsDictionary[telemetryItemKey]

			if(!telemetryItem) continue

			const telemetryCollectionName = singleCollectionName

			if(!groupedReadings[telemetryCollectionName]) groupedReadings[telemetryCollectionName] = []

			for(let col of cols.filter(c => r[c.name])){
				let rowValue = r[col.name]

				const readingKey = `${+timeStamp}_${col?.meta?.id?.val}`
				const existingReading = currentReadings.find(r => r === readingKey)

				const isAllowedReadingTypePerSensor = allowedDataTypesPerSensorType[asset.properties.dtType.val].indexOf(col.meta.navName) !== -1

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
	})
}

const handleCurrentData = (groupedCols, assetsDictionary, groupedReadings, telemetryItemsDictionary, singleCollectionName) => {
	const timeStamp = new Date().toISOString()

	for(let [sensorId, cols] of Object.entries(groupedCols)) {
		const asset = assetsDictionary[sensorId] || assetsDictionary[`@${sensorId}`]

		if(!asset) continue

		const telemetryItemKey = asset.properties["Asset Equipment ID"].val
		const telemetryItem = telemetryItemsDictionary[telemetryItemKey]

		if(!telemetryItem) continue

		const telemetryCollectionName = singleCollectionName

		if(!groupedReadings[telemetryCollectionName]) groupedReadings[telemetryCollectionName] = []

		for(let col of cols){
			let rowValue = col?.meta?.curVal

			if(rowValue !== undefined && allowedDataTypesPerSensorType[asset.properties.dtType.val].indexOf(col.meta.navName) !== -1) {

				if(typeof rowValue !== "object" && col.meta.navName !== "count") {
					rowValue = {val: rowValue}
				}
				if(typeof rowValue !== "object" && col.meta.navName === "count") {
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

	const { evalData, isCurrentDataSync } = input

	const groupedReadings = {}
	let assetsDictionary = {}
	const rows = evalData?.rows || []
	const firstRow = rows[0]

	// Detect BMS equipment grid: rows are equipment, each has nested .points grid (no top-level .ts)
	const isBmsEquipmentGrid = firstRow && firstRow.points && firstRow.points._kind === "grid" && !firstRow.ts

	let groupedCols
	if (isBmsEquipmentGrid) {
		// For BMS grid we don't use time-series groupedCols; we'll build readings from nested points below
		groupedCols = {}
	} else {
		// Time-series grid: cols have meta.equipRef / weatherStationRef, rows have ts
		groupedCols = groupBy((evalData.cols || []).slice(1), el => el?.meta?.equipRef?.val || el?.meta?.weatherStationRef?.val)
	}

	// Optional: populate assets from getIoTAssets when available (uncomment and ensure getIoTAssets exists)
	// const sensorIds = Object.keys(groupedCols);
	// const assets = (await getIoTAssets({}, libraries, ctx, callback))._list.filter(a => { ... });
	// if (assets.length) assetsDictionary = assets.map(a => ({ [a.properties["Asset Equipment ID"].val.toLowerCase()]: a })).reduce((c, n) => ({ ...c, ...n }), {});

	// Single telemetry collection for sensor points (no dtType-based multiple collections)
	const allCollections = await getCollection(IafItemSvc, telemetryCollUserType, ctx)
	const telemetryCollection = Array.isArray(allCollections) && allCollections.length > 0 ? allCollections[0] : null

	if (!telemetryCollection) {
		return { telemetryResults: [] }
	}

	const telemetryCollections = [telemetryCollection]
	const singleCollectionName = telemetryCollection._name

	const telemetryItems = telemetryCollection
		? (await IafItemSvc.getRelatedItems(telemetryCollection._userItemId, {}, ctx, { page: { _pageSize: 1000 } }))._list
		: []

	const telemetryCollectionsDictionary = telemetryCollection ? { [telemetryCollection._name]: telemetryCollection } : {}

	// Telemetry items: either existing (from collection) or we create them for BMS (one per sensor point)
	let telemetryItemsDictionary = telemetryItems
		.map(ti => ({ [ti._equipmentId]: ti }))
		.reduce((c, n) => ({ ...c, ...n }), {})

	// BMS equipment grid: create one telemetry item per sensor point, then build readings
	if (isBmsEquipmentGrid && telemetryCollection) {
		/**
		 * Haystack parent equipment ref (equip row id). Same value on every point item under that asset
		 * (like pt.equipRef); use _equipmentId for the unique point ref and name for display.
		 */
		const getEquipRefIdFromRow = (equipRow) => {
			const id = equipRow?.id
			if (id == null) return ''
			if (typeof id === 'string') return id
			return id.value ?? id.val ?? id.dis ?? ''
		}
		/** Haystack ref → canonical id string (raw eval, normalized {value,display}, or string). */
		const getHaystackRefString = (ref) => {
			if (ref == null) return ''
			if (typeof ref === 'string') return ref
			return ref.val ?? ref.value ?? ref.dis ?? ''
		}
		/** Point row id: try id, meta.id (nested grids often mirror time-series meta), then fallbacks. */
		const getPointRefIdFromRow = (pt) => {
			if (!pt) return ''
			for (const ref of [pt.id, pt.meta?.id]) {
				const s = getHaystackRefString(ref)
				if (s) return s
			}
			return ''
		}
		const compositePointKey = (equipRow, pt, equipIdx, ptIdx) => {
			const e = getEquipRefIdFromRow(equipRow)
			const nav = pt?.navName ?? pt?.meta?.navName ?? ''
			const bc = pt?.bacnetCur ?? pt?.meta?.bacnetCur ?? ''
			const parts = [e, nav, bc].filter(Boolean)
			if (parts.length) return parts.join('::')
			return `bms_pt_${equipIdx}_${ptIdx}`
		}
		// 1) Flatten all points from all equipment rows; stable unique key per point row
		const pointsById = new Map()
		for (let ei = 0; ei < rows.length; ei++) {
			const equipRow = rows[ei]
			const pointRows = equipRow.points?.rows || []
			for (let pi = 0; pi < pointRows.length; pi++) {
				const pt = pointRows[pi]
				let base = getPointRefIdFromRow(pt)
				if (!base) base = compositePointKey(equipRow, pt, ei, pi)
				let key = base
				let n = 0
				while (pointsById.has(key)) {
					n += 1
					key = `${base}::__${n}`
				}
				pointsById.set(key, { pt, equipRow })
			}
		}
		const pointList = Array.from(pointsById.entries())

		// 2) Create telemetry items (one per sensor point) if we don't have them yet
		const existingIds = new Set(Object.keys(telemetryItemsDictionary))
		const pointItemsToCreate = pointList
			.filter(([pointId]) => !existingIds.has(pointId))
			.map(([pointId, { pt, equipRow }]) => ({
				_equipmentId: pointId,
				_sourceId: pointId,
				name: pt.navName ?? getHaystackRefString(pt.id ?? pt.meta?.id) ?? pointId,
				equipRefId: getEquipRefIdFromRow(equipRow)
			}))

		if (pointItemsToCreate.length > 0) {
			const itemBatchSize = 200
			for (let i = 0; i < pointItemsToCreate.length; i += itemBatchSize) {
				const batch = pointItemsToCreate.slice(i, i + itemBatchSize);
				await IafItemSvc.createRelatedItemsBulk(telemetryCollection._userItemId, batch, ctx)
			}
			// Re-fetch so we have _id for the new items
			const allItems = (await IafItemSvc.getRelatedItems(telemetryCollection._userItemId, {}, ctx, { page: { _pageSize: 10000 } }))._list
			telemetryItemsDictionary = allItems
				.map(ti => ({ [ti._equipmentId]: ti }))
				.reduce((c, n) => ({ ...c, ...n }), {})
		}

		// 3) Build readings (one per point, using created/existing telemetry item)
		const now = new Date().toISOString()
		if (!groupedReadings[singleCollectionName]) groupedReadings[singleCollectionName] = []
		for (const [pointId, { pt }] of pointList) {
			const telemetryItem = telemetryItemsDictionary[pointId]
			if (!telemetryItem) continue
			const curVal = pt.curVal?.val ?? pt.curVal
			const navName = pt.navName ?? "value"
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
			})
		}
	}
	// Time-series path
	else if (!isBmsEquipmentGrid) {

	if(!isCurrentDataSync) {
		const queryInterval = 10
		const endDate = +new Date()
		const startDate = +new Date(endDate - 1000*60*queryInterval)

		evalData.rows = (evalData.rows || []).filter(r => new Date(endDate) > new Date(r?.ts?.val) && new Date(startDate) < new Date(r?.ts?.val))
		const dates = evalData.rows.map(r => +(new Date(r?.ts?.val))).sort((c, n) => c - n)

		if (dates.length > 0) {
			const currentReadings = await getCurrentReadings({ telemetryCollections, minTime: new Date(dates[0] - 1000*60*10), maxTime: new Date(dates[dates.length - 1] + 1000*60*10) }, libraries, ctx, callback)
			handleHistoricalData(groupedCols, assetsDictionary, groupedReadings, evalData, telemetryItemsDictionary, singleCollectionName, currentReadings)
		}
	}
	else {
		handleCurrentData(groupedCols, assetsDictionary, groupedReadings, telemetryItemsDictionary, singleCollectionName)
	}
	} // end time-series path (!isBmsEquipmentGrid)

	const telemetryResults = []
	const bulkSize = 90

	for (const [collectionName, readings] of Object.entries(groupedReadings)) {
		const collection = telemetryCollectionsDictionary[collectionName]
		if (!collection || !readings.length) continue;

		const steps = readings.length % bulkSize === 0 ? readings.length / bulkSize : Math.floor(readings.length / bulkSize) + 1
		const readingChunks = [...Array(steps).keys()].map(i => readings.slice(i * bulkSize, i * bulkSize + bulkSize))
		for (const chunk of readingChunks) {
			const callResult = await IafItemSvc.createRelatedReadingItems(collection._userItemId, chunk, ctx)
			telemetryResults.push(callResult)
		}
	}

	return { telemetryResults, groupedReadings }
}

// =============================================================================
// 4. Scheduled alerts — helpers
// =============================================================================

/**
 * Flatten alert fields from a related-item document (payload may be under `properties`).
 * @returns {object | null}
 */
function getAlertFieldsFromStoredItem(item) {
	if (!item || typeof item !== 'object') return null
	const p = item.properties
	if (
		p &&
		typeof p === 'object' &&
		(p.meta != null ||
			p.sparks != null ||
			Array.isArray(p.sparks) ||
			p.sparkDetail != null)
	) {
		return p
	}
	if (item.meta != null || item.sparks != null || item.sparkDetail != null) {
		return item
	}
	return null
}

/** Same identity as mergeRuleSparkExplainRows: rule + target + points. */
function alertPayloadIdentityKey(alert) {
	if (!alert || typeof alert !== 'object') return ''
	const m = alert.meta
	if (!m) return ''
	const rt = ruleTargetKey(m.ruleRef, m.targetRef)
	const pk = pointsIdentityKey(alert.points || [])
	return rt + '|' + pk
}

function sparksToObjectMap(sparks) {
	if (!sparks) return {}
	if (Array.isArray(sparks)) {
		const o = {}
		for (let i = 0; i < sparks.length; i++) {
			const sp = sparks[i]
			const ts = sp && sp.ts
			const dk = ts && ts.val ? String(ts.val).slice(0, 10) : '_' + i
			o[dk] = sp
		}
		return o
	}
	if (typeof sparks === 'object') return sparks
	return {}
}

function normalizeTsValString(v) {
	if (v == null) return ''
	return String(v)
}

function findSparkKeyByTsVal(sparksObj, tsVal) {
	if (!sparksObj || typeof sparksObj !== 'object') return null
	const t = normalizeTsValString(tsVal)
	const keys = Object.keys(sparksObj)
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i]
		const sp = sparksObj[k]
		if (normalizeTsValString(sp && sp.ts && sp.ts.val) === t) return k
	}
	return null
}

function sumTotalDurationHoursFromSparks(sparksObj) {
	let total = 0
	if (!sparksObj || typeof sparksObj !== 'object') return 0
	const keys = Object.keys(sparksObj)
	for (let i = 0; i < keys.length; i++) {
		const d = sparksObj[keys[i]] && sparksObj[keys[i]].dur
		const v =
			d && d._kind === 'number' && d.val != null ? coerceHaystackNumberVal(d.val) : 0
		if (!isNaN(v)) total += v
	}
	return total
}

function earliestSparkDateKeyFromSparks(sparksObj) {
	if (!sparksObj || typeof sparksObj !== 'object') return ''
	const keys = Object.keys(sparksObj).filter(function (k) {
		return k !== '_'
	})
	if (!keys.length) return ''
	keys.sort()
	return keys[0]
}

/**
 * @typedef {{ dur?: object, ts?: object }} SparkEntry
 * @typedef {Object<string, SparkEntry>} SparksMap
 * @typedef {{ nextSparks: SparksMap, updated: boolean, spillSparks: SparksMap | null }} ScheduledSparkMergeResult
 */

/** @param {SparkEntry | null | undefined} sparkEntry @param {string} [mapKey] @returns {string | null} */
function toCalendarDay(sparkEntry, mapKey) {
	if (mapKey && /^\d{4}-\d{2}-\d{2}$/.test(mapKey)) return mapKey
	const v = sparkEntry && sparkEntry.ts && sparkEntry.ts.val
	if (v != null && String(v).length >= 10) return String(v).slice(0, 10)
	return null
}

/** @param {SparksMap} sparksMap @param {string} ymd */
function findSparkKeyForCalendarDay(sparksMap, ymd) {
	if (!sparksMap || !ymd) return null
	const keys = Object.keys(sparksMap)
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i]
		if (toCalendarDay(sparksMap[k], k) === ymd) return k
	}
	return null
}

/**
 * Invariant for multi-spark alerts: either one spark, or every spark ~24h with consecutive calendar days
 * (aligned with mergeRuleSparkExplainRows).
 * @param {SparksMap} sparksMap
 */
function isValidAlertSparks24hRun(sparksMap) {
	if (!sparksMap || typeof sparksMap !== 'object') return true
	const rows = []
	const keys = Object.keys(sparksMap)
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i]
		if (k === '_') continue
		const sp = sparksMap[k]
		if (!sp || typeof sp !== 'object') continue
		const dk = toCalendarDay(sp, k)
		if (!dk) continue
		rows.push({ dk: dk, sp: sp })
	}
	rows.sort(function (a, b) {
		return a.dk.localeCompare(b.dk)
	})
	if (rows.length <= 1) return true
	for (let j = 0; j < rows.length; j++) {
		const h = parseSparkDurHours({ dur: rows[j].sp.dur })
		if (isNaN(h) || Math.abs(h - 24) > 1e-6) return false
	}
	for (let j = 1; j < rows.length; j++) {
		if (!isNextCalendarDay(rows[j - 1].dk, rows[j].dk)) return false
	}
	return true
}

function sparkEntryContentEqual(a, b) {
	if (!a || !b) return false
	const durEq = JSON.stringify(a.dur) === JSON.stringify(b.dur)
	const tsEq =
		normalizeTsValString(a.ts && a.ts.val) ===
		normalizeTsValString(b.ts && b.ts.val)
	return durEq && tsEq
}

/**
 * Pure policy for scheduled sync: same calendar day updates dur/ts; new days merge only if full map stays a valid 24h run.
 * @param {unknown} existingSparks
 * @param {unknown} incomingSparks
 * @returns {ScheduledSparkMergeResult}
 */
function mergeScheduledAlertSparks(existingSparks, incomingSparks) {
	const next = sparksToObjectMap(existingSparks)
	const incoming = sparksToObjectMap(incomingSparks)
	const pending = []
	let updated = false

	const incomingKeys = Object.keys(incoming).sort()
	for (let ii = 0; ii < incomingKeys.length; ii++) {
		const ik = incomingKeys[ii]
		const ns = incoming[ik]
		if (!ns || typeof ns !== 'object') continue

		let day = toCalendarDay(ns, ik)
		if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
			const tsKey =
				ns.ts && ns.ts.val != null ? findSparkKeyByTsVal(next, ns.ts.val) : null
			if (tsKey != null) {
				const prev = next[tsKey]
				const mergedEntry = {
					dur: ns.dur,
					ts: ns.ts || prev.ts,
				}
				if (!sparkEntryContentEqual(prev, mergedEntry)) updated = true
				next[tsKey] = mergedEntry
			}
			continue
		}

		const matchKey = findSparkKeyForCalendarDay(next, day)
		if (matchKey != null) {
			const prev = next[matchKey]
			const mergedEntry = {
				dur: ns.dur,
				ts: ns.ts || prev.ts,
			}
			if (!sparkEntryContentEqual(prev, mergedEntry)) updated = true
			next[matchKey] = mergedEntry
		} else {
			pending.push({ day: day, entry: ns })
		}
	}

	if (pending.length === 0) {
		return { nextSparks: next, updated: updated, spillSparks: null }
	}

	const trial = {}
	for (const mk in next) {
		if (Object.prototype.hasOwnProperty.call(next, mk)) {
			trial[mk] = next[mk]
		}
	}
	for (let pi = 0; pi < pending.length; pi++) {
		trial[pending[pi].day] = pending[pi].entry
	}

	if (isValidAlertSparks24hRun(trial)) {
		for (let pi = 0; pi < pending.length; pi++) {
			next[pending[pi].day] = pending[pi].entry
		}
		return { nextSparks: next, updated: true, spillSparks: null }
	}

	const spill = {}
	for (let pi = 0; pi < pending.length; pi++) {
		spill[pending[pi].day] = pending[pi].entry
	}
	return { nextSparks: next, updated: updated, spillSparks: spill }
}

/** @param {object} templateAlert @param {SparksMap} sparksMap */
function alertWithSparksMap(templateAlert, sparksMap) {
	const total = sumTotalDurationHoursFromSparks(sparksMap)
	const firstDate = earliestSparkDateKeyFromSparks(sparksMap)
	const periods =
		templateAlert.periods != null ? String(templateAlert.periods) : ''
	const name =
		periods && firstDate ? periods + '|' + firstDate : templateAlert.name
	return Object.assign({}, templateAlert, {
		sparks: sparksMap,
		totalDurationHours: total,
		sparkDate: firstDate || templateAlert.sparkDate,
		name: name || templateAlert.name,
		acknowledged: { read: false, readAt: null, readBy: null },
	})
}

/** @param {object} templateAlert @param {SparksMap | null} spillSparks */
function materializeSpillAlerts(templateAlert, spillSparks) {
	if (!spillSparks || typeof spillSparks !== 'object') return []
	const spillKeys = Object.keys(spillSparks)
	if (spillKeys.length === 0) return []
	if (isValidAlertSparks24hRun(spillSparks)) {
		return [alertWithSparksMap(templateAlert, spillSparks)]
	}
	const out = []
	for (let si = 0; si < spillKeys.length; si++) {
		const sk = spillKeys[si]
		const one = {}
		one[sk] = spillSparks[sk]
		out.push(alertWithSparksMap(templateAlert, one))
	}
	return out
}

function sortCandidatesForScheduledMerge(rawItems) {
	const arr = rawItems.slice()
	arr.sort(function (a, b) {
		const fa = getAlertFieldsFromStoredItem(a)
		const fb = getAlertFieldsFromStoredItem(b)
		const da = fa && fa.sparkDate ? String(fa.sparkDate) : ''
		const db = fb && fb.sparkDate ? String(fb.sparkDate) : ''
		const c = db.localeCompare(da)
		if (c !== 0) return c
		const ma =
			a &&
			a._metadata &&
			a._metadata._updatedAt != null
				? Number(a._metadata._updatedAt)
				: 0
		const mb =
			b &&
			b._metadata &&
			b._metadata._updatedAt != null
				? Number(b._metadata._updatedAt)
				: 0
		return mb - ma
	})
	return arr
}

/**
 * Prefer full absorption; else smallest spill (fewest sparks not merged into that doc).
 * @returns {{ raw: object, fields: object, result: ScheduledSparkMergeResult } | null}
 */
function pickScheduledMergeCandidate(newAlert, candidateRawItems) {
	let best = null
	let bestSpill = Infinity
	for (let i = 0; i < candidateRawItems.length; i++) {
		const raw = candidateRawItems[i]
		const fields = getAlertFieldsFromStoredItem(raw)
		if (!fields) continue
		const result = mergeScheduledAlertSparks(fields.sparks, newAlert.sparks)
		const spillN =
			result.spillSparks && typeof result.spillSparks === 'object'
				? Object.keys(result.spillSparks).length
				: 0
		if (spillN === 0) {
			return { raw: raw, fields: fields, result: result }
		}
		if (spillN < bestSpill) {
			bestSpill = spillN
			best = { raw: raw, fields: fields, result: result }
		}
	}
	return best
}

/**
 * @returns {{ merged: SparksMap, changed: boolean, spillover: SparksMap | null }}
 */
function mergeIncomingSparks(existingSparks, incomingSparks) {
	const r = mergeScheduledAlertSparks(existingSparks, incomingSparks)
	return {
		merged: r.nextSparks,
		changed: r.updated,
		spillover: r.spillSparks,
	}
}

function buildStoredAlertUpdatePayload(storedItem, flatPatch) {
	if (storedItem.properties && typeof storedItem.properties === 'object') {
		const next = Object.assign({}, storedItem)
		next.properties = Object.assign({}, storedItem.properties, flatPatch)
		return next
	}
	return Object.assign({}, storedItem, flatPatch)
}

// =============================================================================
// 5. Orchestrator entrypoints
// =============================================================================
async function secondStepFirstSyncOrch(params, libraries, ctx){
	const { evalData: rawEvalData } = params?.inparams ?? {}
	const { isCurrentDataSync } = params?.actualParams ?? {}
	const standardEval = transformToStandardEvalDataForEquip(rawEvalData)
	const evalData = expandBmsEquipmentPointsToHaystackGrid(standardEval)

	const { telemetryResults } = await inputSensorData({ evalData, isCurrentDataSync }, libraries, ctx)
	const { equipment } = await bmsEquipmentSync({ evalData, isCurrentDataSync }, libraries, ctx)

	return { telemetryResults, equipment }
}

async function secondStepScheduledSyncOrch(params, libraries, ctx) {
	const { evalData: rawEvalData } = params?.inparams ?? {}
	const { pointValues, isCurrentDataSync } = params?.actualParams ?? {}
	const standardEval = transformToStandardEvalDataForEquip(rawEvalData)
	const evalData = expandBmsEquipmentPointsToHaystackGrid(standardEval)

	return await inputSensorData({
		evalData,
		pointValues,
		isCurrentDataSync
	}, libraries, ctx)
}

function flattenBmsEquipPointsGridForLimits(evalData) {
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData
	const equipRows = grid && Array.isArray(grid.rows) ? grid.rows : []
	const items = []
	for (const equipRow of equipRows) {
		const nest = equipRow && equipRow.points
		if (!nest || nest._kind !== 'grid' || !Array.isArray(nest.rows)) continue
		const normalizedEquip = normalizeEquipmentRow(equipRow, { skipKeys: ['points'] })
		const equipDis = normalizedEquip.dis ?? normalizedEquip.id?.display ?? ''
		const equipIdVal = normalizedEquip.id?.val ?? normalizedEquip.id?.value ?? ''
		for (const pt of nest.rows) {
			const normalized = normalizeEquipmentRow(pt)
			const idVal = normalized.id?.value ?? normalized.id?.val ?? ''
			const withSourceId = normalized._sourceId != null
				? normalized
				: { ...normalized, _sourceId: idVal }
			items.push({
				...withSourceId,
				_equipDis: equipDis,
				_equipRef: equipIdVal,
				ipa_data: buildEquipmentIpaData(normalized)
			})
		}
	}
	return items
}

async function secondStepPointLimitsSyncOrch(params, libraries, ctx) {
	const rawEvalData = params?.inparams?.evalData
	const evalData = transformToStandardEvalData(rawEvalData)
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData
	const rowCount = grid && Array.isArray(grid.rows) ? grid.rows.length : 0
	if (!rowCount) {
		console.warn('secondStepPointLimitsSyncOrch: no evalData.rows; confirm SkySpark returns equip+points grid')
		return { pointLimitsCount: 0 }
	}
	const items = flattenBmsEquipPointsGridForLimits(evalData)
	if (items.length === 0) {
		console.warn('secondStepPointLimitsSyncOrch: no nested points; use same Axon shape as initial BMS sync (equip with points grid)')
		return { pointLimitsCount: 0 }
	}

	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const colls = await getCollection(IafItemSvc, 'bms_point_limits_coll', ctx)
	const coll = colls && colls[0]
	if (!coll || !coll._userItemId) {
		console.warn('secondStepPointLimitsSyncOrch: bms_point_limits_coll not found; run enablePointLimitsOrchestrator first')
		return { error: 'bms_point_limits_coll missing', pointLimitsCount: 0 }
	}

	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {})
	await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx)
	return { pointLimitsCount: items.length }
}

function transformRulesCatalogRow(ruleRow) {
	const normalized = normalizeEquipmentRow(ruleRow)
	const idVal = normalized.id?.value ?? normalized.id?.val ?? ''
	const withSourceId = normalized._sourceId != null ? normalized : { ...normalized, _sourceId: idVal }
	const navName =
		(normalized.dis != null && String(normalized.dis).trim()) ||
		(typeof normalized.id === 'object' && normalized.id?.display) ||
		String(idVal || 'rule')
	return {
		...withSourceId,
		navName,
		ipa_data: buildEquipmentIpaData(normalized)
	}
}

function transformRulesCatalogGrid(rawData) {
	const grid = Array.isArray(rawData) ? { rows: rawData } : rawData
	const rows = grid && Array.isArray(grid.rows) ? grid.rows : []
	return rows.map(transformRulesCatalogRow)
}

async function secondStepRulesCatalogSyncOrch(params, libraries, ctx) {
	const rawEvalData = params?.inparams?.evalData
	const evalData = transformToStandardEvalData(rawEvalData)
	const grid = Array.isArray(evalData) ? { rows: evalData } : evalData
	const rowCount = grid && Array.isArray(grid.rows) ? grid.rows.length : 0
	if (!rowCount) {
		console.warn('secondStepRulesCatalogSyncOrch: no evalData.rows; confirm rules Axon returns a grid')
		return { rulesCatalogCount: 0 }
	}
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const colls = await getCollection(IafItemSvc, 'bms_rules_coll', ctx)
	const coll = colls && colls[0]
	if (!coll || !coll._userItemId) {
		console.warn('secondStepRulesCatalogSyncOrch: bms_rules_coll not found; run enableRulesCatalogOrchestrator first')
		return { error: 'bms_rules_coll missing', rulesCatalogCount: 0 }
	}
	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {})
	const items = transformRulesCatalogGrid(evalData)
	if (items.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx)
	}
	return { rulesCatalogCount: items.length }
}

function refDisVal(ref) {
	if (ref == null) return { dis: '', val: '' }
	if (typeof ref === 'object') {
		const dis = ref.dis != null ? String(ref.dis) : ''
		const val = ref.val != null ? String(ref.val) : (ref.value != null ? String(ref.value) : '')
		return { dis, val }
	}
	return { dis: '', val: String(ref) }
}

function strCleanHaystack(x) {
	if (x == null) return ''
	if (typeof x === 'object' && x !== null) {
		const inner = x.val != null ? x.val : x.value != null ? x.value : x.display != null ? x.display : x.dis
		if (inner != null) return String(inner).trim()
	}
	return String(x).trim()
}

/** First non-empty Haystack/string from object keys whose name looks like *explain* (SkySpark field names vary). */
function firstExplainLikeString(obj) {
	if (!obj || typeof obj !== 'object') return ''
	for (const k of Object.keys(obj)) {
		if (!/explain/i.test(k)) continue
		const t = strCleanHaystack(obj[k])
		if (t) return t
	}
	return ''
}

/**
 * Pull human-readable spark issue text from SkySpark ruleSparkHis grid column meta / column / cell when present.
 * Skips strings that only repeat the rule or asset display (those are already stored separately).
 */
function extractRuleSparkExplain(meta, col, cell, ruleRefDis, targetRefDis) {
	const skip = new Set(
		[String(ruleRefDis || '')
			.trim()
			.toLowerCase(), String(targetRefDis || '').trim().toLowerCase()].filter(Boolean)
	)
	const tryTake = (cand) => {
		const t = strCleanHaystack(cand)
		if (!t) return ''
		if (skip.has(t.toLowerCase())) return ''
		return t
	}
	const m = meta && typeof meta === 'object' ? meta : {}
	const metaKeys = ['sparkExplain', 'explain', 'notes', 'subtitle', 'sparkDis', 'title', 'name', 'label', 'dis']
	for (const k of metaKeys) {
		const t = tryTake(m[k])
		if (t) return t.length > 4000 ? `${t.slice(0, 3997)}...` : t
	}
	if (col && typeof col === 'object') {
		const t = tryTake(col.dis) || tryTake(col.name)
		if (t) return t.length > 4000 ? `${t.slice(0, 3997)}...` : t
	}
	if (cell && typeof cell === 'object') {
		const t = tryTake(cell.dis) || tryTake(cell.notes) || tryTake(cell.explain) || tryTake(cell.title)
		if (t) return t.length > 4000 ? `${t.slice(0, 3997)}...` : t
	}
	return ''
}

/** Haystack scalar / plain JSON field → string. */
function haystackScalar(val) {
	if (val == null) return ''
	if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val).trim()
	if (typeof val === 'object') {
		const inner = val.val != null ? val.val : val.value != null ? val.value : val.dis != null ? val.dis : val.display
		if (inner != null) return String(inner).trim()
	}
	return ''
}

/** Prefer `dis` on Haystack ref dicts when present (rule_ref.dis while rule_dis is empty). */
function haystackRefDis(val) {
	if (val == null) return ''
	if (typeof val === 'object' && val.dis != null) return String(val.dis).trim()
	return ''
}

/** Limit/delay keys SkySpark may place on the explain dict instead of under `tuning` (keep in sync with app merge). */
const SPARK_TUNING_TOP_LEVEL_KEYS = [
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
	'setpoint'
]

function parseJsonObjectMaybe(s) {
	if (s == null || typeof s !== 'string') return null
	const t = s.trim()
	if (!t.startsWith('{')) return null
	try {
		const o = JSON.parse(t)
		return o && typeof o === 'object' && !Array.isArray(o) ? o : null
	} catch {
		return null
	}
}

function mergeRuleSparkExplainDictsForSync(trigger, grid) {
	const tuning = {}
	const fold = (raw) => {
		if (!raw || typeof raw !== 'object') return
		if (raw.tuning != null && typeof raw.tuning === 'object') Object.assign(tuning, raw.tuning)
		for (const k of SPARK_TUNING_TOP_LEVEL_KEYS) {
			if (raw[k] != null && tuning[k] == null) tuning[k] = raw[k]
		}
	}
	fold(trigger)
	fold(grid)
	const out = { ...grid, ...trigger }
	if (Object.keys(tuning).length) {
		out.tuning = {
			...(typeof grid.tuning === 'object' ? grid.tuning : {}),
			...(typeof trigger.tuning === 'object' ? trigger.tuning : {}),
			...tuning
		}
	}
	return out
}

/**
 * Combine trigger + grid explain strings so `help` from one column and `tuning` from the other are both persisted.
 */
function mergeSparkExplainOrchStrings(triggerStr, sparkStr) {
	const t = typeof triggerStr === 'string' ? triggerStr.trim() : ''
	const s = typeof sparkStr === 'string' ? sparkStr.trim() : ''
	if (!t && !s) return ''
	if (!t) return ruleSparkExplainToStoredText(parseJsonObjectMaybe(s) || s)
	if (!s) return ruleSparkExplainToStoredText(parseJsonObjectMaybe(t) || t)
	const oa = parseJsonObjectMaybe(t)
	const ob = parseJsonObjectMaybe(s)
	if (oa && ob) return ruleSparkExplainToStoredText(mergeRuleSparkExplainDictsForSync(oa, ob))
	// JSON + plain text: attach the non-JSON fragment as `help` when the JSON side has no help
	if (oa && !ob && s) {
		const hasHelp = haystackScalar(oa.help)
		if (!hasHelp) return ruleSparkExplainToStoredText({ ...oa, help: s })
		return `${t}\n\n${s}`
	}
	if (ob && !oa && t) {
		const hasHelp = haystackScalar(ob.help)
		if (!hasHelp) return ruleSparkExplainToStoredText({ ...ob, help: t })
		return `${t}\n\n${s}`
	}
	if (oa && !ob) return ruleSparkExplainToStoredText(oa)
	if (!oa && ob) return ruleSparkExplainToStoredText(ob)
	return `${t}\n\n${s}`
}

/**
 * SkySpark often returns `ruleSparkExplain` as a dict `{ help, tuning, spark, ... }`, not a string.
 * `JSON.stringify` on the full dict can throw (cycles / non-JSON values). Persist `help` + `tuning` for the twin UI parser.
 */
function ruleSparkExplainToStoredText(raw) {
	if (raw == null) return ''
	if (typeof raw === 'string') return raw.trim()
	if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw)
	if (typeof raw === 'object' && !Array.isArray(raw)) {
		const help =
			typeof raw.help === 'string'
				? raw.help.trim()
				: raw.help != null && typeof raw.help === 'object'
					? haystackScalar(raw.help)
					: ''
		if (help) {
			const payload = { help }
			const baseTuning =
				raw.tuning != null && typeof raw.tuning === 'object' ? { ...raw.tuning } : {}
			for (const k of SPARK_TUNING_TOP_LEVEL_KEYS) {
				if (raw[k] != null && baseTuning[k] == null) baseTuning[k] = raw[k]
			}
			if (Object.keys(baseTuning).length) payload.tuning = baseTuning
			try {
				return JSON.stringify(payload)
			} catch {
				return help
			}
		}
		try {
			return JSON.stringify(raw)
		} catch {
			const fallback = haystackScalar(raw)
			return fallback || ''
		}
	}
	return haystackScalar(raw)
}

function sparkDateFromNestedRuleExplain(row) {
	const ex = row?.ruleSparkExplain
	if (!ex || typeof ex !== 'object') return ''
	const sp = ex.spark
	if (!sp || typeof sp !== 'object') return ''
	const dr = sp.date
	if (dr == null) return ''
	if (typeof dr === 'object' && dr.val != null) return String(dr.val).trim()
	return String(dr).trim()
}

function sparkDateTimeFromRow(row) {
	if (!row || typeof row !== 'object') return ''
	const tsRaw = row.ts ?? row.spark_dateTime ?? row.sparkDateTime
	if (tsRaw && typeof tsRaw === 'object' && tsRaw.val != null) return String(tsRaw.val).trim()
	if (tsRaw != null) return String(tsRaw).trim()
	const nested = sparkDateFromNestedRuleExplain(row)
	if (nested) return nested
	return ''
}

/**
 * Plain table rows from a custom `cmd.sparksQuery` that emits dicts (e.g. each row includes
 * `ruleSparkExplain(s)` from SkySpark). `ruleSparkHis` chart grids do not include that API — use this path when you
 * add an Axon expression that maps each Spark to `ruleSparkExplain(s)` (validate in SkySpark shell first).
 */
function decodeSparkTriggerRowsPlain(rawEvalData) {
	const evalData = transformToStandardEvalData(rawEvalData)
	const rows = Array.isArray(evalData?.rows) ? evalData.rows : []
	const items = []
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		const dateTime = sparkDateTimeFromRow(row)
		const durRaw = row.spark_duration_hr ?? row.durHr ?? row.dur ?? row.durationHr
		const sparkDurationHr =
			typeof durRaw === 'number' ? durRaw : parseFloat(haystackScalar(durRaw))
		if (!Number.isFinite(sparkDurationHr) || sparkDurationHr <= 0) continue

		const ruleDis = haystackScalar(row.rule_dis ?? row.ruleDis)
		const ruleRef = haystackScalar(row.rule_ref ?? row.ruleRef)
		const assetDis = haystackScalar(row.asset_dis ?? row.targetDis ?? row.target_dis ?? row.assetDis)
		const assetRef = haystackScalar(row.asset_ref ?? row.targetRef ?? row.target_ref ?? row.assetRef)
		if (!ruleRef && !ruleDis) continue

		const sparkExplain =
			haystackScalar(row.spark_explain) || haystackScalar(row.grid_explain) || haystackScalar(row.sparkExplain)
		const triggerExplain = haystackScalar(
			row.triggerExplain ??
				row.spark_trigger_explain ??
				row.ruleSparkExplain ??
				row.sparkTriggerExplain
		)

		const vk = haystackScalar(row.spark_series_key) || 'plain'
		const sourceId = [ruleRef, assetRef, String(dateTime), vk].join('|')
		const navName = `${assetDis} — ${ruleDis}`.trim() || sourceId.slice(0, 120)

		const props = {
			spark_dateTime: {
				val: typeof dateTime === 'string' ? dateTime : String(dateTime),
				type: 'text',
				dName: 'Spark time'
			},
			spark_duration_hr: { val: sparkDurationHr, type: 'number', dName: 'Duration (hr)' },
			asset_dis: { val: assetDis, type: 'text', dName: 'Asset' },
			asset_ref: { val: assetRef, type: 'text', dName: 'Asset ref' },
			rule_dis: { val: ruleDis, type: 'text', dName: 'Rule' },
			rule_ref: { val: ruleRef, type: 'text', dName: 'Rule ref' }
		}
		if (sparkExplain) {
			props.spark_explain = { val: sparkExplain, type: 'text', dName: 'Spark explain' }
		}
		if (triggerExplain) {
			props.spark_trigger_explain = { val: triggerExplain, type: 'text', dName: 'Spark trigger (ruleSparkExplain)' }
		}

		items.push({
			_sourceId: sourceId,
			navName,
			spark_dateTime: typeof dateTime === 'string' ? dateTime : String(dateTime),
			spark_duration_hr: sparkDurationHr,
			spark_series_key: vk,
			asset_dis: assetDis,
			asset_ref: assetRef,
			rule_dis: ruleDis,
			rule_ref: ruleRef,
			...(sparkExplain ? { spark_explain: sparkExplain } : {}),
			...(triggerExplain ? { spark_trigger_explain: triggerExplain } : {}),
			ipa_data: { properties: props }
		})
	}
	return items
}

function shouldDecodeSparkPlainRows(rows) {
	if (!Array.isArray(rows) || rows.length === 0) return false
	const s = rows[0]
	if (!s || typeof s !== 'object') return false
	const hasVcol = Object.keys(s).some((k) => /^v\d+$/i.test(k))
	if (hasVcol) return false
	return (
		s.triggerExplain != null ||
		s.spark_trigger_explain != null ||
		s.ruleSparkExplain != null ||
		s.sparkTriggerExplain != null ||
		s.rule_ref != null ||
		s.ruleRef != null ||
		s.asset_ref != null ||
		s.assetRef != null
	)
}

/** SkySpark `ruleSparkHis` returns a HisGrid with `cols` (series metadata) and per-row `v0`/`v1`/… duration cells. */
function evalDataLooksLikeRuleSparkHisGrid(evalData) {
	if (!evalData || typeof evalData !== 'object') return false
	const cols = Array.isArray(evalData.cols) ? evalData.cols : []
	if (cols.length > 1) return true
	const rows = Array.isArray(evalData.rows) ? evalData.rows : []
	const first = rows[0]
	if (!first || typeof first !== 'object') return false
	return Object.keys(first).some((k) => /^v\d+$/i.test(k))
}

function decodeRuleSparkEvalData(rawEvalData) {
	const evalData = transformToStandardEvalData(rawEvalData)
	const rows = Array.isArray(evalData?.rows) ? evalData.rows : []
	// Prefer chart grid (default ruleSparkHis) so bms_rule_sparks_coll matches duration + column meta like before.
	if (evalDataLooksLikeRuleSparkHisGrid(evalData)) {
		const gridItems = decodeRuleSparkHisGridToItems(rawEvalData)
		if (gridItems.length > 0) return gridItems
	}
	if (shouldDecodeSparkPlainRows(rows)) {
		const plain = decodeSparkTriggerRowsPlain(rawEvalData)
		if (plain.length > 0) return plain
	}
	return decodeRuleSparkHisGridToItems(rawEvalData)
}

function decodeRuleSparkHisGridToItems(rawEvalData) {
	const evalData = transformToStandardEvalData(rawEvalData)
	const grid = evalData && typeof evalData === 'object' ? evalData : {}
	const cols = Array.isArray(grid.cols) ? grid.cols : []
	const rows = Array.isArray(grid.rows) ? grid.rows : []
	const items = []
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		const tsRaw = row.ts
		const dateTime =
			tsRaw && typeof tsRaw === 'object' && tsRaw.val != null
				? tsRaw.val
				: tsRaw != null
					? String(tsRaw)
					: ''
		const keys = Object.keys(row).filter((k) => k !== 'ts' && /^v\d+$/i.test(k))
		for (const vk of keys) {
			const idx = parseInt(vk.slice(1), 10)
			if (Number.isNaN(idx)) continue
			const col = cols[idx + 1]
			if (!col) continue
			const meta = col.meta || {}
			const targetRef = refDisVal(meta.targetRef)
			const ruleRef = refDisVal(meta.ruleRef)
			const cell = row[vk]
			const duration = cell && typeof cell === 'object' && 'val' in cell ? cell.val : cell
			const sparkDurationHr = typeof duration === 'number' ? duration : parseFloat(duration)
			if (!Number.isFinite(sparkDurationHr)) continue
			const sparkExplain = extractRuleSparkExplain(meta, col, cell, ruleRef.dis, targetRef.dis)
			const triggerExplain =
				strCleanHaystack(meta.spark_trigger_explain) ||
				strCleanHaystack(meta.ruleSparkExplain) ||
				strCleanHaystack(cell?.spark_trigger_explain) ||
				strCleanHaystack(cell?.ruleSparkExplain) ||
				firstExplainLikeString(cell) ||
				''
			const sourceId = [ruleRef.val, targetRef.val, String(dateTime), vk].join('|')
			const navName = `${targetRef.dis} — ${ruleRef.dis}`.trim() || sourceId.slice(0, 120)
			const props = {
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
			if (sparkExplain) {
				props.spark_explain = { val: sparkExplain, type: 'text', dName: 'Spark explain' }
			}
			if (triggerExplain) {
				props.spark_trigger_explain = { val: triggerExplain, type: 'text', dName: 'Spark trigger (ruleSparkExplain)' }
			}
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
				...(sparkExplain ? { spark_explain: sparkExplain } : {}),
				...(triggerExplain ? { spark_trigger_explain: triggerExplain } : {}),
				ipa_data: {
					properties: props
				}
			})
		}
	}
	return items
}

function safeJsonSample(obj, maxLen) {
	try {
		const s = JSON.stringify(obj, function replacer(k, v) {
			if (typeof v === 'string' && v.length > 400) return v.slice(0, 397) + '...'
			return v
		})
		return s.length > maxLen ? s.slice(0, maxLen - 3) + '...' : s
	} catch (e) {
		return String(obj)
	}
}

/**
 * Debug: log SkySpark eval explain-related fields (server script logs — Twinit / orchestrator output, not browser).
 * Default eval is ruleSparkHis(ruleSparks(...)): duration cells only — ruleSparkExplain(spark) is NOT in that payload
 * unless you use a custom cmd.sparksQuery that emits it per row.
 */
function logRuleSparksExplainDebug(params, rawEvalData, items) {
	const inkeys = params?.inparams != null && typeof params.inparams === 'object' ? Object.keys(params.inparams) : []
	console.log('[secondStepRuleSparksSyncOrch] params.inparams keys:', inkeys)
	if (rawEvalData == null) {
		console.warn(
			'[secondStepRuleSparksSyncOrch] evalData is missing — connector did not pass eval result to the script. Cannot log explain fields.'
		)
		return
	}
	const rawTop =
		rawEvalData && typeof rawEvalData === 'object' && !Array.isArray(rawEvalData) ? Object.keys(rawEvalData) : []
	console.log('[secondStepRuleSparksSyncOrch] raw evalData top-level keys:', rawTop)

	const evalData = transformToStandardEvalData(rawEvalData)
	const rows = Array.isArray(evalData?.rows) ? evalData.rows : []
	const cols = Array.isArray(evalData?.cols) ? evalData.cols : []
	console.log('[secondStepRuleSparksSyncOrch] after unwrap — rowCount:', rows.length, 'colCount:', cols.length)
	if (rows.length === 0) {
		console.warn(
			'[secondStepRuleSparksSyncOrch] No rows after transformToStandardEvalData — full payload (trimmed):',
			safeJsonSample(rawEvalData, 6000)
		)
		return
	}

	const r0 = rows[0]
	console.log('[secondStepRuleSparksSyncOrch] first row keys:', r0 && typeof r0 === 'object' ? Object.keys(r0) : [])

	const vk = r0 && typeof r0 === 'object' ? Object.keys(r0).find((k) => /^v\d+$/i.test(k)) : null
	if (vk) {
		console.log(
			'[secondStepRuleSparksSyncOrch] ruleSparkHis path: sample cell ' +
				vk +
				' (usually duration only; ruleSparkExplain(spark) is NOT returned by ruleSparkHis unless your project adds it):',
			safeJsonSample(r0[vk], 2500)
		)
	}

	const maxRaw = Math.min(5, rows.length)
	const rawExplainSample = []
	for (let i = 0; i < maxRaw; i++) {
		const r = rows[i]
		if (!r || typeof r !== 'object') continue
		rawExplainSample.push({
			i,
			ruleSparkExplain: r.ruleSparkExplain,
			triggerExplain: r.triggerExplain,
			spark_trigger_explain: r.spark_trigger_explain,
			spark_explain: r.spark_explain,
			grid_explain: r.grid_explain,
			sparkExplain: r.sparkExplain
		})
	}
	console.log(
		'[secondStepRuleSparksSyncOrch] plain-row explain fields (first ' + maxRaw + ' rows; non-null only if cmd.sparksQuery emits them):',
		JSON.stringify(rawExplainSample)
	)

	if (cols.length > 1) {
		const metaSample = cols.slice(1, Math.min(4, cols.length)).map((c, j) => ({
			colIndex: j + 1,
			dis: c && c.dis,
			metaKeys: c && c.meta && typeof c.meta === 'object' ? Object.keys(c.meta) : [],
			metaSnippet: c?.meta ? safeJsonSample(c.meta, 1200) : undefined
		}))
		console.log('[secondStepRuleSparksSyncOrch] ruleSparkHis columns meta (sample):', JSON.stringify(metaSample))
	}

	const maxDec = Math.min(15, items.length)
	const decodedExplain = items.slice(0, maxDec).map((it) => ({
		rule_dis: it.rule_dis,
		asset_dis: it.asset_dis,
		spark_explain: it.spark_explain,
		spark_trigger_explain: it.spark_trigger_explain
	}))
	console.log(
		'[secondStepRuleSparksSyncOrch] decoded spark_explain / spark_trigger_explain (first ' +
			maxDec +
			' of ' +
			items.length +
			'):',
		JSON.stringify(decodedExplain)
	)
	console.log(
		'[secondStepRuleSparksSyncOrch] To persist ruleSparkExplain(spark) per row, set TELEMETRY_DATASOURCE_PROVIDERS.skyspark.cmd.sparksQuery in 02b to an Axon table that includes that call — ruleSparkHis(...) alone does not ship it.'
	)
}

async function secondStepRuleSparksSyncOrch(params, libraries, ctx) {
	const rawEvalData = params?.inparams?.evalData
	const items = decodeRuleSparkEvalData(rawEvalData)
	if (DEBUG_LOG_RULE_SPARKS_EXPLAIN) logRuleSparksExplainDebug(params, rawEvalData, items)
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const colls = await getCollection(IafItemSvc, 'bms_rule_sparks_coll', ctx)
	const coll = colls && colls[0]
	if (!coll || !coll._userItemId) {
		console.warn('secondStepRuleSparksSyncOrch: bms_rule_sparks_coll not found; run enableRuleSparksOrchestrator first')
		return { error: 'bms_rule_sparks_coll missing', sparksCount: 0 }
	}
	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {})
	if (items.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx)
	}
	return { sparksCount: items.length }
}

/**
 * Plain rows from `cmd.sparkExplainQuery` (02b): per-spark `ruleSparkExplain` text with optional
 * `spark_link_key` matching `bms_rule_sparks_coll` item `_sourceId`. Rows without explain text are skipped.
 * Duration may be omitted (defaults to a small positive value for sorting only).
 */
function decodeBmsSparkExplainCollItems(rawEvalData) {
	const evalData = transformToStandardEvalData(rawEvalData)
	const rows = Array.isArray(evalData?.rows) ? evalData.rows : []
	const items = []
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		const rawExplain =
			row.triggerExplain ??
			row.spark_trigger_explain ??
			row.ruleSparkExplain ??
			row.sparkTriggerExplain
		let triggerExplain = haystackScalar(rawExplain)
		if (!triggerExplain && rawExplain != null) {
			triggerExplain = ruleSparkExplainToStoredText(rawExplain)
		}
		const sparkExplain =
			haystackScalar(row.spark_explain) || haystackScalar(row.grid_explain) || haystackScalar(row.sparkExplain)
		const text = mergeSparkExplainOrchStrings(triggerExplain, sparkExplain)
		if (!text) continue

		const ruleDis =
			haystackScalar(row.rule_dis ?? row.ruleDis) || haystackRefDis(row.rule_ref ?? row.ruleRef)
		const ruleRef = haystackScalar(row.rule_ref ?? row.ruleRef)
		const assetDis =
			haystackScalar(row.asset_dis ?? row.targetDis ?? row.target_dis ?? row.assetDis) ||
			haystackRefDis(row.asset_ref ?? row.targetRef ?? row.target_ref ?? row.assetRef)
		const assetRef = haystackScalar(row.asset_ref ?? row.targetRef ?? row.target_ref ?? row.assetRef)
		if (!ruleRef && !ruleDis) continue

		const dateTime = sparkDateTimeFromRow(row)
		const durRaw = row.spark_duration_hr ?? row.durHr ?? row.dur ?? row.durationHr
		let sparkDurationHr = typeof durRaw === 'number' ? durRaw : parseFloat(haystackScalar(durRaw))
		if (!Number.isFinite(sparkDurationHr) || sparkDurationHr <= 0) sparkDurationHr = 0.001

		const vk = haystackScalar(row.spark_series_key) || 'plain'
		const explicitLink = haystackScalar(row.spark_link_key ?? row.sparkLinkKey)
		const coreId = explicitLink || [ruleRef, assetRef, String(dateTime), vk].join('|')
		const navName = `${assetDis} — ${ruleDis}`.trim() || coreId.slice(0, 120)

		const props = {
			spark_link_key: {
				val: coreId,
				type: 'text',
				dName: 'Join key (matches bms_rule_sparks_coll _sourceId when same Axon shape)'
			},
			spark_dateTime: {
				val: typeof dateTime === 'string' ? dateTime : String(dateTime),
				type: 'text',
				dName: 'Spark time'
			},
			spark_duration_hr: { val: sparkDurationHr, type: 'number', dName: 'Duration (hr)' },
			asset_dis: { val: assetDis, type: 'text', dName: 'Asset' },
			asset_ref: { val: assetRef, type: 'text', dName: 'Asset ref' },
			rule_dis: { val: ruleDis, type: 'text', dName: 'Rule' },
			rule_ref: { val: ruleRef, type: 'text', dName: 'Rule ref' },
			rule_spark_explain: { val: text, type: 'text', dName: 'ruleSparkExplain text' }
		}

		items.push({
			_sourceId: `${coreId}|bms_spark_explain`,
			navName,
			spark_link_key: coreId,
			spark_dateTime: typeof dateTime === 'string' ? dateTime : String(dateTime),
			spark_duration_hr: sparkDurationHr,
			rule_dis: ruleDis,
			rule_ref: ruleRef,
			asset_dis: assetDis,
			asset_ref: assetRef,
			rule_spark_explain: text,
			ipa_data: { properties: props }
		})
	}
	return items
}

async function secondStepSparkExplainSyncOrch(params, libraries, ctx) {
	const rawEvalData = params?.inparams?.evalData
	const meta = rawEvalData && typeof rawEvalData === 'object' ? rawEvalData.meta : null
	if (meta && (meta.errType != null || /evalerr/i.test(String(meta.dis || '')))) {
		const msg = meta.dis != null ? String(meta.dis) : String(meta.errType || 'Axon eval error')
		console.warn('secondStepSparkExplainSyncOrch: SkySpark eval failed (connector step 1); skipping collection write:', msg)
		return { error: 'eval_failed', explainCount: 0, evalErr: msg.slice(0, 800) }
	}
	const evalStd = transformToStandardEvalData(rawEvalData)
	const skySparkRowCount = Array.isArray(evalStd?.rows) ? evalStd.rows.length : 0
	const items = decodeBmsSparkExplainCollItems(rawEvalData)
	if (skySparkRowCount === 0) {
		console.warn(
			'[secondStepSparkExplainSyncOrch] SkySpark returned 0 rows for the spark-explain Axon. ' +
				'Default span is now()-48hr..now() (see TELEMETRY_DATASOURCE_PROVIDERS.skyspark.cmd.sparksSpanAxon in 02b). ' +
				'If no rule fired in that window, widen the span and re-run step 12 then 13, or confirm ruleSparks(...) returns rows in the SkySpark shell.'
		)
	} else {
		console.log(
			`[secondStepSparkExplainSyncOrch] SkySpark rows: ${skySparkRowCount} → decoded items for bms_spark_explain_coll: ${items.length}`
		)
		if (items.length === 0 && skySparkRowCount > 0) {
			const r0 = evalStd.rows[0]
			const keys = r0 && typeof r0 === 'object' ? Object.keys(r0).slice(0, 24) : []
			console.warn(
				'[secondStepSparkExplainSyncOrch] Rows were returned but every row was skipped by decodeBmsSparkExplainCollItems. ' +
					'Need non-empty ruleSparkExplain (or spark_explain) and at least one of rule_ref / rule_dis. ' +
					'First row keys:',
				keys
			)
		}
	}
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi
	const colls = await getCollection(IafItemSvc, 'bms_spark_explain_coll', ctx)
	const coll = colls && colls[0]
	if (!coll || !coll._userItemId) {
		console.warn(
			'secondStepSparkExplainSyncOrch: bms_spark_explain_coll not found; run enableSparkExplainOrchestrator (02b step 12) first'
		)
		return { error: 'bms_spark_explain_coll missing', explainCount: 0 }
	}
	await IafItemSvc.deleteRelatedItemsBulk(coll._userItemId, { query: {} }, ctx, {})
	if (items.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(coll._userItemId, items, ctx)
	}
	return { explainCount: items.length, skySparkRowCount }
}

async function processAlertsBackfill(params, libraries, ctx) {
	const { PlatformApi } = libraries
	const { evalData: rawEvalData } = params?.inparams ?? {}
	const evalData = transformToStandardEvalDataForAlerts(rawEvalData)
	const alerts = transformCombinedRuleSparkToAlertItems(evalData)

	const alertCollectionRes = await PlatformApi.IafItemSvc.getNamedUserItems({
		query: { _userType: "bms_alert_coll", _kind: "collection" }
	}, ctx)

	const alertColl = alertCollectionRes._list?.[0]
	if (!alertColl) {
		throw new Error(
			'bms_alert_coll collection not found. Create the Alert Collection (e.g. project maker telemetry) before running alert sync.'
		)
	}
	const collectionId = alertColl._userItemId ?? alertColl._id

	await PlatformApi.IafItemSvc.createRelatedItemsBulk(collectionId, alerts, ctx)

	return { alerts }
}

/**
 * Scheduled sync: load related alerts → pure merge policy (`mergeScheduledAlertSparks`) → persist.
 * Multiple stored items may share the same rule+target+points; `pickScheduledMergeCandidate` chooses the best target.
 */
async function processAlertsScheduled(params, libraries, ctx) {
	const { PlatformApi } = libraries
	const { IafItemSvc } = PlatformApi

	const { evalData: rawEvalData } = params?.inparams ?? {}
	const evalData = transformToStandardEvalDataForAlerts(rawEvalData)
	const newAlerts = transformCombinedRuleSparkToAlertItems(evalData)

	const alertCollectionRes = await IafItemSvc.getNamedUserItems(
		{
			query: { _userType: 'bms_alert_coll', _kind: 'collection' },
		},
		ctx
	)

	const alertColl = alertCollectionRes._list?.[0]
	if (!alertColl) {
		throw new Error(
			'bms_alert_coll collection not found. Create the Alert Collection (e.g. project maker telemetry) before running alert sync.'
		)
	}
	const collectionId = alertColl._userItemId ?? alertColl._id

	const relatedRes = await IafItemSvc.getRelatedItems(collectionId, {}, ctx, { page: { _pageSize: 10000 } })
	const existingList = relatedRes._list || []

	const byIdentity = {}
	for (let ei = 0; ei < existingList.length; ei++) {
		const rawItem = existingList[ei]
		const fields = getAlertFieldsFromStoredItem(rawItem)
		if (!fields) continue
		const ik = alertPayloadIdentityKey(fields)
		if (!ik) continue
		if (!byIdentity[ik]) byIdentity[ik] = []
		byIdentity[ik].push(rawItem)
	}

	const toCreate = []
	let updatedCount = 0

	for (let ai = 0; ai < newAlerts.length; ai++) {
		const newAlert = newAlerts[ai]
		const idKey = alertPayloadIdentityKey(newAlert)
		const candidates = idKey
			? sortCandidatesForScheduledMerge(byIdentity[idKey] || [])
			: []

		if (candidates.length === 0) {
			toCreate.push(newAlert)
			continue
		}

		const picked = pickScheduledMergeCandidate(newAlert, candidates)
		if (!picked) {
			toCreate.push(newAlert)
			continue
		}

		const mergeResult = picked.result
		const existingFields = picked.fields

		if (mergeResult.updated) {
			const newTotal = sumTotalDurationHoursFromSparks(mergeResult.nextSparks)
			const firstDate = earliestSparkDateKeyFromSparks(mergeResult.nextSparks)
			const periods =
				newAlert.periods != null
					? String(newAlert.periods)
					: existingFields.periods
			const newName =
				periods && firstDate
					? periods + '|' + firstDate
					: existingFields.name

			const patch = {
				sparks: mergeResult.nextSparks,
				totalDurationHours: newTotal,
				sparkDate: firstDate || existingFields.sparkDate,
				name: newName || existingFields.name,
			}

			const itemId = picked.raw._id ?? picked.raw._userItemId
			const updatePayload = buildStoredAlertUpdatePayload(picked.raw, patch)
			await IafItemSvc.updateRelatedItem(collectionId, itemId, updatePayload, ctx)
			updatedCount++
		}

		toCreate.push(...materializeSpillAlerts(newAlert, mergeResult.spillSparks))
	}

	if (toCreate.length > 0) {
		await IafItemSvc.createRelatedItemsBulk(collectionId, toCreate, ctx)
	}

	return {
		alerts: newAlerts,
		createdCount: toCreate.length,
		updatedCount: updatedCount,
	}
}

// =============================================================================
// 6. BMS assets — collection helpers
// =============================================================================

const AddRelatedItems = async (params, myCol, PlatformApi, ctx) => {
 for (const item of params.collectionitems) {
   const tags = Object.keys(item).filter(key => item[key] === 'm:')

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

 const existingIds = allExistingItems.map(i => i.id.value)

 const updateItems = params.collectionitems.filter(item =>
   existingIds.includes(item.id.value)
 )
 for (const item of updateItems) {
   const existingItem = allExistingItems.find(e => e.id.value === item.id.value)
   if (existingItem) {
     item._id = existingItem._id
     item.ipa_data = existingItem.ipa_data
     item.ipa_data.properties['Display Points'] =
       existingItem.ipa_data.properties['Display Points']
   }
 }

 if (updateItems.length > 0) {
   await PlatformApi.IafScriptEngine.updateItemsBulk(
     {
       _userItemId: myCol._userItemId,
       _namespaces: ctx._namespaces,
       items: updateItems
     },
     ctx
   )
 }

 const newItems = params.collectionitems.filter(
   item => !existingIds.includes(item.id.value)
 )

 if (newItems.length > 0) {
   await PlatformApi.IafScriptEngine.createItemsBulk(
     {
       _userItemId: myCol._userItemId,
       _namespaces: ctx._namespaces,
       items: newItems
     },
     ctx
   )
 } 

 return params.collectionitems
}

/** Script entry: writes J2 / Haystack equipment rows into the bms_assets collection. */
async function uploadBMSAssets (params, PlatformApi, ctx) {
 const my_bms_coll = await PlatformApi.IafScriptEngine.getCollection(
   {
     _userType: 'bms_assets',
     _shortName: 'bms_assets',
     _itemClass: 'NamedUserCollection'
   },
   ctx
 )
 const outparams = {
   j2assets: await AddRelatedItems(
     params.inparams,
     my_bms_coll,
     PlatformApi,
     ctx
   )
 }
 return outparams
}

// =============================================================================
// 7. Equipment grid — Haystack normalization, transformEquipmentGrid, bmsEquipmentSync
// =============================================================================

const EQUIPMENT_RESERVED_KEYS = ['points', 'ipa_data', '_id', '_metadata'];

function normalizeHaystackValue (v) {
 if (v == null) return v
 if (typeof v === 'object' && v._kind === 'ref') {
   return { display: v.dis ?? '', value: v.val ?? '' }
 }
 if (typeof v === 'object' && v._kind === 'marker') return 'm:'
 if (typeof v === 'object' && v._kind === 'dateTime') return v
 if (typeof v === 'object' && v._kind === 'number') return v.unit != null ? { ...v } : (v.val ?? v)
 if (typeof v === 'object' && v._kind === 'coord') return v
 if (typeof v === 'object' && typeof v.val !== 'undefined') return v.val
 return v
}

function normalizeEquipmentRow (row, options = {}) {
 const skipKeys = new Set(options.skipKeys || [])
 const out = {}
 for (const [k, v] of Object.entries(row)) {
   if (skipKeys.has(k)) continue
   out[k] = normalizeHaystackValue(v)
 }
 return out
}

function buildEquipmentIpaData (normalizedRow) {
 const haystackTags = Object.keys(normalizedRow).filter(
   (key) => normalizedRow[key] === 'm:' && !EQUIPMENT_RESERVED_KEYS.includes(key)
 )

 const getDisplay = (key) => {
   const val = normalizedRow[key]
   return val && typeof val === 'object' && 'display' in val ? val.display : (val ?? '')
 }
 return {
   'Haystack Tags': haystackTags,
   properties: {
     'Haystack Tags': { val: haystackTags.join(','), dName: 'Haystack Tags', type: 'text' },
     'Display Points': { val: 'All', dName: 'Display Points', type: 'text' },
     siteRef: { val: getDisplay('siteRef'), dName: 'siteRef', type: 'text' },
     floorRef: { val: getDisplay('floorRef'), dName: 'floorRef', type: 'text' },
     id: { val: getDisplay('id'), dName: 'id', type: 'text' }
   }
 }
}

function transformPointsGrid (pointsGrid) {
 if (!pointsGrid || pointsGrid._kind !== 'grid' || !Array.isArray(pointsGrid.rows)) return []
 return pointsGrid.rows.map((pointRow) => normalizeEquipmentRow(pointRow));
}

function transformEquipmentRow (equipRow) {
 const pointsGrid = equipRow.points && equipRow.points._kind === 'grid' ? equipRow.points : null
 const normalizedEquip = normalizeEquipmentRow(equipRow, { skipKeys: ['points'] })
 const points = transformPointsGrid(pointsGrid || {})
 const idVal = normalizedEquip.id?.value ?? normalizedEquip.id?.val;
 const withSourceId = normalizedEquip._sourceId != null
   ? normalizedEquip
   : { ...normalizedEquip, _sourceId: idVal ?? '' }
 return {
   ...withSourceId,
   points,
   ipa_data: buildEquipmentIpaData(normalizedEquip)
 }
}
function transformEquipmentGrid (rawData) {
 const grid = Array.isArray(rawData) ? { rows: rawData } : rawData
 const rows = grid && Array.isArray(grid.rows) ? grid.rows : []
 const equipment = rows.map(transformEquipmentRow)
 return { equipment, ...(grid.meta && { meta: grid.meta }) }
}

/** Replaces related equipment items on bms_equip_coll from an eval equipment grid. */
async function bmsEquipmentSync(input, libraries, ctx) {
  const { evalData, isCurrentDataSync } = input
  const {IafScriptEngine, PlatformApi} = libraries
  const {IafItemSvc} = PlatformApi

  const telemetryCollections = await IafItemSvc.getAllNamedUserItems({
    query: {
      _itemClass: "NamedTelemetryCollection"
    }},
    ctx,
    undefined
  )

  const bms_equip_coll = telemetryCollections.find(c => c._userType === 'bms_equip_coll')

  await Promise.all([bms_equip_coll]
      .filter(c => c?._userItemId)
      .map(c => IafItemSvc.deleteRelatedItemsBulk(c._userItemId, { query: {} }, ctx, {}))
  )

  if (!bms_equip_coll) {
    return { error: 'no collections found'};
  }

  const { equipment, meta } = transformEquipmentGrid(evalData)

  const equipmentItems = equipment.map(({ points, ...equipRest }) => equipRest)
  if (equipmentItems.length > 0) {
    await IafItemSvc.createRelatedItemsBulk(bms_equip_coll._userItemId, equipmentItems, ctx)
  }

  return { 
    equipment
  }
}
