import { IafItemSvc, IafProj } from '@dtplatform/platform-api'
import { IafScriptEngine } from '@dtplatform/iaf-script-engine'
import { requestChartFromPrompt, requestPredictionFromWidget, CHART_TEAM_PREDICTIVE } from './widgetChartService'
import { validateChartData } from './chartDataValidation'

/**
 * Throws when chartData is present but does not pass shared validation.
 * Acts as the final defensive guard before persistence so a broken preview
 * cannot be saved even if the dialog Submit logic regresses. svgData-only
 * widgets (legacy path) are exempt.
 */
const assertChartDataPersistable = (chartData, { requireLine = false } = {}) => {
    if (chartData == null) return
    const result = validateChartData(chartData, { requireLine, minPoints: 3 })
    if (!result.valid) {
        throw new Error(`Invalid chart data: ${result.errors.join(' ')}`)
    }
}

/**
 * Converts every finite-numeric value inside `chartData.datasets[*].data`
 * to a JSON STRING before persistence. This sidesteps the Decimal128
 * round-trip: when a JS number with a fractional part is POSTed via
 * `createRelatedItems`, MongoDB stores it as a BSON Decimal128 and
 * subsequent reads return a Java-style wrapper `{ negative, high, low,
 * infinite, finite, naN }` that the renderer cannot consume without an
 * explicit decoder (see `coerceNumber` Strategy 4 in
 * `chartDataValidation.js`). Strings round-trip as strings unchanged, and
 * the renderer already coerces strings → numbers via the same helper.
 *
 * Integer values (counts, bar-chart magnitudes) round-trip cleanly as
 * Int32 even without stringification, so they're safe either way — but
 * we stringify them too for uniformity. The bar-chart "everything works"
 * regression mode and the line-chart "no datasets" failure mode are
 * unified into a single string-only persistence contract.
 *
 * `null` values inside the data array are preserved as nulls — they
 * represent intentional gaps (predictive Historical/Predicted overlap
 * pattern). Strings inside the data array are preserved unchanged.
 * Non-finite numbers (NaN, ±Infinity) become null so they don't poison
 * the chart.
 *
 * Returns a NEW chartData object; the input is not mutated.
 *
 * @param {Object|null|undefined} chartData
 * @returns {Object|null|undefined}
 */
const stringifyChartDataForPersistence = (chartData) => {
    if (!chartData || typeof chartData !== 'object') return chartData
    if (!Array.isArray(chartData.datasets)) return chartData
    const datasets = chartData.datasets.map((ds) => {
        if (!ds || typeof ds !== 'object' || !Array.isArray(ds.data)) return ds
        const data = ds.data.map((v) => {
            if (v === null || v === undefined) return null
            if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null
            return v // already a string or other shape — leave to the read-side coercer
        })
        return { ...ds, data }
    })
    return { ...chartData, datasets }
}

// WIDGET collection configuration
const WIDGET_COLLECTION_CONFIG = {
    _userType: 'aia_widget',
    _kind: 'collection'
}

/**
 * Gets the current project context with _namespaces.
 * 
 * @returns {Promise<Object>} The context object containing _namespaces
 */
const getProjectContext = async () => {
    const project = await IafProj.getCurrent()
    return { _namespaces: project._namespaces }
}

/**
 * Gets or creates the Widget collection.
 * Checks if a Widget collection exists, if not creates one using createOrRecreateCollection.
 * 
 * @returns {Promise<Object>} The Widget collection
 */
export const getOrCreateWidgetCollection = async () => {
    try {
        const existingCollections = await IafItemSvc.getNamedUserItems({
            query: { 
                _userType: WIDGET_COLLECTION_CONFIG._userType, 
                _kind: WIDGET_COLLECTION_CONFIG._kind 
            }
        })

        if (existingCollections._total > 0) {
            return existingCollections._list[0]
        }
        
        const ctx = await getProjectContext()
        
        const widgetCollection = await IafScriptEngine.createOrRecreateCollection({
            _name: 'Widget Collection',
            _shortName: 'dashboard_coll',
            _description: 'Named User Collection to store user widgets',
            _namespaces: ctx._namespaces,
            _userType: WIDGET_COLLECTION_CONFIG._userType
        })

        return widgetCollection

    } catch (error) {
        console.error('ERROR: Getting or creating widget collection')
        console.error(error)
        throw error
    }
}

