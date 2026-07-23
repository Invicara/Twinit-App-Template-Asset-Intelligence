/*
 * 07-chartToolsScripts.mjs
 *
 * Twinit Item Service script that exposes six deterministic chart-data tools
 * for AI agents to call via MCP (Model Context Protocol). The chart agents
 * (chart_telemetry_agent, chart_general_agent, chart_skyspark_agent,
 * predictive_analytics_agent) call these tools instead of authoring chart
 * data in their LLM responses, eliminating an entire class of "agent did the
 * math wrong" bugs.
 *
 * UPLOAD INSTRUCTIONS:
 *   1. Upload this file via the Twinit IDE as a project script.
 *   2. Set its `_userType` to `chart_tools_scripts` (referenced by the MCP
 *      tool definitions in 04-setupAITeams.mjs).
 *   3. Run `setupAITeams.createChartMcpTools` to register the MCP tool
 *      wrappers that point at these script methods.
 *   4. Run `setupAITeams.setupAll` (or re-run it) to refresh the agents
 *      with their new `_tools` lists.
 *
 * METHODS:
 *   - getTelemetrySeriesForChart        BMS demo telemetry → labels + series
 *   - getSkySparkTelemetrySeriesForChart Live SkySpark telemetry → labels + series
 *   - aggregateItemsForChart            Categorical aggregation (bar/pie/donut/funnel)
 *   - crossReferenceItemsForChart       Scatter / radar
 *   - buildChartSpec                    Typed chart constructor + validator
 *   - runForecast                       Pure-JS time-series forecasting
 *
 * All methods return { ok, data, error } envelopes so the agent can
 * surface errors to the user without crashing the conversation.
 */

// ════════════════════════════════════════════════════════════════════════
// FORECAST LIBRARY (pure JS, internal)
// ════════════════════════════════════════════════════════════════════════

/** Sample mean of a numeric array. */
function mean(values) {
  if (!values || values.length === 0) return 0
  var sum = 0
  for (var i = 0; i < values.length; i++) sum += values[i]
  return sum / values.length
}

/** Sample standard deviation. Returns 0 for length<2. */
function stddev(values) {
  if (!values || values.length < 2) return 0
  var m = mean(values)
  var ss = 0
  for (var i = 0; i < values.length; i++) {
    var d = values[i] - m
    ss += d * d
  }
  return Math.sqrt(ss / (values.length - 1))
}

/**
 * Autocorrelation at lag k. Used to detect seasonality.
 * @param {number[]} values
 * @param {number} k - lag
 * @returns {number} correlation coefficient in [-1, 1]
 */
function autocorrelation(values, k) {
  if (!values || values.length <= k + 1) return 0
  var m = mean(values)
  var num = 0
  var den = 0
  for (var i = 0; i < values.length; i++) {
    var d = values[i] - m
    den += d * d
    if (i + k < values.length) {
      num += (values[i] - m) * (values[i + k] - m)
    }
  }
  return den === 0 ? 0 : num / den
}

/**
 * Detects whether the series has meaningful seasonality at any candidate
 * period. Returns the strongest period >= 2 with autocorrelation above
 * threshold, or null if none found.
 * @param {number[]} values
 * @param {number[]} candidates - e.g. [7, 24] for daily-data weekly cycles
 * @param {number} threshold - default 0.3
 * @returns {number|null}
 */
function detectSeasonality(values, candidates, threshold) {
  threshold = threshold || 0.3
  if (!values || values.length < 14) return null
  var best = null
  var bestCorr = threshold
  for (var i = 0; i < candidates.length; i++) {
    var p = candidates[i]
    if (values.length < p * 2) continue
    var corr = autocorrelation(values, p)
    if (corr > bestCorr) {
      bestCorr = corr
      best = p
    }
  }
  return best
}

/**
 * Ordinary least-squares linear regression on values vs. their indices.
 * Returns { slope, intercept, fitted, residualStd }.
 * @param {number[]} values
 */
function linearRegression(values) {
  var n = values.length
  if (n < 2) return { slope: 0, intercept: values[0] || 0, fitted: values.slice(), residualStd: 0 }
  var sumX = 0, sumY = 0, sumXY = 0, sumXX = 0
  for (var i = 0; i < n; i++) {
    sumX += i
    sumY += values[i]
    sumXY += i * values[i]
    sumXX += i * i
  }
  var meanX = sumX / n
  var meanY = sumY / n
  var denom = sumXX - n * meanX * meanX
  var slope = denom === 0 ? 0 : (sumXY - n * meanX * meanY) / denom
  var intercept = meanY - slope * meanX
  var fitted = []
  for (var j = 0; j < n; j++) fitted.push(intercept + slope * j)
  var residuals = []
  for (var k = 0; k < n; k++) residuals.push(values[k] - fitted[k])
  return { slope: slope, intercept: intercept, fitted: fitted, residualStd: stddev(residuals) }
}

/**
 * Linear forecast — extrapolates the regression line for `horizon` steps.
 * @returns {{ predicted: number[], fitted: number[], residualStd: number, algorithm: string }}
 */
function linearForecast(values, horizon) {
  var lr = linearRegression(values)
  var predicted = []
  for (var i = 0; i < horizon; i++) {
    predicted.push(lr.intercept + lr.slope * (values.length + i))
  }
  return { predicted: predicted, fitted: lr.fitted, residualStd: lr.residualStd, algorithm: 'linear' }
}

/**
 * Holt's method: double exponential smoothing (level + trend, no seasonality).
 * Suitable for short-medium horizons on data with a trend but no clear cycle.
 * @param {number[]} values
 * @param {number} horizon
 * @param {number} alpha - level smoothing (0..1), default 0.3
 * @param {number} beta - trend smoothing (0..1), default 0.1
 */
function holtsForecast(values, horizon, alpha, beta) {
  alpha = alpha == null ? 0.3 : alpha
  beta = beta == null ? 0.1 : beta
  if (values.length < 2) return linearForecast(values, horizon)
  var level = values[0]
  var trend = values[1] - values[0]
  var fitted = [level]
  for (var i = 1; i < values.length; i++) {
    var prevLevel = level
    level = alpha * values[i] + (1 - alpha) * (level + trend)
    trend = beta * (level - prevLevel) + (1 - beta) * trend
    fitted.push(level + trend)
  }
  var predicted = []
  for (var h = 1; h <= horizon; h++) predicted.push(level + h * trend)
  var residuals = []
  for (var k = 1; k < values.length; k++) residuals.push(values[k] - fitted[k - 1])
  return { predicted: predicted, fitted: fitted, residualStd: stddev(residuals), algorithm: 'exponential_smoothing' }
}

