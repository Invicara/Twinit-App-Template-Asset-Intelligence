/**
 * BMS datasource adapter — maps raw connector `evalData` to standard platform shapes.
 *
 * **Edit this file** when connecting a non-SkySpark datasource (or adjusting SkySpark mapping).
 * Project Maker composes this script ahead of `bmsHelperTemplate.mjs` into the runtime
 * `iaf_bms_helper` processor script on each new project. A copy is also uploaded as
 * `_userType: iaf_bms_datasource_adapter` on the child project for reference. After edits,
 * re-upload the template package and create a new project (or update the `iaf_bms_helper`
 * script version to re-compose adapter + helper source).
 *
 * Required entry points (return types are fixed — downstream ingest does not change):
 *   • transformToStandardEvalDataForAlerts  →  `bms_alert_backfill`
 *   • transformToStandardEvalDataForEquip   →  `bms_equipment_points`
 *   • transformToStandardEvalData           →  Haystack grid unwrap (limits / rules / sparks paths)
 *
 * See `docs/developer guide/implementation/data/bms-and-telemetry-datasource-setup.md`
 * (*Alternative datasources* → *Minimal examples: standard shapes*).
 *
 * Default implementations below target SkySpark via `J2_connector`. For another API, replace
 * the SkySpark helpers and keep the three entry-point function names.
 */

// =============================================================================
// Entry points
// =============================================================================

/**
 * Generic eval unwrap (Haystack grids nested under grid / data / result / payload).
 * Used by point limits, rules catalog, and rule-spark orchestrators.
 */
function transformToStandardEvalData(evalData) {
	if (evalData == null || typeof evalData !== 'object' || Array.isArray(evalData)) return evalData
	if (Array.isArray(evalData.rows)) return evalData
	const inner =
		evalData.grid ||
		evalData.data ||
		evalData.evalData ||
		evalData.result ||
		(evalData.payload && typeof evalData.payload === 'object' ? evalData.payload : null)
	if (inner && typeof inner === 'object' && !Array.isArray(inner) && Array.isArray(inner.rows)) {
		const out = Object.assign({}, inner)
		if (!Array.isArray(out.cols) && Array.isArray(evalData.cols)) out.cols = evalData.cols
		return out
	}
	return evalData
}

/** Raw connector eval → `bms_alert_backfill` `{ kind, version, history, explain }`. */
function transformToStandardEvalDataForAlerts(rawEvalData) {
	return combinedRuleSparkEvalToBmsAlertBackfill(rawEvalData)
}

/** Raw connector eval → `bms_equipment_points` `{ kind, version, equipment[], optional meta }`. */
function transformToStandardEvalDataForEquip(rawEvalData) {
	return skysparkEvalGridToBmsEquipmentPoints(rawEvalData)
}

// =============================================================================
// SkySpark defaults (delete and replace when using another datasource)
// =============================================================================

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

function unwrapCombinedRuleSparkEval(topLevel) {
	if (topLevel == null) return { hisGrid: null, explainGrid: null }
	if (Array.isArray(topLevel) && topLevel.length >= 2) {
		return { hisGrid: topLevel[0] ?? null, explainGrid: topLevel[1] ?? null }
	}
	if (typeof topLevel !== 'object') return { hisGrid: null, explainGrid: null }
	const rows = topLevel.rows
	if (Array.isArray(rows) && rows.length >= 2 && topLevel.cols) {
		const c0 = topLevel.cols[0]
		if (c0 && c0.name === 'val') {
			return {
				hisGrid: rows[0]?.val ?? rows[0] ?? null,
				explainGrid: rows[1]?.val ?? rows[1] ?? null
			}
		}
	}
	return { hisGrid: topLevel, explainGrid: null }
}

function haystackRefToPlain(ref) {
	if (!ref || typeof ref !== 'object') return { id: null, name: null }
	if (ref._kind === 'ref') {
		return { id: ref.val != null ? String(ref.val) : null, name: ref.dis != null ? String(ref.dis) : null }
	}
	return {
		id: ref.val != null ? String(ref.val) : null,
		name: ref.dis != null ? String(ref.dis) : null,
	}
}

function skysparkHisGridToFriendlyHistory(hisGrid) {
	const grid = hisGrid && typeof hisGrid === 'object' ? hisGrid : {}
	const cols = Array.isArray(grid.cols) ? grid.cols : []
	const rows = Array.isArray(grid.rows) ? grid.rows : []
	const colByName = {}
	for (const col of cols) {
		if (!col || col.name === 'ts') continue
		if (!col.meta || !col.meta.ruleRef) continue
		colByName[col.name] = col
	}
	const history = []
	for (const row of rows) {
		if (!row || row.ts == null) continue
		const tsVal =
			row.ts && typeof row.ts === 'object' && row.ts.val != null ? String(row.ts.val) : null
		const tz = row.ts && typeof row.ts === 'object' && row.ts.tz != null ? String(row.ts.tz) : undefined
		for (const key of Object.keys(row)) {
			if (key === 'ts') continue
			const col = colByName[key]
			if (!col) continue
			const durRaw = row[key]
			if (durRaw == null) continue
			const dur = normalizeRuleSparkDurationCell(durRaw)
			const rule = haystackRefToPlain(col.meta.ruleRef)
			const target = haystackRefToPlain(col.meta.targetRef)
			let valueNum
			let unit = 'h'
			if (dur && typeof dur === 'object' && dur._kind === 'number') {
				valueNum = parseFloat(String(dur.val))
				unit = dur.unit || 'h'
			} else {
				valueNum = coerceHaystackNumberVal(durRaw)
			}
			history.push({
				ts: tsVal,
				...(tz ? { tz } : {}),
				ruleId: rule.id,
				ruleName: rule.name,
				targetId: target.id,
				targetName: target.name,
				duration: { value: valueNum, unit },
			})
		}
	}
	return history
}

