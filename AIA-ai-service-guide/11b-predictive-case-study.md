# Chapter 11b - Predictive case study

*How prediction now works in MCP Tools v2: one turn, one `RunForecast` call, deterministic JavaScript forecasting.*

---

## Contents

- [Product goal](#product-goal)
- [Current architecture](#current-architecture)
- [Forecast algorithms](#forecast-algorithms)
- [Scenario context](#scenario-context)
- [What changed from v1](#what-changed-from-v1)
- [Validation and tests](#validation-and-tests)

---

## Product goal

The user clicks Predict on any eligible line-chart widget, optionally enters scenario assumptions, and gets a forecast chart with historical values, predicted values, and confidence bounds. The result is still ordinary `_chartData`, so the dashboard can preview, save, refresh, and render it exactly like any other widget.

## Current architecture

The v2 flow is tool-first and thresholded:

1. `requestPredictionFromWidget(widget, config)` reads `widget.chartData`.
2. `buildContextClause(config.context)` produces structured scenario fields and a narrative explanation.
3. The frontend builds the agent payload:

```json
{
  "sourceChartData": {},
  "horizon": 30,
  "scenario": { "netMultiplier": 1.0 }
}
```

4. The dispatcher chooses a delivery path by stringified size:
   - **Single-turn** (instruction + payload combined < `SINGLE_TURN_CHAR_LIMIT` = 700 chars): one `_input.message` to `Chart Widget Team (Predictive)`, agent parses + calls `RunForecast` + returns the strict-JSON envelope in one round-trip.
   - **Multi-turn** (over the threshold): `sendMultiTurnPrediction` delivers turn 1 instruction → N chunks tagged `[Data chunk i/N — prediction payload JSON fragment, …]` → trigger turn `"All historical data sent. Generate the prediction chart now."` On the trigger turn the agent reconstructs the JSON, calls `RunForecast` once, and returns the strict-JSON envelope.
5. `predictive_analytics_agent` (dual-mode prompt) handles both shapes identically from `RunForecast`'s perspective — same arguments, same tool, same reply.
6. `RunForecast` returns `{ chartData, meta }`.
7. The agent returns strict JSON. The envelope carries `_chartData` and `explanation` plus two additive echo fields — `_runMeta` (the verbatim `meta` object the tool returned) and `_toolsCalled` (the MCP tools the agent invoked this turn):

```json
{
  "_chartData": {},
  "explanation": "Forecast generated with Holt-Winters (period 7) ...",
  "_runMeta": {
    "algorithm": "holt_winters",
    "period": 7,
    "residualStd": 12.4,
    "scenarioApplied": true,
    "netMultiplier": 0.85,
    "closureCount": 0
  },
  "_toolsCalled": ["RunForecast"]
}
```

8. The dispatcher parses the strict envelope (with `parseStrictJsonReply` plus a chats-walk fallback for the multi-turn case), validates the chart with `requireLine: true, minPoints: 3`, runs `ensureConfidenceBounds`, and returns it to the dialog.

The crucial v2 invariant is that the LLM only ever calls `RunForecast` exactly once per prediction, regardless of delivery path. Multi-turn is a *transport* concern; the forecast itself is still pure JavaScript.

`_runMeta` and `_toolsCalled` never affect chart rendering — they are echoes the agent emits so the dashboard can persist them on the saved widget. The prompt instructs the agent to echo `meta` verbatim ("Do NOT modify, drop, paraphrase, or reshape its fields"). When an older agent (pre-Phase-3 prompt) skips these fields, the frontend tolerates it cleanly — the "Forecast algorithm" and "Tools called" rows in Widget History simply stay hidden.

## Forecast algorithms

`RunForecast` lives in `07-chartToolsScripts.mjs` and is pure JavaScript. It uses:

- **Linear regression** for simple monotonic data and short horizons.
- **Holt exponential smoothing** for medium horizons without obvious seasonality.
- **Holt-Winters triple exponential smoothing** for seasonal data.
- **Auto-selection** that detects seasonality through autocorrelation and otherwise chooses based on available data length.
- **Gaussian residual bounds** that widen with horizon instead of flat +/-15 percent bands.

The output chart always has four aligned datasets:

- Historical
- Predicted
- Upper Bound
- Lower Bound

It also sets `isPrediction: true` and `predictionStartIndex`.

## Scenario context

Scenario inputs are split into two tracks:

- Structured fields sent to `RunForecast`, such as `netMultiplier`, `closureOverrides`, and `tariff`.
- Narrative text used by the agent to explain how the forecast was adjusted.

The deterministic adjustment happens in the tool. `netMultiplier` applies to every predicted value. Closure overrides replace specific forecast dates with standby-level values, normally around 10 percent of historical average.

## What changed from v1

The v1 flow was:

```text
source chart -> split into chunks -> send N turns -> agent reconstructs -> agent forecasts -> extract latest chart block
```

That design tried to do two things at once: stretch the per-message input cap via chunking, *and* have the LLM forecast in prose with confidence bands written by hand. The first part is unavoidable for large payloads; the second introduced data re-sampling, flat ±15% bands, and per-turn output that the frontend had to scrape for the right chart.

v2.1 splits those concerns cleanly:

```text
small source chart -> one JSON payload -> RunForecast -> strict JSON chart
large source chart -> instruction + chunked payload -> RunForecast on trigger -> strict JSON chart
```

In both cases the LLM no longer forecasts or reconstructs historical arrays. It selects and calls the tool, then explains the result. Chunking is back as a pure transport layer for source charts that do not fit in one user message; it is invisible to `RunForecast`, which always sees a single complete `sourceChartData` object.

Failure modes that v1 carried and v2.1 keeps (because they are intrinsic to chunked delivery, not to the LLM-forecast design):

- partial chunk delivery → surfaced as a clear error with chunk count rather than a corrupt chart
- wrong conversation id on a chunk → stable-convId assertion aborts immediately
- agent responding to a chunk before the trigger → chats-walk fallback recovers a chart from the trigger turn anyway

Failure modes that v2.1 eliminates by virtue of `RunForecast`:

- historical data re-sampling (the tool copies the input series verbatim)
- flat ±15% bands (Gaussian residual bounds widen with horizon)
- LLM picking the wrong chart block to render (one block, on one turn, exactly once)

## What gets persisted alongside the chart

Each saved prediction widget carries more than just the chart spec. The persisted record (see [`widgetService.jsx > saveWidget`](../app/ipaCore/pageComponents/AiaDashboard/widgetService.jsx)) includes:

- `chartData` — the four-dataset forecast spec from `RunForecast`.
- `textAnswer` — the agent's 2-4 sentence explanation.
- `predictionConfig` — `{ horizon, tariff, sourceWidgetId }` so refresh can re-run the same prediction.
- `runTrace` — a flattened object combining three layers of execution detail:
  - **Dispatcher decision** (from `requestPredictionFromWidget`): `path` (single-turn vs multi-turn), `payloadJsonLength`, `singleTurnLimit`, `chunkCharLimit`, `projectedChunkCount`, `horizon`, `scenario: { netMultiplier, closurePeriodsText?, tariff? }`, and dispatcher-wall `startedAt` / `finishedAt` / `elapsedMs`.
  - **Inner round-trip mechanics** (from `requestChartFromPrompt` or `sendMultiTurnPrediction`): `teamId`, `teamName`, `outputShape`, `usedStrictJsonRetry`, `validation: { valid, errors }`, plus `chunkCount` / `chunksDelivered` on the multi-turn path.
  - **Agent echo fields** (from the strict-JSON envelope): `toolsCalled: ["RunForecast", ...]` and `toolMeta` (the verbatim `RunForecast.meta` — algorithm, period, residualStd, scenarioApplied, netMultiplier, closureCount).

The dashboard's Widget History panel reads `runTrace` to surface "exactly what happened" without re-running the prediction — useful for triage, demos, and customer trust. Older widgets created before this field was added simply don't render the panel's "Execution details" expander; nothing breaks. Refreshing such a widget once produces a fresh `runTrace` on the next save.

## Validation and tests

The frontend still validates prediction charts with `validateChartData(..., { requireLine: true, minPoints: 3 })`. `ensureConfidenceBounds` remains as a safety net, though `RunForecast` always returns bounds.

The test harness now covers prediction through:

- `testRunForecastBranches` for linear, smoothing, and Holt-Winters branches without any agent involved.
- `testPredictiveAgentSingleTurn` for the hidden predictive team and strict JSON output on the fast path.
- `testPredictiveAgentMultiTurn` for the chunked delivery path: 180 daily points (pseudo-seasonal) forces multiple chunks, the test asserts stable conversation id across all chunk turns and a strict-JSON `_chartData` with 4 aligned datasets on the trigger turn.

---

## Source files referenced

- [`app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js`](../app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js) - `requestPredictionFromWidget` dispatcher, `sendMultiTurnPrediction`, `buildContextClause`, `buildPredictionPayloadChunks`, `splitIntoChunks`, `ensureConfidenceBounds`, `SINGLE_TURN_CHAR_LIMIT`, `CHUNK_CHAR_LIMIT`.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - `runForecast` and forecast helpers.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - `predictive_analytics_agent` (dual-mode prompt accepting both single-turn and multi-turn delivery) and `Chart Widget Team (Predictive)`.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs) - `testPredictiveAgentSingleTurn`, `testPredictiveAgentMultiTurn`, and `testRunForecastBranches`.

## See also

- [Chapter 08 - Structured outputs and charts](./08-structured-outputs-charts.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
