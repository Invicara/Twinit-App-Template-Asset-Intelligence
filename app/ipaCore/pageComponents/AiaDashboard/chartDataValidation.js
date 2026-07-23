/*
 * chartDataValidation.js
 *
 * Shared validation + normalization helpers for _chartData payloads emitted
 * by the chart and predictive agents. Used at three boundaries:
 *
 *   1. requestChartFromPrompt / requestPredictionFromWidget — reject sparse or
 *      malformed agent output before it reaches the dialog state.
 *   2. AiaDialog — block widget save when validation fails and surface the
 *      list of error reasons in the preview pane.
 *   3. WidgetChartRenderer — coerce legacy string values to numbers so saved
 *      widgets with stringified data still render lines instead of dot-only
 *      fragments.
 *
 * Single-source-of-truth: WidgetChartRenderer's previous `normalizeChartArrays`
 * helper has been moved here. Nulls inside dataset.data arrays are preserved
 * because they represent intentional gaps (predictive Historical/Predicted
 * series use null as the "no value at this index" marker).
 */

/**
 * One-time diagnostic. Captures the FIRST unknown object shape seen by
 * `coerceNumber` so we can verify the wrapper format from real READ data
 * (DevTools console: `[coerceNumber] first unknown wrapper shape`). After
 * one log, subsequent occurrences are silent so the console stays clean
 * during normal chart renders.
 */
let _coerceNumberLoggedUnknownShape = false
const _logUnknownWrapperOnce = (v) => {
  if (_coerceNumberLoggedUnknownShape) return
  if (typeof console === 'undefined') return
  try {
    _coerceNumberLoggedUnknownShape = true
    const keys = Object.keys(v).slice(0, 30)
    const sample = {}
    for (const k of keys) {
      const val = v[k]
      sample[k] = (val && typeof val === 'object') ? `<${typeof val}>` : val
    }
    console.log('[coerceNumber] first unknown wrapper shape (will not log again this session)', {
      keys,
      sample,
      constructor: v?.constructor?.name || '<no-constructor>',
      hasToNumber: typeof v.toNumber === 'function',
      hasValueOf: typeof v.valueOf === 'function',
    })
  } catch { /* never let logging break the render */ }
}

/**
 * Convert a value to a finite number when possible, otherwise return null.
 *
 *   - `null` / `undefined` / `''`        → null
 *   - finite number                      → itself
 *   - "21.5" / "  21.5  "                → 21.5
 *   - Properly-wrapped number objects    → unwrapped numeric value
 *
 * Why object handling exists:
 * The platform-api's DB round-trip wraps numeric telemetry values in a
 * Java-style Decimal128 shape: `{ negative, high, low, infinite, finite,
 * naN }`. WRITE sends plain numbers; for decimal (non-integer) values
 * MongoDB stores them as Decimal128 and the JSON deserializer hands back
 * the wrapper shape. Integer values typically round-trip cleanly because
 * they're stored as Int32, which is why bar charts of small counts work
 * but line charts of telemetry decimals do not.
 *
 * Empirically (and consistent with the previous author's note that
 * `low=1205` at scale `-1` corresponds to `120.5` kWh), the platform
 * exposes the wrapper such that:
 *   - `low`  = the unscaled coefficient (integer-valued)
 *   - `high` = the scale exponent (small int, typically -6..0)
 *   - actual value = (negative ? -1 : 1) * low * 10^high
 *
 * This is NOT the raw IEEE 754-2008 BID encoding (where high would be the
 * top 64 bits of a 128-bit packed encoding, far beyond JS Number
 * precision); the platform JSON-serializes the Decimal128 in a friendlier
 * form. We decode it directly in Strategy 4 below. If the wrapper
 * encountered ever drifts from this shape, the diagnostic
 * `[coerceNumber] first unknown wrapper shape` log will surface it.
 *
 * Strategies (in order):
 *   1. `Number(v)`            — invokes Symbol.toPrimitive / valueOf /
 *                                toString. Catches well-behaved wrappers.
 *   2. `v.toNumber()`         — long.js / bson Long / bignumber.js.
 *   3. `v.$numberDecimal`     — MongoDB Extended JSON Decimal128.
 *   4. `{ negative, high, low, infinite, finite, naN }` —
 *                                platform-api Decimal128 round-trip wrapper.
 *
 * Going forward, `widgetService` stringifies numeric chartData values on
 * WRITE so newly-saved widgets bypass Decimal128 entirely (the round-trip
 * becomes string → string and Strategy 0 / typeof === 'string' handles
 * it). Strategy 4 stays so previously-saved widgets can recover their
 * data on first render after this fix lands.
 *
 * @param {*} v
 * @returns {number|null}
 */
export const coerceNumber = (v) => {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const n = Number(v.trim())
    return Number.isFinite(n) ? n : null
  }
  if (typeof v === 'object') {
    const viaNumber = Number(v)
    if (Number.isFinite(viaNumber)) return viaNumber

    if (typeof v.toNumber === 'function') {
      try {
        const candidate = v.toNumber()
        if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
      } catch { /* fall through */ }
    }

    if (typeof v.$numberDecimal === 'string') {
      const n = Number(v.$numberDecimal.trim())
      if (Number.isFinite(n)) return n
    }

    // Strategy 4: platform-api Decimal128 round-trip wrapper.
    // Shape: `{ negative: bool, high: number, low: number, infinite: bool,
    //           finite: bool, naN: bool }`.
    //
    // Detect by the presence of all six boolean/number flag fields rather
    // than just two of them, so unrelated objects with a `high`/`low` pair
    // (e.g. zone-band thresholds) can't be mistaken for a wrapper.
    if (
      typeof v.negative === 'boolean' &&
      typeof v.infinite === 'boolean' &&
      typeof v.finite === 'boolean' &&
      typeof v.naN === 'boolean' &&
      typeof v.high === 'number' &&
      typeof v.low === 'number'
    ) {
      if (v.naN) return null
      if (v.infinite) return null // can't represent on a numeric axis
      const sign = v.negative ? -1 : 1
      const decoded = sign * v.low * Math.pow(10, v.high)
      if (Number.isFinite(decoded)) return decoded
    }

    _logUnknownWrapperOnce(v)
  }
  return null
}