function skysparkExplainGridToFriendlyExplain(explainGrid) {
	if (!explainGrid || typeof explainGrid !== 'object') return []
	const rows = Array.isArray(explainGrid.rows) ? explainGrid.rows : []
	const out = []
	for (const row of rows) {
		if (!row || typeof row !== 'object') continue
		const spark = row.spark
		if (!spark || typeof spark !== 'object') continue
		const rule = haystackRefToPlain(spark.ruleRef)
		const target = haystackRefToPlain(spark.targetRef)
		const dateVal =
			spark.date && typeof spark.date === 'object' && spark.date.val != null
				? String(spark.date.val).slice(0, 10)
				: typeof spark.date === 'string'
					? spark.date.slice(0, 10)
					: null
		let durationHours = NaN
		if (spark.dur && spark.dur._kind === 'number' && spark.dur.val != null) {
			durationHours = coerceHaystackNumberVal(spark.dur.val)
		}
		out.push({
			ruleId: rule.id,
			ruleName: rule.name,
			targetId: target.id,
			targetName: target.name,
			date: dateVal,
			durationHours: Number.isFinite(durationHours) ? durationHours : null,
			timezone: typeof spark.tz === 'string' ? spark.tz : undefined,
			periods: spark.periods != null ? String(spark.periods) : undefined,
			help: typeof row.help === 'string' ? row.help : row.help ?? null,
			tuning: row.tuning && typeof row.tuning === 'object' ? { ...row.tuning } : {},
			points: Array.isArray(row.points) ? row.points.map((p) => haystackRefToPlain(p)) : [],
		})
	}
	return out
}

function combinedRuleSparkEvalToBmsAlertBackfill(topLevel) {
	const { hisGrid, explainGrid } = unwrapCombinedRuleSparkEval(topLevel)
	return {
		kind: 'bms_alert_backfill',
		version: 1,
		history: skysparkHisGridToFriendlyHistory(hisGrid),
		explain: skysparkExplainGridToFriendlyExplain(explainGrid),
	}
}

function haystackRowToFriendlyRecord(row) {
	if (!row || typeof row !== 'object') return {}
	const markers = []
	const out = {}
	for (const [k, v] of Object.entries(row)) {
		if (v && typeof v === 'object' && v._kind === 'marker') {
			markers.push(k)
			continue
		}
		out[k] = haystackValueToFriendlyEquipValue(v)
	}
	if (markers.length) out.haystackMarkers = markers
	return out
}

function haystackValueToFriendlyEquipValue(v, depth) {
	if (v == null) return v
	const d = depth == null ? 0 : depth
	if (d > 20) return null
	if (typeof v !== 'object') return v
	if (Array.isArray(v)) return v.map((x) => haystackValueToFriendlyEquipValue(x, d + 1))
	if (v._kind === 'ref') {
		return {
			id: v.val != null ? String(v.val) : null,
			name: v.dis != null ? String(v.dis) : '',
		}
	}
	if (v._kind === 'marker') return null
	if (v._kind === 'number') {
		const n = v.val
		if (v.unit != null) {
			return { value: typeof n === 'number' ? n : Number(n), unit: String(v.unit) }
		}
		return typeof n === 'number' ? n : Number(n)
	}
	if (v._kind === 'dateTime') {
		const o = { val: v.val != null ? String(v.val) : '' }
		if (v.tz != null) o.tz = String(v.tz)
		return o
	}
	if (v._kind === 'date') {
		return v.val != null ? String(v.val) : null
	}
	if (v._kind === 'coord') return v
	if (v._kind === 'grid') {
		return { _kind: 'grid', note: 'nested grid omitted from friendly export' }
	}
	const nested = {}
	for (const [k, val] of Object.entries(v)) {
		nested[k] = haystackValueToFriendlyEquipValue(val, d + 1)
	}
	return nested
}

function friendlyTransformPointsGrid(pointsGrid) {
	if (!pointsGrid || pointsGrid._kind !== 'grid' || !Array.isArray(pointsGrid.rows)) {
		return []
	}
	return pointsGrid.rows.map((pr) => haystackRowToFriendlyRecord(pr))
}

function skysparkEvalGridToBmsEquipmentPoints(raw) {
	if (!raw || typeof raw !== 'object') {
		return { kind: 'bms_equipment_points', version: 1, equipment: [] }
	}
	const rows = Array.isArray(raw.rows) ? raw.rows : []
	const equipment = rows.map((equipRow) => {
		const pointsGrid = equipRow && equipRow.points
		const { points: _drop, ...rest } = equipRow && typeof equipRow === 'object' ? equipRow : {}
		const equipmentRecord = haystackRowToFriendlyRecord(rest)
		equipmentRecord.points = friendlyTransformPointsGrid(pointsGrid)
		return equipmentRecord
	})
	return {
		kind: 'bms_equipment_points',
		version: 1,
		...(raw.meta ? { meta: raw.meta } : {}),
		equipment,
	}
}