/**
 * Holt-Winters triple exponential smoothing — level + trend + seasonal.
 * Best for >= 2 full seasonal periods of data.
 * @param {number[]} values
 * @param {number} horizon
 * @param {number} period - seasonal period length (e.g. 7 for weekly)
 * @param {number} alpha - level smoothing, default 0.3
 * @param {number} beta - trend smoothing, default 0.1
 * @param {number} gamma - seasonal smoothing, default 0.3
 */
function holtWintersForecast(values, horizon, period, alpha, beta, gamma) {
  alpha = alpha == null ? 0.3 : alpha
  beta = beta == null ? 0.1 : beta
  gamma = gamma == null ? 0.3 : gamma
  if (values.length < period * 2) return holtsForecast(values, horizon, alpha, beta)

  // Initial level: mean of first period.
  var level = mean(values.slice(0, period))
  // Initial trend: mean step across the first two periods.
  var trend = 0
  for (var t = 0; t < period; t++) trend += (values[t + period] - values[t]) / period
  trend = trend / period
  // Initial seasonals: deviation of each position from initial level (additive).
  var seasonals = []
  for (var s = 0; s < period; s++) seasonals.push(values[s] - level)

  var fitted = [level + seasonals[0]]
  for (var i = 1; i < values.length; i++) {
    var seasonIdx = i % period
    var prevLevel = level
    level = alpha * (values[i] - seasonals[seasonIdx]) + (1 - alpha) * (level + trend)
    trend = beta * (level - prevLevel) + (1 - beta) * trend
    seasonals[seasonIdx] = gamma * (values[i] - level) + (1 - gamma) * seasonals[seasonIdx]
    fitted.push(level + trend + seasonals[(i + 1) % period])
  }

  var predicted = []
  for (var h = 1; h <= horizon; h++) {
    predicted.push(level + h * trend + seasonals[(values.length + h - 1) % period])
  }
  var residuals = []
  for (var k = 1; k < values.length; k++) residuals.push(values[k] - fitted[k - 1])
  return { predicted: predicted, fitted: fitted, residualStd: stddev(residuals), algorithm: 'holt_winters', period: period }
}

/**
 * Auto-selects a forecasting algorithm based on data shape:
 *   - >= 14 points and detectable weekly seasonality → Holt-Winters
 *   - >= 10 points → Holt's exponential smoothing
 *   - else → linear regression
 * @param {number[]} values
 * @param {number} horizon
 */
function autoForecast(values, horizon) {
  var seasonalPeriod = detectSeasonality(values, [7, 12, 24], 0.3)
  if (seasonalPeriod && values.length >= seasonalPeriod * 2) {
    return holtWintersForecast(values, horizon, seasonalPeriod)
  }
  if (values.length >= 10) return holtsForecast(values, horizon)
  return linearForecast(values, horizon)
}

/**
 * Computes Gaussian-approximation upper / lower bounds. The interval widens
 * with horizon (~sqrt growth) to reflect compounding uncertainty.
 * @param {number[]} predicted
 * @param {number} residualStd
 * @param {number} confidence - default 0.95
 * @returns {{ upper: number[], lower: number[] }}
 */
function gaussianBounds(predicted, residualStd, confidence) {
  var z = (confidence || 0.95) >= 0.99 ? 2.576 : (confidence >= 0.95 ? 1.96 : 1.645)
  var upper = []
  var lower = []
  for (var i = 0; i < predicted.length; i++) {
    var widening = Math.sqrt(i + 1)
    var margin = z * residualStd * widening
    upper.push(predicted[i] + margin)
    lower.push(predicted[i] - margin)
  }
  return { upper: upper, lower: lower }
}

// ════════════════════════════════════════════════════════════════════════
// DATE / AGGREGATION HELPERS (pure JS, internal)
// ════════════════════════════════════════════════════════════════════════

/** Returns ISO date string YYYY-MM-DD for a Date or ISO string. */
function dayKey(tsOrDate) {
  var d = typeof tsOrDate === 'string' ? new Date(tsOrDate) : tsOrDate
  if (!d || isNaN(d.getTime())) return null
  return d.toISOString().slice(0, 10)
}

/** Returns ISO hour bucket YYYY-MM-DDTHH:00:00Z for a Date or ISO string. */
function hourKey(tsOrDate) {
  var d = typeof tsOrDate === 'string' ? new Date(tsOrDate) : tsOrDate
  if (!d || isNaN(d.getTime())) return null
  var iso = d.toISOString()
  return iso.slice(0, 13) + ':00:00Z'
}

/** Aggregates an array of readings { _ts, val } into bucketed values. */
function bucketReadings(readings, bucketKeyFn, aggType) {
  var buckets = {}
  for (var i = 0; i < readings.length; i++) {
    var r = readings[i]
    var v = typeof r.val === 'number' ? r.val : Number(r.val)
    if (!isFinite(v)) continue
    var k = bucketKeyFn(r._ts)
    if (!k) continue
    if (!buckets[k]) buckets[k] = []
    buckets[k].push(v)
  }
  var keys = Object.keys(buckets).sort()
  var labels = []
  var data = []
  for (var j = 0; j < keys.length; j++) {
    labels.push(keys[j])
    var arr = buckets[keys[j]]
    var v2
    if (aggType === 'daily_sum' || aggType === 'sum') v2 = arr.reduce(function (a, b) { return a + b }, 0)
    else if (aggType === 'daily_min' || aggType === 'min') v2 = Math.min.apply(null, arr)
    else if (aggType === 'daily_max' || aggType === 'max') v2 = Math.max.apply(null, arr)
    else v2 = arr.reduce(function (a, b) { return a + b }, 0) / arr.length // mean default
    data.push(Math.round(v2 * 100) / 100)
  }
  return { labels: labels, data: data }
}

/**
 * Filters readings to the half-open `[now - days, now]` window. The upper
 * bound is essential: the BMS seed generator now writes a forward-dated
 * runway (~12 months) so the rolling chart window stays populated for a
 * year without reseeding, and that runway must be REVEALED only as real
 * time reaches each row. Without `t <= now` here, "last 7 days" would
 * surface the entire seeded future. Safe no-op for real SkySpark data
 * (never future-dated). Acts as a correctness backstop for the
 * server-side `_ts` range filter the tool bodies attach to their queries.
 */
function filterByWindow(readings, days) {
  var nowMs = Date.now()
  var cutoff = nowMs - days * 86400000
  return readings.filter(function (r) {
    var t = new Date(r._ts).getTime()
    return isFinite(t) && t >= cutoff && t <= nowMs
  })
}