/**
 * Saves a new widget as a related item under the Widget collection.
 * Persists the full definition needed for later display and refresh.
 *
 * @param {Object} params
 * @param {Object|null} params.chartData - Structured _chartData JSON for Nivo rendering
 * @param {string|null} [params.svgData] - Legacy SVG markup (fallback)
 * @param {Array<Object>} params.selectedDashboard - Dashboard row; `[0]._id` is stored as `dashboardId`
 * @param {string} [params.prompt] - User prompt text
 * @param {string} [params.textAnswer] - AI text explanation
 * @param {string|null} [params.rawData] - Extracted data block
 * @param {string|null} [params.rawReadings] - Extracted raw readings block
 * @param {string|null} [params.conversationId] - Conversation ID for refresh / follow-ups
 * @param {Object|null} [params.runTrace] - Phase 2 execution trace (team, path,
 *   payload size, validation, retry, scenario, elapsed). Persisted as-is so
 *   the Widget History "Execution details" panel can replay what happened
 *   without re-running the request. Optional and ignored if null.
 * @returns {Promise<Object>} The created widget item
 */
export const saveWidget = async ({ chartData, svgData, selectedDashboard, prompt, textAnswer, rawData, rawReadings, conversationId, teamName, predictionConfig, runTrace }) => {
    try {
        // Predictive widgets must be line charts; chart widgets only need to pass
        // the shared min-points + alignment checks.
        const requireLine = teamName === CHART_TEAM_PREDICTIVE
        assertChartDataPersistable(chartData, { requireLine })

        // Stringify numeric data BEFORE persistence so the BSON round-trip
        // returns plain strings instead of Decimal128 wrappers. See the
        // helper's JSDoc for rationale.
        const persistableChartData = chartData
            ? stringifyChartDataForPersistence(chartData)
            : null

        const widgetCollection = await getOrCreateWidgetCollection()

        const widgetItem = {
            dashboardId: selectedDashboard[0]._id,
            chartData: persistableChartData,
            svgData: svgData || null,
            prompt: prompt || '',
            textAnswer: textAnswer || '',
            rawData: rawData || null,
            rawReadings: rawReadings || null,
            conversationId: conversationId || null,
            teamName: teamName || null,
            predictionConfig: predictionConfig || null,
            runTrace: runTrace || null,
            createdAt: new Date().toISOString(),
            refreshMetadata: {
                lastRefreshTime: null,
                refreshInterval: null,
                lastRefreshStatus: null
            }
        }

        // Diagnostic: log the chartData shape we're about to persist. After
        // the stringification step above, `numericCount` should be 0 and
        // `stringCount` should equal `dataLen` — that's the "happy path".
        // If "labels: 30 / datasets[0].data: 30" appears here but the dashboard
        // later shows "labels: 1-3", the loss is in the platform-api round-trip
        // rather than in our code.
        const summarizeDatasets = (datasets) => (datasets || []).map(d => {
            const arr = Array.isArray(d?.data) ? d.data : null
            return {
                label: d?.label,
                dataLen: arr ? arr.length : 'not-array',
                numericCount: arr ? arr.filter(v => typeof v === 'number').length : 0,
                stringCount: arr ? arr.filter(v => typeof v === 'string').length : 0,
                firstFew: arr ? arr.slice(0, 3) : null,
            }
        })
        try {
            console.log('[saveWidget] WRITE chartData summary (post-stringify)', {
                type: widgetItem.chartData?.type,
                labelsLen: widgetItem.chartData?.labels?.length,
                datasets: summarizeDatasets(widgetItem.chartData?.datasets),
                payloadBytes: JSON.stringify(widgetItem).length,
            })
        } catch (logErr) {
            console.warn('[saveWidget] WRITE log failed', logErr)
        }

        const createdWidget = await IafItemSvc.createRelatedItems(
            widgetCollection._userItemId, 
            [widgetItem]
        )

        // Diagnostic: log what the platform-api returned so we can compare
        // against the WRITE payload above. If the WRITE shows stringCount=30
        // but this WRITE-response shows numericCount=30 (or 0 with weird
        // objects), the platform is re-coercing strings on response.
        try {
            const returned = createdWidget?._list?.[0] || createdWidget
            console.log('[saveWidget] WRITE-response chartData summary', {
                _id: returned?._id,
                type: returned?.chartData?.type,
                labelsLen: returned?.chartData?.labels?.length,
                datasets: summarizeDatasets(returned?.chartData?.datasets),
            })
        } catch (logErr) {
            console.warn('[saveWidget] WRITE-response log failed', logErr)
        }

        return createdWidget._list?.[0] || createdWidget

    } catch (error) {
        console.error('ERROR: Saving widget')
        console.error(error)
        throw error
    }
}

