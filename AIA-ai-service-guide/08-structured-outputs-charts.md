# Chapter 08 - Structured outputs and charts

*The `_chartData` contract for dashboard widgets and chat charts after MCP Tools v2.*

---

## Contents

- [Two output contracts](#two-output-contracts)
- [Dashboard contract: strict JSON](#dashboard-contract-strict-json)
- [Chat contract: prose plus optional chart](#chat-contract-prose-plus-optional-chart)
- [Validation ownership](#validation-ownership)
- [Parser order](#parser-order)

---

## Two output contracts

MCP Tools v2 deliberately separates dashboard widgets from chat responses.

Dashboard chart agents are hidden and programmatic. They return one strict JSON object that `widgetChartService.js` parses directly.

Chat agents are user-facing. They can answer in prose and optionally include an inline fenced `_chartData` block that `ChatChartRenderer.jsx` extracts.

Both contracts still feed the same renderer-facing shape:

```json
{
  "type": "line",
  "title": "Example",
  "xLabel": "Date",
  "yLabel": "Value",
  "labels": ["2026-03-01"],
  "datasets": [{ "label": "Series", "data": [1] }]
}
```

## Dashboard contract: strict JSON

Hidden chart teams return exactly this envelope:

```json
{
  "_chartData": {
    "type": "bar",
    "title": "Assets by Status",
    "labels": ["Active", "Warning"],
    "datasets": [{ "label": "Assets", "data": [12, 5] }]
  },
  "explanation": "The chart groups assets by current status.",
  "_toolsCalled": ["AggregateItemsForChart", "BuildChartSpec"]
}
```

The predictive agent additionally carries `_runMeta`, a verbatim copy of `RunForecast.meta`:

```json
{
  "_chartData": { "type": "line", "...": "..." },
  "explanation": "Holt-Winters forecast with weekly cycle ...",
  "_toolsCalled": ["RunForecast"],
  "_runMeta": {
    "algorithm": "holt_winters",
    "period": 7,
    "residualStd": 12.4,
    "scenarioApplied": true,
    "netMultiplier": 0.85,
    "closureCount": 0
  }
}
```

Rules:

- The first non-whitespace character should be `{`.
- The last non-whitespace character should be `}`.
- No markdown fences.
- No prose before or after the object.
- If the tool fails or no data exists, return `{ "_chartData": null, "explanation": "..." }`.
- `_toolsCalled` lists the MCP tool names the agent invoked this turn, in call order. Echoed verbatim by the agent — never invented.
- `_runMeta` is the verbatim `meta` object from `RunForecast` for the predictive agent; chart agents return `null` or omit it. The agent is instructed not to modify, drop, paraphrase, or reshape its fields.

The chart payload should be the result of `BuildChartSpec` or `RunForecast`, not hand-written by the agent. The `_toolsCalled` and `_runMeta` echoes are additive — frontend code tolerates missing values, so older agents that pre-date the Phase 3 prompt refresh still parse and render cleanly.

## Chat contract: prose plus optional chart

Chat agents can still emit:

````
The chart above shows the last week of CO2 readings.

```json
{
  "_chartData": {
    "type": "line",
    "title": "CO2 - Meeting Room 1",
    "labels": ["2026-03-01", "2026-03-02"],
    "datasets": [{ "label": "CO2-NW-MR1", "data": [740, 755] }]
  }
}
```
````

This is intentionally different from dashboard widgets because chat messages are primarily text and charts are optional enrichments.

## Validation ownership

In v1, chart integrity lived mostly in prompt text: "make labels and data the same length", "use numbers", "do not return empty arrays". In v2, validation moves into code:

- `BuildChartSpec` rejects unsupported chart types, empty labels, missing datasets, length mismatches, and non-numeric values.
- `RunForecast` rejects non-line or too-short source data and returns aligned prediction datasets.
- `validateChartData` remains in the frontend as a final safety net before rendering or saving.

The agent still has response-format rules, but it no longer owns chart arithmetic or JSON structure.

## Parser order

`requestChartFromPrompt` in `widgetChartService.js` now parses hidden chart output in this order:

1. `parseStrictJsonReply(output)` for the v2 envelope.
2. `requestStrictJsonRetry(...)` once if the first reply is malformed.
3. `extractChartDataFromOutput(output)` as a temporary legacy fallback for fenced JSON.

The legacy fallback should be rare. During verification, watch for this warning:

```text
[widgetChartService] strict-JSON parse failed; fell back to legacy fenced-JSON extractor
```

If it appears for hidden dashboard agents, the relevant agent prompt or tool flow needs attention.

`parseStrictJsonReply` also surfaces the additive `_runMeta` and `_toolsCalled` fields when present on the parsed object, so callers can persist them on the saved widget's `runTrace` without re-walking the conversation. Both fields are optional — `parseStrictJsonReply` returns `runMeta: null` / `toolsCalled: null` when the agent omits them, and the dashboard tolerates that everywhere.

---

## Source files referenced

- [`app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js`](../app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js) - strict JSON parser, one-shot retry, and legacy fallback.
- [`app/ipaCore/components/AIAssistantChat/ChatChartRenderer.jsx`](../app/ipaCore/components/AIAssistantChat/ChatChartRenderer.jsx) - chat-side loose parser.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - hidden chart agent response contracts.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - `BuildChartSpec` and `RunForecast`.

## See also

- [Chapter 03 - Agent prompt pattern](./03-agent-prompt-pattern.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