/** Aligns multiple per-sensor series onto a common label axis (union of dates). */
function alignSeries(perSensorBuckets) {
  var labelSet = {}
  for (var i = 0; i < perSensorBuckets.length; i++) {
    var lbls = perSensorBuckets[i].labels
    for (var j = 0; j < lbls.length; j++) labelSet[lbls[j]] = true
  }
  var labels = Object.keys(labelSet).sort()
  var aligned = perSensorBuckets.map(function (b) {
    var idx = {}
    for (var k = 0; k < b.labels.length; k++) idx[b.labels[k]] = b.data[k]
    return labels.map(function (lbl) {
      return idx[lbl] != null ? idx[lbl] : null
    })
  })
  return { labels: labels, aligned: aligned }
}

/** Standardises `ok / data / error` envelope so callers don't crash on script errors. */
function ok(data) { return { ok: true, data: data } }
function err(message, details) { return { ok: false, error: message, details: details || null } }

// PAGINATION NOTES:
// `IafItemSvc.getRelatedReadingItems` is paginated server-side. Passing a
// large `_pageSize` does NOT bypass the cap — the platform silently returns
// only the first page and (per app/services/bmsEquipmentData.js) "server may
// cap lower". Rows are returned **oldest-first** for telemetry collections,
// so a single-page call against a sensor with a long history (e.g. 90-day
// electricity meters) returns the OLDEST rows, all of which fall outside a
// short rolling window like "last 30 days". The two telemetry tool bodies
// below paginate the same query with explicit `_offset` until the platform
// returns less than a full page (or we hit safety caps), matching the
// canonical pattern in `app/services/bmsEquipmentData.js`.
//
// The pagination loop is INLINED inside each tool rather than factored into
// a shared top-level helper because earlier attempts to add either a
// `function fetchAll...` declaration or a `const fetchAll... = async ...`
// expression broke the Twinit VS Code extension's parser
// ("twinit-dev.twinitscript.run: Cannot read properties of undefined").
// Two copies of ~20 lines is the safer trade-off.

/**
 * Wraps an exception thrown anywhere in a tool body into the same `{ ok: false,
 * error, details }` envelope the rest of the script returns. Without this the
 * raw exception propagates to the MCP framework which then surfaces it to the
 * LLM as a generic "tool execution failed" / "syntax error" string. The LLM
 * paraphrases that as something unhelpful in the user-facing explanation
 * (typically the literal phrase "the tool returned a syntax error"). Catching
 * the exception ourselves means the agent receives the ACTUAL JS error
 * message + stack, which is what the user needs to debug a misuse.
 *
 * The wrapper preserves the original return value when nothing throws, so
 * existing call sites that already return `err(...)` envelopes are unaffected.
 */
function caught(toolName, e) {
  var message = (e && e.message) ? e.message : String(e)
  var stack = (e && e.stack) ? String(e.stack).split('\n').slice(0, 6).join('\n') : null
  return err(toolName + ' threw: ' + message, { name: e && e.name, stack: stack })
}

// ════════════════════════════════════════════════════════════════════════
// TOOL IMPLEMENTATIONS
//
// Each tool is exposed as a TOP-LEVEL async function so the Twinit script
// worker can locate it by `_scriptName` when invoked via MCP. The platform
// docs are explicit about this:
//
//   "Do not export functions. Instead use the `function` keyword for
//    functions you want to export."
//   — https://twinit.dev/docs/concepts/back-end-services/script-engine/script-limitations
//
// Wrapping these as methods of an `export default { ... }` object literal
// works for the IDE script runner (because it can resolve the default
// export through `await import('...')`) but FAILS when the MCP tool
// wrapper hands `_scriptName: 'getTelemetrySeriesForChart'` to the script
// worker — the worker looks for a top-level named function with that
// name and returns a parse / "syntax" error when none is found.
//
// The aggregated `chartToolsScripts` object at the bottom of the file is
// kept only so `05-testAITeams.mjs` (`testBuildChartSpecValidation`,
// `testRunForecastBranches`) can still call the methods directly.
// ════════════════════════════════════════════════════════════════════════

/**
 * GetTelemetrySeriesForChart
   *
   * Returns a time-aligned series for one or more BMS demo sensors over a
   * date window, with deterministic aggregation. The chart agent calls this
   * instead of pulling raw readings into the LLM context.
   *
   * INPUT:
   *   {
   *     sensorIds?: string[]    // _sourceId values, e.g. ["CO2-NW-MR1"]
   *     days: number            // window size from now (required)
   *     aggregation?: string    // 'daily_mean' (default) | 'daily_sum' | 'daily_min' | 'daily_max' | 'hourly'
   *     spaceName?: string      // optional: resolve sensorIds from a space (substring match on name)
   *     sensorType?: string     // optional: filter sensors by measurementType (temperature, co2, ...)
   *   }
   *
   * OUTPUT (envelope):
   *   { ok: true, data: { labels, series: [{ id, label, unit, data }], aggregation, sourceCount, type: 'line' } }
   */