/**
 * Loads widgets for a dashboard by resolving the Widget collection and querying
 * related items whose stored `dashboardId` matches.
 *
 * @param {string} dashboardId - Parent dashboard id to filter by
 * @returns {Promise<Array<Object>>} Related widget items for that dashboard
 */
export const getWidgets = async (dashboardId) => {
  const ctx = await getProjectContext()

      // Fetch the collection with the specified dashboardId
  let collectionResp = await IafItemSvc.getNamedUserItems({ query: {_userType: WIDGET_COLLECTION_CONFIG._userType} }, ctx);
  let collection = collectionResp._list[0];

  // Query related items using the collection's _userItemId.
  // Pass an explicit page._pageSize so the platform-api default (which can be
  // small enough to truncate a busy dashboard's widgets list) cannot drop
  // anything on us. The widget collection is bounded by what fits on a single
  // dashboard so 500 is well above any realistic count.
  let relatedItemsQuery = { query: {dashboardId: dashboardId} };
  let relatedItemsResp = await IafItemSvc.getRelatedItems(
    collection._userItemId,
    relatedItemsQuery,
    ctx,
    { page: { _pageSize: 500, _offset: 0 } }
  );
  let relatedItems = relatedItemsResp._list;

  // Diagnostic: log each widget's chartData shape so we can verify the READ
  // path. Compare the labelsLen / dataLen here against [saveWidget] WRITE
  // logs to identify whether data is lost during persistence vs retrieval.
  // `sampleShape` shows the first non-number/non-string/non-null value so
  // we can verify the Decimal128 wrapper format from a real saved widget
  // (expected shape: `{ negative, high, low, infinite, finite, naN }`).
  try {
    const describeValue = (v) => {
      if (v === null) return 'null'
      const t = typeof v
      if (t === 'number' || t === 'string' || t === 'boolean') return t
      if (Array.isArray(v)) return 'array'
      if (t === 'object') {
        try { return 'object:keys=' + Object.keys(v).join(',') } catch { return 'object:unknown' }
      }
      return t
    }
    console.log('[getWidgets] READ summary', {
      dashboardId,
      pageSize: relatedItemsResp?._pageSize,
      total: relatedItemsResp?._total,
      returnedCount: relatedItems?.length,
      widgets: (relatedItems || []).map(w => {
        const ds = w?.chartData?.datasets || []
        return {
          _id: w?._id,
          prompt: w?.prompt?.slice(0, 60),
          type: w?.chartData?.type,
          labelsLen: w?.chartData?.labels?.length,
          datasets: ds.map(d => {
            const arr = Array.isArray(d?.data) ? d.data : null
            let firstObjectShape = null
            let firstObjectSample = null
            if (arr) {
              for (const v of arr) {
                if (v !== null && v !== undefined && typeof v !== 'number' && typeof v !== 'string') {
                  firstObjectShape = describeValue(v)
                  try { firstObjectSample = JSON.parse(JSON.stringify(v)) } catch { firstObjectSample = '<unserializable>' }
                  break
                }
              }
            }
            return {
              label: d?.label,
              dataLen: arr ? arr.length : 'not-array',
              numericCount: arr ? arr.filter(v => typeof v === 'number').length : 0,
              stringCount: arr ? arr.filter(v => typeof v === 'string').length : 0,
              firstFew: arr ? arr.slice(0, 3) : null,
              firstObjectShape,
              firstObjectSample,
            }
          }),
        }
      }),
    })
  } catch (logErr) {
    console.warn('[getWidgets] READ log failed', logErr)
  }

  return relatedItems
}

/**
 * Deletes a Widget from the widget collection.
 * 
 * @param {Object} widget - The widget object to delete
 * @returns {Promise<Object>} The success or error message
 */
