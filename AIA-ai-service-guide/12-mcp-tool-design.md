# Chapter 12 - MCP tool design

*How the chart agents use deterministic MCP custom tools, and how to add another one safely.*

---

## Contents

- [Why custom MCP tools exist here](#why-custom-mcp-tools-exist-here)
- [Runtime shape](#runtime-shape)
- [The MCP auth secret (per project, no gate)](#the-mcp-auth-secret-per-project-no-gate)
- [The six chart tools](#the-six-chart-tools)
- [Strict JSON envelope](#strict-json-envelope)
- [Adding a seventh tool](#adding-a-seventh-tool)
- [Common failure modes](#common-failure-modes)

---

## Why custom MCP tools exist here

The v1 chart agents asked the LLM to do four jobs at once: understand intent, fetch data, aggregate values, and serialize `_chartData`. Only the first job benefits from an LLM. The other three are deterministic operations and belong in code.

MCP Tools v2 makes that split explicit:

- The agent decides which approved tool to call and explains the result.
- The script-backed tool fetches, aggregates, validates, or forecasts.
- `BuildChartSpec` constructs the final `_chartData` object so hidden chart agents no longer hand-author chart JSON.

This is the central reliability upgrade in the dashboard. The LLM still interprets natural language, but code owns the data.

## Runtime shape

The implementation has two pieces:

1. `setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs` exports a default object with one method per tool.
2. `setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs` registers MCP wrappers with `IafAISvc.createMcpTools`.

Each MCP tool points at a script method:

```js
{
  _name: 'BuildChartSpec',
  _schema: { /* JSON schema the LLM sees */ },
  _script: {
    _userType: 'chart_tools_scripts',
    _scriptName: 'buildChartSpec'
  }
}
```

The script file must be uploaded to the project first with `_userType: 'chart_tools_scripts'`. Then `setupAll` can register the six MCP wrappers that reference it.

Every method in `07-chartToolsScripts.mjs` returns the same envelope:

```json
{ "ok": true, "data": {} }
```

or:

```json
{ "ok": false, "error": "human readable reason", "details": {} }
```

That makes agent prompts and tests simpler: success reads `data`, failure returns `{ "_chartData": null, "explanation": "..." }`.

## The MCP auth secret (per project, no gate)

The chart and predictive agents do not call the six MCP tools through the LEGACY tool registry. They reach them through a self-referential `ExternalMCPServerConfig` (`chart_tools_mcp_self`) that the AI Service uses to call its own MCP endpoint:

```
chart agent  →  _externalMcpServers ['chart_tools_mcp_self']
             →  ExternalMCPServerConfig
             →  /aisvc/api/v1/stateless/mcp/tools?nsfilter=<NS>&_type=user_mcp_tool
             →  user_mcp_tool registered by createChartMcpTools
             →  Item Service script (07-chartToolsScripts.mjs)
```

That outbound call needs an `Authorization` header. The config doesn't store credentials inline — it references a Passport secret by name:

```js
_connection: {
  _url: mcpUrl,
  _headers: {
    Authorization: { type: 'secret', value: 'AIA_CHART_MCP_AUTH' },
  },
}
```

### Where the secret lives, and the API key scope

Keep two distinct things separate:

- **The API key / `Basic <base64>` value.** When you create the API key in the Console App you **assign it to a namespace**. Choose the **Application namespace** the new project will live under: a key scoped there can reach every child project's MCP endpoint (`nsfilter=<childNS>`), so the same key (and the `Basic <base64>` value built from it) works for every project under that application. You don't need a new key per project.
- **The secret record** (`_name: AIA_CHART_MCP_AUTH`) that the `chart_tools_mcp_self` config resolves by name. Store it in the project's own namespace. Project Maker uploads it for you, exactly like `OPENAI_API_KEY`, from the value entered in the Project Create UI via `_uploadMcpAuthSecret`. The same `Basic` value can be reused for every project.

> **Two load-bearing decisions at API Key generation: environment, then namespace.** **Sandbox and Production are isolated environments** with separate Passport stores — a Sandbox API key cannot authenticate against a Production project (and vice versa), so the environment you generate the key in must match the environment the project will live in. **And the Namespace dropdown** in the Console App's API Key modal must be set to the Application namespace this project belongs to; generating the key against a sibling/unrelated namespace will let project creation and AIA setup finish cleanly (secret uploads, MCP config is created, all 8 agents/teams are created), but at conversation time the aisvc's call to `/aisvc/api/v1/stateless/mcp/tools?nsfilter=<childNS>` is rejected by Passport with a 401/403 because the credential's scope does not cover the child. Either mistake surfaces the same way: every chart and predictive widget fails to load while the chat assistants work normally. Recovery is to regenerate the API key in the correct environment + namespace and re-upload the secret with `uploadMcpAuthSecret`.

Console App links — generate the API key in the **same environment** as the project, then come back to the Project Maker UI to paste the ID + Secret:

- Sandbox: [`https://sandbox-api.invicara.com/passportsvc/api/accounts#authenticator`](https://sandbox-api.invicara.com/passportsvc/api/accounts#authenticator)
- Production: [`https://api.invicara.com/passportsvc/api/accounts?continue#authenticator`](https://api.invicara.com/passportsvc/api/accounts?continue#authenticator)

### The two failure modes

Both surface as "the dashboard chart/predictive widgets don't work" but the diagnosis and fix differ. The chat assistants are unaffected by either.

1. **Secret missing in this project's namespace** — happened when no MCP API key was provided at project create (no longer possible from the Project Maker UI, which now treats the fields as required; still possible via direct script invocation or from projects created before this gating). Symptom: the chart widget shows a server-side "no MCP server config could authenticate" error and the Project Maker run log carries an end-of-run advisory at STEP 28 listing the recovery flow. Fix: `Project Maker > uploadMcpAuthSecret { mcpAuthHeader: "Basic ..." }` against the failing project, then `completeAiSetup` if you want to refresh agents.
2. **Secret present, but the API key cannot authenticate against this project** — the upload succeeds (because Passport happily stores any `Basic <base64>` you give it), the MCP config is created, agents/teams provision, and the run log shows no advisory. Symptom: chart/predictive widgets fail at conversation time. In the browser network panel you'll typically see a 401 or 403 on the aisvc's outbound MCP fetch — that's the give-away, because the secret-missing case fails differently. Two common causes, both at API key generation time: (a) the key was generated in a **different environment** than the project (Sandbox key against a Production project, or vice versa — Sandbox and Production are isolated Passport stores), or (b) the key was generated against a **sibling/unrelated namespace** instead of the project's Application namespace. Fix in both cases: regenerate the API key in the Console App, this time with the correct environment + Application namespace, build the new `Basic` value, and run `uploadMcpAuthSecret` again against the project (the helper detects the existing secret and rotates the value rather than throwing a 409). Re-test.

### Generating the value (enter the API key, or build the header yourself)

There is no platform API to mint an API key, so create a **Twinit API Key** in the Console App (Authenticator & Access > API Keys) scoped to the Application namespace **once**. The easiest path: enter that key's **ID** and **Secret** into the Project Maker UI's MCP Tools fields — the UI base64-encodes them into the `Basic <base64>` header (`'Basic ' + btoa(`${id}:${secret}`)`) and Project Maker stores it in the new project at STEP 26b via `_uploadMcpAuthSecret`. If you'd rather build the header yourself (to pass to `uploadMcpAuthSecret` for an existing project, or to POST directly via the curl recovery flow below), use the block below — the same value authenticates any manual upload and is what the self-referential MCP server config sends back to the AI Service.

```bash
# Optional — only if you want to build the header by hand instead of entering
# the API Key ID + Secret in the Project Maker UI. The resulting Basic header
# value is reusable for every project under the application namespace.

APIKEY_ID="<apiKeyId>"             # Console App > Authenticator & Access > API Keys (scoped to the Application NS)
APIKEY_SECRET='<secretKey>'

# Basic auth header value — pass to uploadMcpAuthSecret for an existing project.
HEADER_VALUE="Basic $(printf '%s' "$APIKEY_ID:$APIKEY_SECRET" | base64 | tr -d '\n')"
echo "$HEADER_VALUE"

unset APIKEY_ID APIKEY_SECRET HEADER_VALUE
```

Project Maker uploads it for you (per project) as `_userType: system_secrets` into the **new project's** namespace, so the AI Service can resolve it from the MCP server config. To set it on an **existing** project, run `Project Maker > uploadMcpAuthSecret` with `{ mcpAuthHeader: "<Basic ...>" }` (it writes the secret into that project's own namespace via `IafPassSvc.createSecrets`), or POST directly to the Passport secret service with `nsfilter=<thatProjectNS>` and `_namespaces: ["<thatProjectNS>"]`.

The Project Maker UI now treats the MCP API Key ID + Secret as **required at create** — the Create button is disabled until they (or a pasted pre-built `Basic ...` value) are provided alongside the OpenAI key. The script-side pipeline still does not gate at the orchestrator level: `_aiaCreateSelfReferentialMcpServer` always creates the `chart_tools_mcp_self` config and `_setupAiTeams` always creates all 8 agents/teams, so the per-project `uploadMcpAuthSecret` + `completeAiSetup` recovery path keeps working for legacy projects or for direct script invocations that supply no MCP fields. See [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md) for the operator recovery flow.

## The six chart tools

### `GetTelemetrySeriesForChart`

Purpose: demo BMS telemetry from `bms_sensor_points_coll`.

Typical input:

```json
{
  "sensorIds": ["CO2-NW-MR1"],
  "days": 7,
  "aggregation": "daily_mean",
  "spaceName": "Meeting Room 1",
  "sensorType": "co2"
}
```

Output data:

```json
{
  "type": "line",
  "labels": ["2026-03-01"],
  "series": [{ "id": "CO2-NW-MR1", "label": "CO2-NW-MR1", "unit": "ppm", "data": [740] }],
  "aggregation": "daily_mean",
  "sourceCount": 1
}
```

The agent maps `series` to `datasets` and then calls `BuildChartSpec`.

### `GetSkySparkTelemetrySeriesForChart`

Purpose: live SkySpark telemetry for the Exchange / Iput building path.

It mirrors `GetTelemetrySeriesForChart` but uses `pointIds` and optional `equipName` instead of demo BMS `sensorIds` / `spaceName`.

Typical input:

```json
{
  "pointIds": ["AHU-1-SAT"],
  "days": 14,
  "aggregation": "daily_mean",
  "equipName": "AHU-1"
}
```

Use this only for the SkySpark dashboard agent and SkySpark chat charting. Keeping it separate from the demo BMS tool avoids a single overloaded telemetry tool with too many branching rules.

### `AggregateItemsForChart`

Purpose: categorical charts from Item Service collections.

Typical input:

```json
{
  "collection": "ai_demo_assets_coll",
  "groupBy": "Status",
  "agg": "count",
  "sortBy": "value_desc",
  "limit": 8
}
```

Output data:

```json
{
  "labels": ["Active", "Warning", "Critical"],
  "values": [12, 5, 2],
  "total": 19
}
```

The general chart agent uses it for bar, pie, donut, and funnel charts.

### `CrossReferenceItemsForChart`

Purpose: paired and multi-metric charts.

Scatter mode:

```json
{
  "mode": "scatter",
  "collection": "ai_demo_assets_coll",
  "scatterX": "AgeYears",
  "scatterY": "EnergyUse",
  "labelField": "Name"
}
```

Radar mode:

```json
{
  "mode": "radar",
  "collection": "ai_demo_assets_coll",
  "groupBy": "dtCategory",
  "metrics": [
    { "field": "count", "agg": "count", "label": "Count" },
    { "field": "EnergyUse", "agg": "avg", "label": "Avg Energy" }
  ]
}
```

### `BuildChartSpec`

Purpose: build and validate the final renderer-facing `_chartData` object.

Typical input:

```json
{
  "type": "bar",
  "title": "Assets by Status",
  "xLabel": "Status",
  "yLabel": "Count",
  "labels": ["Active", "Warning"],
  "datasets": [{ "label": "Assets", "data": [12, 5] }]
}
```

Validation rules include supported chart type, non-empty labels and datasets, aligned label/data lengths, and numeric-or-null data values. If this tool rejects the input, the agent should not repair values manually; it should return a clear explanation.

### `RunForecast`

Purpose: deterministic time-series forecasting for prediction widgets.

Typical input:

```json
{
  "sourceChartData": {
    "type": "line",
    "title": "Electricity Usage",
    "labels": ["2026-03-01", "2026-03-02", "2026-03-03"],
    "datasets": [{ "label": "Historical", "data": [100, 104, 109] }]
  },
  "horizon": 30,
  "algorithm": "auto",
  "scenario": {
    "netMultiplier": 0.85,
    "closureOverrides": [{ "date": "2026-04-10", "factor": 0.1 }]
  }
}
```

Output data contains `chartData` plus `meta`. `chartData` is a complete line chart with four datasets: Historical, Predicted, Upper Bound, and Lower Bound. The method selects linear regression, Holt smoothing, or Holt-Winters based on input and algorithm settings, then applies Gaussian residual bounds and scenario adjustments.

## Strict JSON envelope

Hidden dashboard chart agents return:

```json
{
  "_chartData": {},
  "explanation": "Short explanation for the user.",
  "_toolsCalled": ["AggregateItemsForChart", "BuildChartSpec"]
}
```

The predictive agent additionally carries `_runMeta` — a verbatim copy of the `meta` object `RunForecast` returns (algorithm, period, residualStd, scenarioApplied, netMultiplier, closureCount):

```json
{
  "_chartData": {},
  "explanation": "Holt-Winters forecast with weekly cycle ...",
  "_toolsCalled": ["RunForecast"],
  "_runMeta": { "algorithm": "holt_winters", "period": 7, "residualStd": 12.4, "scenarioApplied": true, "netMultiplier": 0.85, "closureCount": 0 }
}
```

No markdown, no code fence, and no prose before or after the object. Chat agents are different: they can still mix prose with an optional fenced `_chartData` block for `ChatChartRenderer`.

`_toolsCalled` and `_runMeta` are **additive echo fields** used by the dashboard's Widget History panel (the `runTrace.toolsCalled` / `runTrace.toolMeta` fields). They are required by the Phase 3 agent prompt, but the frontend tolerates missing values — older agents that pre-date the prompt refresh still parse and render cleanly. They do not affect chart rendering or validation; they are pure observability echoes the agent emits because the AI Service does not expose per-tool-call traces to the client.

The frontend parser order in `widgetChartService.js` is:

1. `parseStrictJsonReply` (returns `{ chartData, explanation, runMeta, toolsCalled }`)
2. one auto-retry asking for strict JSON
3. legacy fenced `_chartData` extraction as a rollout safety net

## Adding a seventh tool

Use this checklist:

1. Add a method to `07-chartToolsScripts.mjs`. Keep the signature `(input, libraries, ctx)` and return `{ ok, data }` or `{ ok: false, error, details }`.
2. Add a JSON schema entry to `createChartMcpTools` in `04-setupAITeams.mjs`. Make required fields explicit and descriptions short enough for the LLM to use.
3. Point `_script._userType` at `chart_tools_scripts` and `_script._scriptName` at the new method name.
4. Add the tool name to exactly the agents that need it. Do not give every agent every tool by default.
5. Update the agent's `_toolsCalled` example in its prompt so the LLM has the new tool name as a known option (e.g. `["MyNewTool", "BuildChartSpec"]`). The frontend uses this echo verbatim — invented or renamed tool names will surface in Widget History as-is, which is a useful signal that the agent is confabulating.
6. If the new tool returns a `meta` object worth surfacing in the UI (like `RunForecast` does), add a similar `_runMeta` echo to the agent that uses it. Read `runMeta` from `parseStrictJsonReply`'s return and add it to `runTrace.toolMeta` in `widgetChartService.js`. The `formatRunTraceBullets` helper in `AiaDialog.jsx` can then surface it as a new bullet.
7. Add a tool-level test in `05-testAITeams.mjs` that calls the script method directly with a known input and at least one rejection case.
8. Add an agent-level prompt test that proves the LLM selects the tool correctly **and** echoes its name in `_toolsCalled`.
9. Run `setupAll` in a dev workspace and confirm the tool appears in the returned MCP tool list.

## Common failure modes

- **Script not uploaded.** `setupAll` can register MCP wrappers only after `07-chartToolsScripts.mjs` has been uploaded with `_userType: 'chart_tools_scripts'`.
- **Wrong `_scriptName`.** The MCP tool exists, but calls fail because the uploaded script object does not expose that method name.
- **Schema too vague.** The LLM picks the tool but passes unusable arguments. Tighten `required`, `enum`, and field descriptions.
- **Tool returns raw chart data instead of an envelope.** Agents and tests expect `{ ok, data }` or `{ ok: false, error }`.
- **Agent hand-authors JSON after the tool call.** Chart agents should pass tool outputs into `BuildChartSpec` and return that result. They should not recompute arrays.
- **Permissions or namespace mismatch.** If tools work in one project but fail in another, the most common cause is that the `AIA_CHART_MCP_AUTH` Passport secret doesn't resolve for the failing project. Verify it's reachable — `getSecrets({ _name: 'AIA_CHART_MCP_AUTH' }, ctx)` against that project should return one entry; if not, add it per-project (`uploadMcpAuthSecret`) or assign the API key to the application namespace so it covers child projects. Also check the agent's `_namespaces`, the API key's namespace scope, and any MCP permissions on the project. See [The MCP auth secret (per project, no gate)](#the-mcp-auth-secret-per-project-no-gate).

---

## Source files referenced

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - six script methods and the JS forecast library.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - MCP tool registration and agent wiring.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs) - strict JSON and tool-level tests.
- Twinit AI Service API documentation at [twinit.dev](https://twinit.dev), APIs v5.1, especially MCP Tools and JavaScript Script Engine.

## See also

- [Chapter 03 - Agent prompt pattern](./03-agent-prompt-pattern.md)
- [Chapter 08 - Structured outputs and charts](./08-structured-outputs-charts.md)
- [Chapter 11b - Predictive case study](./11b-predictive-case-study.md)