async function getTelemetrySeriesForChart(input, libraries, ctx) {
  try {
    const { IafItemSvc } = libraries.PlatformApi
    var days = Number(input && input.days)
    if (!isFinite(days) || days <= 0) return err('"days" is required and must be a positive number')
    var aggregation = (input && input.aggregation) || 'daily_mean'
    var bucketFn = aggregation === 'hourly' ? hourKey : dayKey

    // Resolve the sensor collection.
    var sensorCollList = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_sensor_points_coll' } }, ctx))._list
    if (!sensorCollList || !sensorCollList.length) return err('bms_sensor_points_coll not found')
    var sensorColl = sensorCollList[0]

    // Determine which sensors to query.
    var allSensors = (await IafItemSvc.getRelatedItems(sensorColl._userItemId, { query: {} }, ctx))._list || []
    var sensors = allSensors
    if (input.sensorIds && input.sensorIds.length) {
      var idSet = {}
      for (var s = 0; s < input.sensorIds.length; s++) idSet[input.sensorIds[s]] = true
      sensors = sensors.filter(function (sn) { return idSet[sn._sourceId] })
    }
    if (input.sensorType) {
      var typeRe = new RegExp(input.sensorType, 'i')
      sensors = sensors.filter(function (sn) { return typeRe.test(sn.measurementType || '') })
    }
    if (input.spaceName) {
      // Resolve via space → sensor relation.
      var spaceColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_spaces_coll' } }, ctx))._list[0]
      if (spaceColl) {
        var spaces = (await IafItemSvc.getRelatedItems(spaceColl._userItemId, { query: {} }, ctx))._list || []
        var nameRe = new RegExp(input.spaceName, 'i')
        var matchedSpaces = spaces.filter(function (sp) { return nameRe.test(sp.name || '') })
        var spaceSensors = []
        for (var sp = 0; sp < matchedSpaces.length; sp++) {
          var rel = (await IafItemSvc.getRelatedItems(matchedSpaces[sp]._id, { query: {} }, ctx))._list || []
          spaceSensors = spaceSensors.concat(rel)
        }
        var spaceSensorSourceIds = {}
        for (var ss = 0; ss < spaceSensors.length; ss++) spaceSensorSourceIds[spaceSensors[ss]._sourceId] = true
        sensors = sensors.filter(function (sn) { return spaceSensorSourceIds[sn._sourceId] })
      }
    }

    // Per-sensor diagnostic so the agent's explanation can tell a user
    // EXACTLY which sensors / spaces / types exist when their filter
    // doesn't match. The previous `no sensors matched` error gave the
    // agent only the input filters — useless for self-correcting because
    // the agent didn't know what was actually in the seed.
    var availableSensorIds = allSensors.map(function (s) { return s._sourceId }).filter(Boolean)
    var availableTypes = (function () {
      var set = {}
      for (var aT = 0; aT < allSensors.length; aT++) {
        if (allSensors[aT].measurementType) set[allSensors[aT].measurementType] = true
      }
      return Object.keys(set)
    })()

    if (!sensors.length) {
      return err('no sensors matched the given filters', {
        sensorIds: input.sensorIds,
        sensorType: input.sensorType,
        spaceName: input.spaceName,
        availableSensorIds: availableSensorIds,
        availableTypes: availableTypes,
        hint: 'Re-pick from availableSensorIds (exact match) or availableTypes (lowercase strings).',
      })
    }

    // Fetch readings per sensor and bucket.
    // Readings are fetched by passing the TELEMETRY COLLECTION's _userItemId as
    // the parent scope to getRelatedReadingItems and filtering to this specific
    // sensor via a `$or` query against the three id fields the platform may use
    // on `_tsMetadata`. The fetch is paginated inline (see PAGINATION NOTES
    // earlier in this file for why a shared helper was reverted).
    var perSensor = []
    var READING_PAGE_SIZE = 500
    var MAX_READING_FETCH_PAGES = 250
    var MAX_READING_FETCH_ROWS = 50000
    for (var i = 0; i < sensors.length; i++) {
      var sensor = sensors[i]
      var readings = []
      var fetchPages = 0
      var sourceId = sensor._sourceId != null ? String(sensor._sourceId).trim() : ''
      try {
        // Server-side `_ts` range so each read fetches only the requested
        // window regardless of how wide the stored runway is. The BMS seed
        // generator writes ~90 days back + ~365 days forward; without this
        // range filter every query would pull the whole runway per sensor
        // before filterByWindow trims it client-side. filterByWindow is
        // retained as a correctness backstop in case the platform ignores
        // the `_ts` filter for telemetry reads.
        var cutoffIso = new Date(Date.now() - days * 86400000).toISOString()
        var nowIso = new Date().toISOString()
        var perSensorQuery = {
          $and: [
            { $or: [
              { '_tsMetadata._sourceId': sourceId },
              { '_tsMetadata._telItemId': sourceId },
              { '_tsMetadata.pointId': sourceId },
            ] },
            { _ts: { $gte: cutoffIso, $lte: nowIso } },
          ],
        }
        var offset = 0
        for (;;) {
          if (fetchPages >= MAX_READING_FETCH_PAGES) break
          if (readings.length >= MAX_READING_FETCH_ROWS) break
          var pageResp = await IafItemSvc.getRelatedReadingItems(
            sensorColl._userItemId,
            { query: perSensorQuery },
            ctx,
            { page: { _pageSize: READING_PAGE_SIZE, _offset: offset } }
          )
          var pageList = (pageResp && pageResp._list) || []
          if (!pageList.length) break
          readings = readings.concat(pageList)
          offset += pageList.length
          fetchPages += 1
          if (pageList.length < READING_PAGE_SIZE) break
        }
      } catch (e) {
        return err('failed to fetch readings for sensor ' + sensor._sourceId, { reason: e.message || String(e) })
      }
      var windowed = filterByWindow(readings, days)
      var bucketed = bucketReadings(windowed, bucketFn, aggregation)
      perSensor.push({
        id: sensor._sourceId,
        label: sensor._sourceId + (sensor.measurementType ? ' (' + sensor.measurementType + ')' : ''),
        unit: sensor.unit || '',
        labels: bucketed.labels,
        data: bucketed.data,
        rawReadingCount: readings.length,
        fetchPages: fetchPages,
        sourceCount: windowed.length,
      })
    }

    // Align across sensors.
    var aligned = alignSeries(perSensor)
    var series = perSensor.map(function (s, idx) {
      return { id: s.id, label: s.label, unit: s.unit, data: aligned.aligned[idx] }
    })
    var totalSourceCount = perSensor.reduce(function (a, s) { return a + s.sourceCount }, 0)

    // If we matched sensors but every series came back empty, surface the
    // counts so the agent's explanation can distinguish "wrong sensor" from
    // "wrong time window" from "no data in DB at all". Without this hint the
    // agent paraphrases an empty `series` as a generic "no data available"
    // and the user has no way to tell which knob to turn.
    if (totalSourceCount === 0) {
      return err('sensors matched but returned 0 readings in the requested window', {
        sensorIds: input.sensorIds,
        sensorType: input.sensorType,
        spaceName: input.spaceName,
        days: days,
        perSensor: perSensor.map(function (s) {
          return { id: s.id, rawReadingCount: s.rawReadingCount, windowedCount: s.sourceCount }
        }),
        availableSensorIds: availableSensorIds,
        hint: 'If every rawReadingCount is 0, the seed never wrote readings for these sensor IDs (re-run seedBMSData.runAll). If rawReadingCount > 0 but windowedCount = 0, the readings exist but fall outside the requested days window — try a longer `days` value.',
      })
    }

    return ok({
      type: 'line',
      labels: aligned.labels,
      series: series,
      aggregation: aggregation,
      sourceCount: totalSourceCount,
    })
  } catch (e) {
    return caught('getTelemetrySeriesForChart', e)
  }
}

/**
 * GetSkySparkTelemetrySeriesForChart
   *
   * Same contract as getTelemetrySeriesForChart but queries the live
   * SkySpark-backed collections (bms_points_coll for points,
   * iaf_telemetry_timeseries for readings).
   *
   * INPUT:
   *   {
   *     pointIds?: string[]    // _sourceId values from bms_points_coll
   *     days: number
   *     aggregation?: string
   *     equipName?: string     // optional substring match on equipment navName
   *   }
   *
   * OUTPUT: same envelope shape as getTelemetrySeriesForChart.
   */
