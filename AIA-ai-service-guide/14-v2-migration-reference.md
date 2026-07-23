# Chapter 14 - MCP Tools v2 migration reference

*A detailed reference of what changed in the chart architecture, why it changed, and how to verify it.*

---

## Contents

- [Executive summary](#executive-summary)
- [Why the migration happened](#why-the-migration-happened)
- [Architecture before and after](#architecture-before-and-after)
- [File-by-file reference](#file-by-file-reference)
- [Verification checklist](#verification-checklist)
- [Known follow-ups](#known-follow-ups)

---

## Executive summary

MCP Tools v2 moves the dashboard chart stack from prompt-driven chart generation to tool-first chart generation.

Before v2, hidden chart agents fetched data, performed arithmetic, assembled `_chartData`, and wrote JSON in one LLM response. The frontend then scraped that response for a fenced JSON block. Prediction added even more fragility by splitting the source chart across multiple conversation turns *and* asking the LLM to reconstruct the payload, forecast the future values, and write confidence bands by hand.

After v2, hidden chart agents pick deterministic MCP tools. Script-backed JavaScript methods fetch, aggregate, validate, forecast, and build chart data. Hidden chart agents return a strict JSON envelope:

```json
{
  "_chartData": {},
  "explanation": "Short explanation."
}
```

The renderer-facing `_chartData` shape did not change, so existing saved widgets continue to render.

> Note (v2.1): the prediction flow keeps the deterministic `RunForecast` tool but restored the chunked-delivery transport layer that v2 removed. v2 conflated two changes — moving the forecast out of the LLM, and moving from multi-turn to single-turn delivery — and only the first was driven by a real architectural choice. The AI Service per-message input cap is still in force, so large source charts still cannot fit in one user message and the chunking layer is the only safe path. The agent now does a single `RunForecast` call on the trigger turn rather than authoring chart JSON across multiple turns. See [Chapter 09](./09-multi-turn-and-large-payloads.md) and [Chapter 11b](./11b-predictive-case-study.md).

## Why the migration happened

The old architecture put too much responsibility on the model:

- It had to choose tools.
- It had to filter and aggregate data.
- It had to perform arithmetic.
- It had to serialize valid chart JSON.

Only tool selection and explanation are LLM-native tasks. Data shaping and chart construction are deterministic and testable. Moving them into JavaScript tools reduces malformed chart payloads, removes invented arithmetic, and makes prediction deterministic.

The forecast path changed for a second reason: multi-turn chunking was operationally expensive. It introduced delivery gates, chunk acknowledgements, latest-block parsing, and async polling just to pass a source chart back to the agent. `RunForecast` reads one `sourceChartData` argument and returns one chart payload, so the entire chunking layer is gone.

## Architecture before and after

Before:

```text
User prompt -> Hidden chart agent -> system tools -> LLM-authored _chartData in markdown -> frontend extractor -> renderer
```

Prediction before:

```text
Source chart -> split into chunks -> multiple conversation turns -> LLM reconstructs -> LLM forecasts -> latest-block extractor -> renderer
```

After:

```text
User prompt -> Hidden chart agent -> MCP data tool -> BuildChartSpec -> strict JSON -> renderer
```

Prediction after (v2.1, hybrid delivery):

```text
Small source chart   -> single-turn message -> Predictive agent -> RunForecast -> strict JSON -> renderer
Large source chart   -> turn 1 instruction + N chunks + trigger turn -> Predictive agent -> RunForecast -> strict JSON -> renderer
```

The important invariants are unchanged: the UI still receives `_chartData` with `type`, `labels`, and `datasets`, and the agent calls `RunForecast` exactly once per prediction regardless of delivery path.

## File-by-file reference

### `07-chartToolsScripts.mjs`

Old behavior: no dedicated chart tool script existed. Chart agents manually reasoned over data returned by generic system tools.

New behavior: this file contains the deterministic backend for chart generation. It exposes six methods on the default export:

- `getTelemetrySeriesForChart`
- `getSkySparkTelemetrySeriesForChart`
- `aggregateItemsForChart`
- `crossReferenceItemsForChart`
- `buildChartSpec`
- `runForecast`

Each method returns `{ ok: true, data }` or `{ ok: false, error, details }`.

Why: centralizing data shaping and validation in code makes failures inspectable. The LLM can choose the operation, but it cannot accidentally shorten arrays, invent buckets, or round historical values.

Verification:

- Upload the script with `_userType: 'chart_tools_scripts'`.
- Run `testBuildChartSpecValidation`.
- Run `testRunForecastBranches`.

### `04-setupAITeams.mjs`

Old behavior: setup created chat agents plus prompt-heavy chart agents. Re-running setup could still hit 409s for Raw Data resources. The hidden chart prompts carried long data-integrity rules because the LLM was writing chart JSON itself.

New behavior:

- `createChartMcpTools` registers the six MCP wrappers with `IafAISvc.createMcpTools`.
- Hidden chart agents are tool-first and strict JSON only.
- `chart_skyspark_agent` and `Chart Widget Team (SkySpark)` add live SkySpark dashboard widgets.
- `predictive_analytics_agent` calls `RunForecast` exactly once per prediction, but its prompt is now dual-mode: it accepts both a single-turn input message AND the chunked multi-turn delivery contract. On chunk-acknowledgement turns the agent replies with prose only; on the trigger turn (or in single-turn mode) it returns the strict-JSON envelope.
- Raw Data agent/team now use the same upsert helpers as the rest of setup.
- MCP registration failure remains non-fatal, but logs loudly so an operator sees the missing script or platform issue.

Why: setup must create all resources the agents depend on, and it must be safe to run repeatedly while iterating. The chart agents are now short because validation belongs to tools. The dual-mode predictive prompt exists because the AI Service per-message cap forces large source charts onto a multi-turn delivery path even though the forecast itself is single-call.

Verification:

- Run `setupAll` after uploading `07-chartToolsScripts.mjs`.
- Confirm the returned summary reports 8 agents, 8 teams, and 6 MCP tools.
- Re-run `setupAll` and confirm no duplicate agents/teams and no 409 conflicts.

### `widgetChartService.js`

Old behavior (pre-v2): widget chart parsing prioritized loose extraction from prose or markdown. Prediction used `sendMultiTurnPrediction`, `splitIntoChunks`, `buildChartDataChunks`, `fetchLatestChatOutput`, and `extractLatestChartDataFromOutput` — and the LLM authored the forecast and confidence bands by hand.

v2 behaviour (briefly): all multi-turn helpers were removed and `requestPredictionFromWidget` sent one message. This regressed for any source chart over the AI Service's per-message cap.

Current behavior (v2.1):

- `parseStrictJsonReply` parses hidden chart agent replies as one JSON object.
- `requestStrictJsonRetry` gives the agent one chance to re-emit the strict envelope.
- `requestChartFromPrompt` tries strict parse first, then retry, then legacy fenced JSON fallback.
- `requestPredictionFromWidget` is a thresholded dispatcher: small payloads (< `SINGLE_TURN_CHAR_LIMIT` chars when stringified) go through `requestChartFromPrompt`; large payloads route through `sendMultiTurnPrediction`. Both paths converge on the same strict-JSON envelope downstream.
- `splitIntoChunks`, `buildPredictionPayloadChunks`, `sendMultiTurnPrediction`, `fetchLatestChatOutput`, and `extractLatestChartDataFromOutput` are back, scoped specifically to the multi-turn prediction transport. The chunk envelope is updated to reference the v2 payload shape (`prediction payload JSON fragment`) rather than the v1 `_chartData` fragment.
- The legacy fenced-JSON extractor and SVG/data/rawReadings extractors are still present as rollout safety nets.

Why: hidden dashboard agents should produce machine-readable output, not prose that happens to contain JSON. The forecast computation belongs to `RunForecast`, not to the LLM. But the LLM still has to *see* the source chart to know what to pass as a tool argument, and the AI Service's per-message input cap is enforced upstream — so chunked delivery is the only safe path for large source charts. Dropping it in v2 was a transport-layer regression masked by the agent-layer improvements.

Verification:

- Create a small dashboard widget and inspect `rawOutput`; it should start with `{` and parse as strict JSON. Confirm `[widgetChartService] agent reply summary` logs `outputShape: 'string'` or `'object (pre-parsed)'`.
- Create a prediction widget against a small source chart (≤ 14 daily points) and confirm a single conversation turn (DevTools network: one `POST /aisvc/api/v1/conversations`).
- Create a prediction widget against a larger source chart (90+ hourly points OR 180+ daily points) and confirm a multi-turn flow (DevTools network: N+2 sequential `POST /aisvc/api/v1/conversations`, all reusing the same `_id`) and that the dialog renders the chart on completion.
- Confirm no fallback warning appears during smoke tests:
  `strict-JSON parse failed; fell back to legacy fenced-JSON extractor`.

### `AIAssistantChat.jsx`

Old behavior: hidden teams filtered the original dashboard-only teams.

New behavior: `HIDDEN_TEAM_NAMES` includes `Chart Widget Team (SkySpark)` alongside Telemetry, General, Predictive, and the legacy `Chart Widget Team`.

Why: dashboard-only conversations should not appear in the user-facing chat selector or sidebar. SkySpark widgets are generated through the dashboard, not direct chat.

Verification:

- Open the chat team selector and confirm SkySpark Assistant is visible but Chart Widget Team (SkySpark) is not.
- Create a SkySpark widget and confirm the conversation remains hidden from normal chat history.

### `05-testAITeams.mjs`

Old behavior: the test harness still contained legacy widget tests that looked for SVG or fenced `data` blocks, and `testPredictiveMultiTurn` exercised the v1 chunk delivery contract (LLM-authored chart JSON).

Current behavior:

- Legacy chart widget tests were removed.
- `testChartTelemetryAgentStrictJson`, `testChartGeneralAgentStrictJson`, and `testChartSkySparkAgentStrictJson` assert hidden chart agents return strict JSON with aligned chart data.
- `testPredictiveAgentSingleTurn` sends a synthetic 10-point line chart in one message and asserts the prediction chart has four aligned datasets.
- `testPredictiveAgentMultiTurn` sends a 180-point pseudo-seasonal series via the chunked delivery contract, asserts stable conversation id across all chunk turns, and validates the strict-JSON `_chartData` on the trigger turn.
- `testBuildChartSpecValidation` tests acceptance and rejection cases for the chart builder.
- `testRunForecastBranches` tests linear, Holt smoothing, and Holt-Winters branches.

Why: tests now match the architecture. They validate the strict output contract and deterministic tool layer alongside the chunked transport layer that handles oversized payloads.

Verification:

- Run the seven tests after `setupAll`.
- Run them three consecutive times in a dev workspace before merging — especially `testPredictiveAgentMultiTurn`, which is the only smoke that catches an agent regression on the chunk-acknowledgement contract.

### Documentation

Old behavior: most guide chapters described prompt-authored charts and multi-turn prediction as current.

New behavior: the guide describes MCP Tools v2 as current, preserves chunking only as historical context, and adds this migration reference plus the MCP tool design chapter.

Why: future maintainers need to know not only what changed but why the old failure modes should not be reintroduced.

Verification:

- `00-README.md` should link only to chapters that exist.
- Chapters 01, 03, 08, 11b, 12, 13 should all describe strict JSON and tool-first chart agents.

## Verification checklist

Use this sequence in a dev workspace:

1. Upload `07-chartToolsScripts.mjs` as a project script with `_userType: 'chart_tools_scripts'`.
2. Run `04-setupAITeams.mjs > setupAll`.
3. Run, in order:
   - `testBuildChartSpecValidation`
   - `testRunForecastBranches`
   - `testChartTelemetryAgentStrictJson`
   - `testChartGeneralAgentStrictJson`
   - `testChartSkySparkAgentStrictJson`
   - `testPredictiveAgentSingleTurn`
   - `testPredictiveAgentMultiTurn` ← validates the chunked transport
4. Create and refresh dashboard widgets for BMS line, SkySpark line, bar, pie, donut, scatter, radar, funnel, heatmap, and prediction. For prediction, exercise both a short source chart (single-turn path) and a long one (multi-turn path) by toggling the underlying widget's resolution.
5. Confirm `setupAll` can be re-run without duplicates or 409 conflicts.

## Known follow-ups

- Project Maker sync is **done** (Project Maker 2.3.0). `setup/template packages/managerSrc/scripts/Project Maker.mjs` now inlines the v2 stack: a new `chartToolsTemplate.mjs` quick-temp script is re-uploaded into each new project as `_userType: 'chart_tools_scripts'`, `_runAiaSetup` provisions the 6 MCP chart tools + `chart_tools_mcp_self` ExternalMCPServerConfig + 8 agents/teams, and `completeAiSetup` lets operators refresh provisioning. The `AIA_CHART_MCP_AUTH` secret is uploaded per-project from the Project Create UI via `uploadMcpAuthSecret` (STEP 26b) and the pipeline no longer gates on it — a missing secret is surfaced as an end-of-run advisory rather than a skipped agent/team step. The standalone scripts in `setup/Standalone-AIA-AI-and-Seed-Data-Scripts/` remain the source of truth for the prompts / schemas; keep both in sync when iterating.
- Legacy fenced `_chartData` extraction remains in `widgetChartService.js` as a rollout safety net. Remove it later only after production telemetry shows zero fallback usage.
- The SkySpark chat agent can later receive the new SkySpark chart MCP tool if chat-side charting should also become tool-first. Dashboard SkySpark widgets already use the hidden tool-first agent.
- Forecast algorithms can improve inside JavaScript without changing the architecture: multi-seasonality, Theta method, or ensembles can all live behind `RunForecast`.
- The `AIA_CHART_MCP_AUTH` Passport secret is uploaded **per-project**: `_uploadMcpAuthSecret` stores it in the new project's own namespace (`_userType: 'system_secrets'`, `_namespaces: ["<projectNS>"]`) from the `Basic <base64>` value Project Maker builds out of the Twinit API Key ID + Secret entered in the UI. The underlying API key is assigned to a namespace when you generate it in the Console App (Authenticator & Access > API Keys) — assign it to the **Application namespace** the project will live under so the credential can authenticate the aisvc's self-referential MCP call (`?nsfilter=<childNS>`); a sibling/unrelated namespace will let setup finish but every chart/predictive widget fails at conversation time. The Project Maker UI now treats the Twinit API Key ID + Secret (and the OpenAI key) as **required at create** — the Create button is disabled until both keys plus the project name are filled. The script-side pipeline still does not gate at the orchestrator level (`_aiaCreateSelfReferentialMcpServer` always creates the MCP config and `_setupAiTeams` always creates all 8 agents/teams; a missing secret produces an end-of-run advisory), so the `uploadMcpAuthSecret` + `completeAiSetup` recovery path remains for legacy projects or for direct script invocations. The flow stays operator-driven because Twinit does not expose a programmatic API-key mint endpoint. The exact commands live in [Chapter 12 - The MCP auth secret (per project, no gate)](./12-mcp-tool-design.md#the-mcp-auth-secret-per-project-no-gate).

---

## Source files referenced

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs)
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs)
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs)
- [`app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js`](../app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js)
- [`app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx`](../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx)

## See also

- [Chapter 08 - Structured outputs and charts](./08-structured-outputs-charts.md)
- [Chapter 11b - Predictive case study](./11b-predictive-case-study.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