export const deleteWidget = async (widget) => {
    try {
        const ctx = await getProjectContext()
        const widgetCollection = await getOrCreateWidgetCollection()

        const deletedItem = await IafItemSvc.deleteRelatedItems(widgetCollection._id, [widget._id], ctx);
        return deletedItem
    } catch (error) {
        console.error('ERROR: Deleting widget')
        console.error(error)
        throw error
    }
}

/**
 * Updates a Widget from the widget collection.
 * 
 * @param {Object} widget - The widget object to update
 * @returns {Promise<Object>} The success or error message
 */
export const updateWidget = async (widget) => {
    try {
        // Predictive widgets carry teamName = CHART_TEAM_PREDICTIVE; everything
        // else just needs the shared validator to pass. svgData-only widgets
        // (legacy) skip via the early return inside assertChartDataPersistable.
        const requireLine = widget?.teamName === CHART_TEAM_PREDICTIVE
        assertChartDataPersistable(widget?.chartData, { requireLine })

        const ctx = await getProjectContext()
        const widgetCollection = await getOrCreateWidgetCollection()

        // Same stringification on the update path so refresh / edit flows
        // can't accidentally re-write Decimal128 by skipping `saveWidget`.
        const persistableWidget = widget?.chartData
            ? { ...widget, chartData: stringifyChartDataForPersistence(widget.chartData) }
            : widget

        // Widgets are related items in the widget collection, not NamedUserItems.
        await IafItemSvc.updateRelatedItems(
            widgetCollection._userItemId,
            [persistableWidget],
            ctx
        )

        return persistableWidget
    } catch (error) {
        console.error('ERROR: Updating widget')
        console.error(error)
        throw error
    }
}

/**
 * Re-runs the original prompt for a widget and updates it with fresh data.
 * On failure the existing svgData is preserved and refreshMetadata records the error.
 *
 * @param {Object} widget - The persisted widget to refresh
 * @returns {Promise<Object>} The updated widget
 */
export const refreshWidget = async (widget) => {
    try {
        let result
        if (widget.teamName === CHART_TEAM_PREDICTIVE && widget.predictionConfig?.sourceWidgetId) {
            const sourceWidgets = await getWidgets(widget.dashboardId)
            const sourceWidget = sourceWidgets.find(w => w._id === widget.predictionConfig.sourceWidgetId)
            if (sourceWidget?.chartData) {
                result = await requestPredictionFromWidget(sourceWidget, widget.predictionConfig)
            } else {
                // Fresh conversation on refresh — reusing the saved conversationId can
                // leave the agent holding stale collection _userItemIds after setup
                // scripts recreate telemetry/asset collections.
                result = await requestChartFromPrompt(widget.prompt, null, widget.teamName)
            }
        } else {
            result = await requestChartFromPrompt(widget.prompt, null, widget.teamName)
        }

        const now = new Date().toISOString()
        const hasChart = result.chartData || result.svg
        if (result.error || !hasChart) {
            const updated = {
                ...widget,
                refreshMetadata: {
                    ...(widget.refreshMetadata || {}),
                    lastRefreshTime: now,
                    lastRefreshStatus: 'error'
                }
            }
            return await updateWidget(updated)
        }

        const updated = {
            ...widget,
            chartData: result.chartData || widget.chartData,
            svgData: result.svg || widget.svgData,
            textAnswer: result.textAnswer || widget.textAnswer,
            rawData: result.rawData,
            rawReadings: result.rawReadings,
            conversationId: result.conversationId || widget.conversationId,
            // Replace runTrace with the fresh request's trace on a successful
            // refresh so the Widget History panel reflects the most recent
            // run. Fall back to the existing trace if the inner call did not
            // emit one (legacy code path / older service layer).
            runTrace: result.runTrace || widget.runTrace || null,
            refreshMetadata: {
                ...(widget.refreshMetadata || {}),
                lastRefreshTime: now,
                lastRefreshStatus: 'success'
            }
        }
        return await updateWidget(updated)
    } catch (error) {
        console.error('ERROR: Refreshing widget', error)
        const now = new Date().toISOString()
        const fallback = {
            ...widget,
            refreshMetadata: {
                ...(widget.refreshMetadata || {}),
                lastRefreshTime: now,
                lastRefreshStatus: 'error'
            }
        }
        return await updateWidget(fallback)
    }
}