async function getSkySparkTelemetrySeriesForChart(input, libraries, ctx) {
  try {
    const { IafItemSvc } = libraries.PlatformApi
    var days = Number(input && input.days)
    if (!isFinite(days) || days <= 0) return err('"days" is required and must be a positive number')
    var aggregation = (input && input.aggregation) || 'daily_mean'
    var bucketFn = aggregation === 'hourly' ? hourKey : dayKey

    var pointsCollList = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'iaf_telemetry_timeseries' } }, ctx))._list
    if (!pointsCollList || !pointsCollList.length) return err('iaf_telemetry_timeseries collection not found — run setupTelemetryDatasource first')
    var pointsColl = pointsCollList[0]

    var allPoints = (await IafItemSvc.getRelatedItems(pointsColl._userItemId, { query: {} }, ctx))._list || []
    var points = allPoints
    if (input.pointIds && input.pointIds.length) {
      var idSet = {}
      for (var s = 0; s < input.pointIds.length; s++) idSet[input.pointIds[s]] = true
      points = points.filter(function (p) { return idSet[p._sourceId] || idSet[p.name] })
    }
    if (input.equipName) {
      var equipColl = (await IafItemSvc.getNamedUserItems({ query: { _userType: 'bms_equip_coll' } }, ctx))._list[0]
      if (equipColl) {
        var equips = (await IafItemSvc.getRelatedItems(equipColl._userItemId, { query: {} }, ctx))._list || []
        var nameRe = new RegExp(input.equipName, 'i')
        var matchedEquipIds = {}
        for (var e = 0; e < equips.length; e++) {
          if (nameRe.test(equips[e].navName || '') || nameRe.test(equips[e].name || '')) {
            matchedEquipIds[equips[e]._id] = true
          }
        }
        points = points.filter(function (p) { return matchedEquipIds[p._equipmentId] })
      }
    }

    if (!points.length) return err('no SkySpark points matched the given filters', { pointIds: input.pointIds, equipName: input.equipName })

    // Paginated per-point fetch — same rationale as getTelemetrySeriesForChart.
    // SkySpark points live in iaf_telemetry_timeseries and readings are tagged
    // via `_tsMetadata._sourceId` / `_telItemId` / `pointId`. The pagination
    // loop is inlined (see PAGINATION NOTES earlier in this file).
    var perPoint = []
    var READING_PAGE_SIZE_SS = 500
    var MAX_READING_FETCH_PAGES_SS = 250
    var MAX_READING_FETCH_ROWS_SS = 50000
    for (var i = 0; i < points.length; i++) {
      var pt = points[i]
      var readings = []
      var fetchPages = 0
      var pointKey = (pt._sourceId != null && String(pt._sourceId).trim())
        || (pt.name != null && String(pt.name).trim())
        || ''
      try {
        // Same server-side `_ts` range as getTelemetrySeriesForChart. For
        // real SkySpark data this is a pure efficiency win (no future rows
        // exist), and it keeps the two telemetry tools' query shapes
        // consistent so a future seed-driven SkySpark test gets the same
        // freshness semantics for free.
        var cutoffIso = new Date(Date.now() - days * 86400000).toISOString()
        var nowIso = new Date().toISOString()
        var perPointQuery = {
          $and: [
            { $or: [
              { '_tsMetadata._sourceId': pointKey },
              { '_tsMetadata._telItemId': pointKey },
              { '_tsMetadata.pointId': pointKey },
            ] },
            { _ts: { $gte: cutoffIso, $lte: nowIso } },
          ],
        }
        var offset = 0
        for (;;) {
          if (fetchPages >= MAX_READING_FETCH_PAGES_SS) break
          if (readings.length >= MAX_READING_FETCH_ROWS_SS) break
          var pageResp = await IafItemSvc.getRelatedReadingItems(
            pointsColl._userItemId,
            { query: perPointQuery },
            ctx,
            { page: { _pageSize: READING_PAGE_SIZE_SS, _offset: offset } }
          )
          var pageList = (pageResp && pageResp._list) || []
          if (!pageList.length) break
          readings = readings.concat(pageList)
          offset += pageList.length
          fetchPages += 1
          if (pageList.length < READING_PAGE_SIZE_SS) break
        }
      } catch (e) {
        return err('failed to fetch readings for SkySpark point ' + (pt._sourceId || pt.name), { reason: e.message || String(e) })
      }
      var windowed = filterByWindow(readings, days)
      var bucketed = bucketReadings(windowed, bucketFn, aggregation)
      perPoint.push({
        id: pt._sourceId || pt.name,
        label: (pt._sourceId || pt.name) + (pt.unit ? ' (' + pt.unit + ')' : ''),
        unit: pt.unit || '',
        labels: bucketed.labels,
        data: bucketed.data,
        rawReadingCount: readings.length,
        fetchPages: fetchPages,
        sourceCount: windowed.length,
      })
    }

    var aligned = alignSeries(perPoint)
    var series = perPoint.map(function (s, idx) {
      return { id: s.id, label: s.label, unit: s.unit, data: aligned.aligned[idx] }
    })
    var totalSourceCount = perPoint.reduce(function (a, s) { return a + s.sourceCount }, 0)

    return ok({
      type: 'line',
      labels: aligned.labels,
      series: series,
      aggregation: aggregation,
      sourceCount: totalSourceCount,
    })
  } catch (e) {
    return caught('getSkySparkTelemetrySeriesForChart', e)
  }
}

/**
 * AggregateItemsForChart
   *
   * Categorical aggregation across any NamedUserCollection. Used for
   * bar / pie / donut / funnel charts.
   *
   * INPUT:
   *   {
   *     collection: string       // _userType of the collection
   *     groupBy: string          // field name to group by
   *     filters?: object         // Mongo-style query forwarded to getRelatedItems
   *     agg?: string             // 'count' (default) | 'sum' | 'avg' | 'min' | 'max'
   *     valueField?: string      // required for non-count aggregations
   *     sortBy?: string          // 'label_asc' (default) | 'label_desc' | 'value_asc' | 'value_desc'
   *     limit?: number           // optional max categories
   *   }
   *
   * OUTPUT:
   *   { ok: true, data: { labels, values, total } }
   */