/**
 * Count finite numeric values across all datasets in chartData. Counts via
 * `coerceNumber` so the result is the same on RAW (string/Decimal128
 * wrapper) data and NORMALIZED (plain number) data — this matters because
 * the AI Dashboard view passes RAW persisted widget data through
 * `isPredictable` to decide whether to show the "AI Predictive Analysis"
 * button, but the renderer passes the NORMALIZED version. Counting only
 * `typeof v === 'number'` would hide the button on every widget that was
 * persisted under the string-on-WRITE fix (i.e. all newly-saved line
 * charts), even though they render perfectly.
 *
 * Used as the shared threshold for both `isPredictable` and
 * `validateChartData` so the two cannot drift apart.
 *
 * @param {Object|null|undefined} chartData
 * @returns {number}
 */
export const getChartNumericPointCount = (chartData) => {
  if (!chartData?.datasets?.length) return 0
  let max = 0
  for (const ds of chartData.datasets) {
    if (!Array.isArray(ds?.data)) continue
    let count = 0
    for (const v of ds.data) {
      const n = coerceNumber(v)
      if (n !== null && Number.isFinite(n)) count++
    }
    if (count > max) max = count
  }
  return max
}

/**
 * Normalize _chartData (returns a new object). Coerces numeric strings to
 * numbers, aligns labels/dataset lengths to the shortest array, and preserves
 * metadata fields the renderer reads (zoneBand, isPrediction,
 * predictionStartIndex, barColors, groupMode, hideYAxis, etc.).
 *
 * Nulls inside dataset.data are preserved — they mark gaps (used by the
 * prediction Historical/Predicted overlap pattern).
 *
 * @param {Object|null|undefined} chartData
 * @returns {Object|null|undefined}
 */
export const normalizeChartData = (chartData) => {
  if (!chartData || typeof chartData !== 'object') return chartData
  if (!Array.isArray(chartData.datasets) || !Array.isArray(chartData.labels)) {
    return chartData
  }

  let minLen = chartData.labels.length
  for (const ds of chartData.datasets) {
    if (Array.isArray(ds?.data)) minLen = Math.min(minLen, ds.data.length)
  }

  const normalizedDatasets = chartData.datasets.map((ds) => {
    if (!ds || typeof ds !== 'object') return ds
    const data = Array.isArray(ds.data)
      ? ds.data.slice(0, minLen).map((v) => {
          if (v === null || v === undefined) return null
          return coerceNumber(v)
        })
      : []
    return { ...ds, data }
  })

  return {
    ...chartData,
    labels: chartData.labels.slice(0, minLen),
    datasets: normalizedDatasets,
  }
}

/**
 * Validate a chart payload against the dashboard quality rules.
 *
 * Returns { valid: boolean, errors: string[], normalized: Object|null }.
 *
 * Callers should persist `result.normalized` (not the raw agent output) so
 * downstream renderers see the coerced numeric form. When validation fails
 * the normalized form is still returned so the preview pane can show the
 * broken chart alongside the list of reasons.
 *
 * Options:
 *   requireLine — when true, type must be exactly "line" (used for
 *     time-series and predictive widgets where a scatter/bar return is
 *     not what the user prompted for).
 *   minPoints — minimum finite numeric points required in at least one
 *     dataset. Default 3 (matches isPredictable + the agent prompt rule).
 *
 * @param {Object|null|undefined} chartData
 * @param {{ requireLine?: boolean, minPoints?: number }} [opts]
 * @returns {{ valid: boolean, errors: string[], normalized: Object|null|undefined }}
 */
export const validateChartData = (chartData, opts = {}) => {
  const { requireLine = false, minPoints = 3 } = opts
  const errors = []

  if (!chartData || typeof chartData !== 'object') {
    return { valid: false, errors: ['Chart data is missing or not an object.'], normalized: null }
  }

  const normalized = normalizeChartData(chartData)

  if (!Array.isArray(normalized.labels) || normalized.labels.length === 0) {
    errors.push('Chart has no labels.')
  }
  if (!Array.isArray(normalized.datasets) || normalized.datasets.length === 0) {
    errors.push('Chart has no datasets.')
  }

  const type = (normalized.type || '').toLowerCase()
  if (requireLine && type !== 'line') {
    errors.push(`Expected a line chart but received "${type || 'unknown'}".`)
  }

  if (Array.isArray(normalized.labels) && Array.isArray(normalized.datasets)) {
    const labelLen = normalized.labels.length
    for (const ds of normalized.datasets) {
      if (!Array.isArray(ds?.data)) continue
      if (ds.data.length !== labelLen) {
        errors.push(`Dataset "${ds.label || 'unnamed'}" has ${ds.data.length} values but there are ${labelLen} labels.`)
      }
    }
  }

  const numericPoints = getChartNumericPointCount(normalized)
  if (numericPoints < minPoints) {
    errors.push(`Only ${numericPoints} numeric data point${numericPoints === 1 ? '' : 's'} found; need at least ${minPoints}.`)
  }

  return { valid: errors.length === 0, errors, normalized }
}

/**
 * Backwards-compatible alias for the renamed normalizeChartArrays helper that
 * previously lived in WidgetChartRenderer. New code should call
 * normalizeChartData directly.
 */
export const normalizeChartArrays = normalizeChartData