async function aggregateItemsForChart(input, libraries, ctx) {
  try {
    const { IafItemSvc } = libraries.PlatformApi
    if (!input || !input.collection) return err('"collection" is required')
    if (!input.groupBy) return err('"groupBy" is required')
    var agg = input.agg || 'count'
    if (agg !== 'count' && !input.valueField) return err('"valueField" is required when agg is not "count"')

    var collList = (await IafItemSvc.getNamedUserItems({ query: { _userType: input.collection } }, ctx))._list
    if (!collList || !collList.length) return err('collection not found: ' + input.collection)
    var coll = collList[0]
    var query = input.filters || {}
    var resp = await IafItemSvc.getRelatedItems(coll._userItemId, { query: query }, ctx, { page: { _pageSize: 5000 } })
    var items = (resp && resp._list) || []

    // Group.
    var buckets = {}
    for (var i = 0; i < items.length; i++) {
      var it = items[i]
      var key = it[input.groupBy]
      if (key == null) continue
      var keyStr = String(key)
      if (!buckets[keyStr]) buckets[keyStr] = []
      if (agg === 'count') {
        buckets[keyStr].push(1)
      } else {
        var v = Number(it[input.valueField])
        if (isFinite(v)) buckets[keyStr].push(v)
      }
    }

    // Aggregate.
    var pairs = []
    var keys = Object.keys(buckets)
    for (var k = 0; k < keys.length; k++) {
      var arr = buckets[keys[k]]
      if (!arr.length) continue
      var v2
      if (agg === 'count' || agg === 'sum') v2 = arr.reduce(function (a, b) { return a + b }, 0)
      else if (agg === 'min') v2 = Math.min.apply(null, arr)
      else if (agg === 'max') v2 = Math.max.apply(null, arr)
      else v2 = arr.reduce(function (a, b) { return a + b }, 0) / arr.length
      pairs.push({ label: keys[k], value: Math.round(v2 * 100) / 100 })
    }

    // Sort.
    var sortBy = input.sortBy || 'label_asc'
    pairs.sort(function (a, b) {
      if (sortBy === 'label_desc') return a.label < b.label ? 1 : -1
      if (sortBy === 'value_asc') return a.value - b.value
      if (sortBy === 'value_desc') return b.value - a.value
      return a.label < b.label ? -1 : 1 // label_asc default
    })

    // Limit.
    if (input.limit && pairs.length > input.limit) pairs = pairs.slice(0, input.limit)

    var total = 0
    var labels = []
    var values = []
    for (var p = 0; p < pairs.length; p++) {
      labels.push(pairs[p].label)
      values.push(pairs[p].value)
      total += pairs[p].value
    }

    return ok({ labels: labels, values: values, total: Math.round(total * 100) / 100 })
  } catch (e) {
    return caught('aggregateItemsForChart', e)
  }
}

/**
 * CrossReferenceItemsForChart
   *
   * Computes paired metrics across items (scatter mode) or compares multiple
   * metrics per group (radar mode).
   *
   * INPUT (scatter mode):
   *   {
   *     mode: 'scatter'
   *     collection: string       // _userType of collection
   *     scatterX: string         // field for x axis
   *     scatterY: string         // field for y axis
   *     labelField?: string      // optional point label field
   *     filters?: object
   *   }
   *
   * INPUT (radar mode):
   *   {
   *     mode: 'radar'
   *     collection: string
   *     groupBy: string
   *     metrics: [{ field: string, agg: 'sum'|'avg'|'count'|'min'|'max', valueField?: string, label?: string }]
   *     filters?: object
   *   }
   *
   * OUTPUT (scatter):
   *   { ok: true, data: { mode: 'scatter', labels, x, y } }
   *
   * OUTPUT (radar):
   *   { ok: true, data: { mode: 'radar', labels, datasets: [{ label, data }] } }
   */
async function crossReferenceItemsForChart(input, libraries, ctx) {
  try {
    const { IafItemSvc } = libraries.PlatformApi
    if (!input || !input.collection) return err('"collection" is required')
    if (!input.mode) return err('"mode" is required ("scatter" or "radar")')

    var collList = (await IafItemSvc.getNamedUserItems({ query: { _userType: input.collection } }, ctx))._list
    if (!collList || !collList.length) return err('collection not found: ' + input.collection)
    var coll = collList[0]
    var query = input.filters || {}
    var resp = await IafItemSvc.getRelatedItems(coll._userItemId, { query: query }, ctx, { page: { _pageSize: 5000 } })
    var items = (resp && resp._list) || []

    if (input.mode === 'scatter') {
      if (!input.scatterX || !input.scatterY) return err('"scatterX" and "scatterY" are required for scatter mode')
      var labels = []
      var x = []
      var y = []
      for (var i = 0; i < items.length; i++) {
        var it = items[i]
        var xv = Number(it[input.scatterX])
        var yv = Number(it[input.scatterY])
        if (!isFinite(xv) || !isFinite(yv)) continue
        x.push(Math.round(xv * 100) / 100)
        y.push(Math.round(yv * 100) / 100)
        labels.push(input.labelField ? String(it[input.labelField] || '') : ('Item ' + (i + 1)))
      }
      return ok({ mode: 'scatter', labels: labels, x: x, y: y })
    }

    if (input.mode === 'radar') {
      if (!input.groupBy) return err('"groupBy" is required for radar mode')
      if (!Array.isArray(input.metrics) || !input.metrics.length) return err('"metrics" array is required for radar mode')

      // Group items.
      var groups = {}
      for (var j = 0; j < items.length; j++) {
        var iter = items[j]
        var groupKey = iter[input.groupBy]
        if (groupKey == null) continue
        var k = String(groupKey)
        if (!groups[k]) groups[k] = []
        groups[k].push(iter)
      }

      var groupKeys = Object.keys(groups).sort()
      // Per-metric series.
      var datasets = input.metrics.map(function (metric) {
        var series = []
        for (var g = 0; g < groupKeys.length; g++) {
          var arr = groups[groupKeys[g]]
          var values = []
          for (var ii = 0; ii < arr.length; ii++) {
            if (metric.agg === 'count') {
              values.push(1)
            } else {
              var fv = Number(arr[ii][metric.valueField || metric.field])
              if (isFinite(fv)) values.push(fv)
            }
          }
          var v
          if (metric.agg === 'count' || metric.agg === 'sum') v = values.reduce(function (a, b) { return a + b }, 0)
          else if (metric.agg === 'min') v = values.length ? Math.min.apply(null, values) : 0
          else if (metric.agg === 'max') v = values.length ? Math.max.apply(null, values) : 0
          else v = values.length ? values.reduce(function (a, b) { return a + b }, 0) / values.length : 0
          series.push(Math.round(v * 100) / 100)
        }
        return { label: metric.label || metric.field, data: series }
      })

      return ok({ mode: 'radar', labels: groupKeys, datasets: datasets })
    }

    return err('unknown mode: ' + input.mode)
  } catch (e) {
    return caught('crossReferenceItemsForChart', e)
  }
}

/**
 * BuildChartSpec
   *
   * Constructs and validates a complete _chartData object from typed inputs.
   * Replaces the "agent assembles JSON by hand" failure mode with a
   * deterministic constructor. The agent calls this AFTER getting data from
   * one of the data tools.
   *
   * INPUT:
   *   {
   *     type: string         // 'line' | 'bar' | 'pie' | 'donut' | 'radar' | 'heatmap' | 'scatter' | 'funnel'
   *     title: string
   *     xLabel?: string
   *     yLabel?: string
   *     labels: string[]
   *     datasets: [{ label: string, data: (number|null)[] }]
   *     metadata?: {
   *       isPrediction?: boolean
   *       predictionStartIndex?: number
   *       zoneBand?: object
   *       barColors?: string[]
   *     }
   *   }
   *
   * OUTPUT:
   *   { ok: true, data: <complete _chartData object> }
   *   { ok: false, error: '...', details: { ... } }
   */
async function buildChartSpec(input, libraries, ctx) {
  try {
    if (!input) return err('input is required')
    var type = input.type
    var supported = ['line', 'bar', 'pie', 'donut', 'radar', 'heatmap', 'scatter', 'funnel']
    if (supported.indexOf(type) === -1) return err('unsupported chart type: ' + type, { supported: supported })
    if (!input.title) return err('"title" is required')
    if (!Array.isArray(input.labels) || !input.labels.length) return err('"labels" must be a non-empty array')
    if (!Array.isArray(input.datasets) || !input.datasets.length) return err('"datasets" must be a non-empty array')

    var labelsLen = input.labels.length
    for (var i = 0; i < input.datasets.length; i++) {
      var ds = input.datasets[i]
      if (!ds || typeof ds !== 'object') return err('datasets[' + i + '] must be an object')
      if (typeof ds.label !== 'string' || !ds.label) return err('datasets[' + i + '].label must be a non-empty string')
      if (!Array.isArray(ds.data)) return err('datasets[' + i + '].data must be an array')
      if (ds.data.length !== labelsLen) {
        return err('length mismatch: labels has ' + labelsLen + ' but datasets[' + i + '].data has ' + ds.data.length, {
          labelsLength: labelsLen,
          datasetIndex: i,
          datasetLength: ds.data.length,
        })
      }
      for (var j = 0; j < ds.data.length; j++) {
        var v = ds.data[j]
        if (v !== null && (typeof v !== 'number' || !isFinite(v))) {
          return err('datasets[' + i + '].data[' + j + '] is not a number or null', { value: v })
        }
      }
    }

    var chartData = {
      type: type,
      title: input.title,
      labels: input.labels.slice(),
      datasets: input.datasets.map(function (ds) { return { label: ds.label, data: ds.data.slice() } }),
    }
    if (input.xLabel) chartData.xLabel = input.xLabel
    if (input.yLabel) chartData.yLabel = input.yLabel
    if (input.metadata && typeof input.metadata === 'object') {
      if (typeof input.metadata.isPrediction === 'boolean') chartData.isPrediction = input.metadata.isPrediction
      if (typeof input.metadata.predictionStartIndex === 'number') chartData.predictionStartIndex = input.metadata.predictionStartIndex
      if (input.metadata.zoneBand && typeof input.metadata.zoneBand === 'object') chartData.zoneBand = input.metadata.zoneBand
      if (Array.isArray(input.metadata.barColors)) chartData.barColors = input.metadata.barColors.slice()
    }

    return ok(chartData)
  } catch (e) {
    return caught('buildChartSpec', e)
  }
}

/**
 * RunForecast
   *
   * Pure-JS time-series forecast with deterministic algorithm selection,
   * scenario-context application, and Gaussian confidence bounds. Replaces
   * the multi-turn LLM prediction flow entirely — single call, single reply.
   *
   * INPUT:
   *   {
   *     sourceChartData: object   // a historical _chartData object with one line dataset (e.g. "Historical")
   *     horizon: number           // days/steps to forecast
   *     algorithm?: string        // 'auto' (default) | 'linear' | 'exponential_smoothing' | 'holt_winters'
   *     scenario?: {
   *       netMultiplier?: number  // applied to every predicted value
   *       closureOverrides?: [{ date: string, factor: number }]  // factor in [0..1], typically 0.1 for full closure
   *       tariff?: number         // (optional, for cost callouts in explanation only)
   *     }
   *     confidence?: number       // 0.90 | 0.95 (default) | 0.99
   *   }
   *
   * OUTPUT:
   *   { ok: true, data: <complete _chartData with isPrediction: true and 4 datasets> }
   *   { ok: false, error: '...', details: { ... } }
   *
   * Output _chartData shape:
   *   - labels: original labels + appended forecast date labels
   *   - predictionStartIndex: count of original labels
   *   - datasets[0] "Historical" — original values + null padding
   *   - datasets[1] "Predicted"  — null padding + last historical (overlap) + predicted values
   *   - datasets[2] "Upper Bound" — null padding + same overlap + upper bounds
   *   - datasets[3] "Lower Bound" — null padding + same overlap + lower bounds
   *   - isPrediction: true
   *   - type: "line"
   */
async function runForecast(input, libraries, ctx) {
  try {
    if (!input || !input.sourceChartData) return err('"sourceChartData" is required')
    if (typeof input.horizon !== 'number' || input.horizon <= 0) return err('"horizon" must be a positive number')
    var src = input.sourceChartData
    if (!Array.isArray(src.labels) || !Array.isArray(src.datasets) || !src.datasets.length) {
      return err('sourceChartData must have non-empty labels and datasets arrays')
    }
    var historicalDataset = src.datasets[0]
    var values = []
    for (var i = 0; i < historicalDataset.data.length; i++) {
      var v = historicalDataset.data[i]
      if (typeof v === 'number' && isFinite(v)) values.push(v)
    }
    if (values.length < 3) return err('need at least 3 numeric historical values to forecast', { available: values.length })

    var horizon = Math.floor(input.horizon)
    var algorithm = input.algorithm || 'auto'
    var forecastResult
    if (algorithm === 'linear') forecastResult = linearForecast(values, horizon)
    else if (algorithm === 'exponential_smoothing') forecastResult = holtsForecast(values, horizon)
    else if (algorithm === 'holt_winters') {
      var p = detectSeasonality(values, [7, 12, 24], 0.15) || 7
      forecastResult = holtWintersForecast(values, horizon, p)
    }
    else forecastResult = autoForecast(values, horizon)

    var bounds = gaussianBounds(forecastResult.predicted, forecastResult.residualStd, input.confidence || 0.95)

    // Apply scenario context.
    var scenario = input.scenario || {}
    var multiplier = (typeof scenario.netMultiplier === 'number' && isFinite(scenario.netMultiplier)) ? scenario.netMultiplier : 1.0
    var historicalAvg = values.reduce(function (a, b) { return a + b }, 0) / values.length

    // Build forecast date labels from the source labels — assume daily steps if labels look like ISO dates.
    var lastLabel = src.labels[src.labels.length - 1]
    var lastDate = new Date(lastLabel)
    var forecastLabels = []
    if (!isNaN(lastDate.getTime())) {
      for (var d = 1; d <= horizon; d++) {
        var nd = new Date(lastDate.getTime() + d * 86400000)
        forecastLabels.push(nd.toISOString().slice(0, 10))
      }
    } else {
      // Fall back to numeric step labels if source labels aren't dates.
      for (var d2 = 1; d2 <= horizon; d2++) forecastLabels.push('+' + d2)
    }

    // Apply scenario adjustments.
    var closureMap = {}
    if (Array.isArray(scenario.closureOverrides)) {
      for (var co = 0; co < scenario.closureOverrides.length; co++) {
        var ov = scenario.closureOverrides[co]
        if (ov && ov.date) closureMap[ov.date] = typeof ov.factor === 'number' ? ov.factor : 0.1
      }
    }
    var adjustedPredicted = forecastResult.predicted.map(function (v, idx) {
      var lbl = forecastLabels[idx]
      if (closureMap[lbl] != null) return historicalAvg * closureMap[lbl]
      return v * multiplier
    })
    var adjustedUpper = bounds.upper.map(function (v, idx) {
      var lbl = forecastLabels[idx]
      if (closureMap[lbl] != null) return historicalAvg * closureMap[lbl]
      return v * multiplier
    })
    var adjustedLower = bounds.lower.map(function (v, idx) {
      var lbl = forecastLabels[idx]
      if (closureMap[lbl] != null) return historicalAvg * closureMap[lbl] * 0.9
      return v * multiplier
    })

    // Round values for clean JSON.
    function round2(arr) { return arr.map(function (v) { return Math.round(v * 100) / 100 }) }

    // Assemble combined labels and datasets.
    var origLabels = src.labels.slice()
    var allLabels = origLabels.concat(forecastLabels)
    var origValues = historicalDataset.data.slice()
    var n = origLabels.length

    var historicalSeries = origValues.concat(forecastLabels.map(function () { return null }))
    // Predicted / bounds overlap one historical value at the boundary for visual continuity.
    var lastHist = origValues[n - 1]
    var predNullPad = []
    for (var pp = 0; pp < n - 1; pp++) predNullPad.push(null)
    var predictedSeries = predNullPad.concat([lastHist], round2(adjustedPredicted))
    var upperSeries = predNullPad.concat([lastHist], round2(adjustedUpper))
    var lowerSeries = predNullPad.concat([lastHist], round2(adjustedLower))

    // Note: predictedSeries length is (n - 1) + 1 + horizon = n + horizon, matching allLabels.

    var chartData = {
      type: 'line',
      title: src.title ? (src.title + ' — Forecast (' + horizon + ' days)') : ('Forecast (' + horizon + ' days)'),
      xLabel: src.xLabel || 'Date',
      yLabel: src.yLabel || '',
      labels: allLabels,
      datasets: [
        { label: 'Historical', data: historicalSeries },
        { label: 'Predicted', data: predictedSeries },
        { label: 'Upper Bound', data: upperSeries },
        { label: 'Lower Bound', data: lowerSeries },
      ],
      isPrediction: true,
      predictionStartIndex: n,
    }

    return ok({
      chartData: chartData,
      meta: {
        algorithm: forecastResult.algorithm,
        period: forecastResult.period || null,
        residualStd: Math.round(forecastResult.residualStd * 1000) / 1000,
        scenarioApplied: multiplier !== 1.0 || Object.keys(closureMap).length > 0,
        netMultiplier: multiplier,
        closureCount: Object.keys(closureMap).length,
      },
    })
  } catch (e) {
    return caught('runForecast', e)
  }
}

// ════════════════════════════════════════════════════════════════════════
// EXPORTS — CommonJS only. DO NOT add `export default`.
//
// The Twinit MCP script worker uses a CommonJS-only evaluator. Adding a
// static `export default ...` line anywhere in this file makes the WHOLE
// script unparseable at MCP load time. When that happens NONE of the
// top-level `async function NAME(...)` declarations above get registered,
// so every MCP tool fails identically — the LLM paraphrases the
// ToolException as "the tool returned a syntax error" regardless of which
// tool the agent picked (electricity, CO2, assets pie chart, etc. all
// fail the same way). This was first debugged on 21 May 2026 (afternoon),
// then re-broken and re-fixed on 21 May 2026 (late evening) when an
// attempt to make this file runnable from the Twinit VS Code extension's
// "Run Script" command added `export default chartToolsScripts` and
// regressed every chart MCP tool project-wide. See NOTES-RK/
// Self-Referential-MCP-Setup.md "Status update — 21 May 2026 (late
// evening) — REGRESSION" for the full diagnosis and the dropped attempt.
//
// What that means for deploying this file:
//   - The Twinit VS Code extension's "Run Script" command will throw
//     "Cannot read properties of undefined (reading 'length')" because
//     it parses for `export default <object>` to populate its picker UI.
//     That is expected and unavoidable while we hold the CommonJS-only
//     constraint. Upload this file via a different path — see the
//     "Tomorrow's priority queue" section of the NOTES file for the
//     three options under evaluation (rename to `.js`, find a
//     non-parser-bound upload command, or build a tiny uploader script
//     that pushes the content via IafScripts.create / updateVersion).
//
// Top-level `function NAME(...)` declarations remain reachable by
// `_scriptName` from the script worker per the Twinit docs:
//
//   "Do not export functions. Instead use the `function` keyword for
//    functions you want to export."
//   https://twinit.dev/docs/concepts/back-end-services/script-engine/script-limitations
//
// The aggregator object is kept so IDE script-runner tests that resolve
// the script via `libraries.chartToolsScripts` (Twinit auto-populates
// this from the uploaded script's `_userType`) still have a typed handle.
// ════════════════════════════════════════════════════════════════════════

const chartToolsScripts = {
  getTelemetrySeriesForChart,
  getSkySparkTelemetrySeriesForChart,
  aggregateItemsForChart,
  crossReferenceItemsForChart,
  buildChartSpec,
  runForecast,
}

// eslint-disable-next-line no-undef
if (typeof module !== 'undefined' && module && module.exports !== undefined) {
  // eslint-disable-next-line no-undef
  module.exports = chartToolsScripts
}
