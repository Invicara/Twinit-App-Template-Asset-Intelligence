# Chapter 03 - Agent prompt pattern

*The prompt patterns for conversational chat agents and strict, tool-first dashboard chart agents.*

---

## Contents

- [Two prompt families](#two-prompt-families)
- [Tool-first chart agent pattern](#tool-first-chart-agent-pattern)
- [Chat agent pattern](#chat-agent-pattern)
- [Specialise, don't overload](#specialise-dont-overload)
- [Where prompts get reused](#where-prompts-get-reused)

---

## Two prompt families

MCP Tools v2 split the template prompts into two families.

**Chat agents** still use the older, fuller pattern:

```text
ROLE -> WORKFLOW -> DATA MODEL -> RELATIONSHIPS -> RESPONSE RULES -> CHART RULES -> NEGATIVE EXAMPLES
```

They speak to users directly and may mix prose with optional chart blocks.

**Hidden dashboard chart agents** use a shorter pattern:

```text
ROLE -> TOOL-FIRST PROTOCOL -> DATA MODEL HINTS -> STRICT JSON RESPONSE FORMAT -> FALLBACK TOOLS
```

They are parsed programmatically. They should not sound conversational and should not hand-author chart arrays. Their job is to call the right MCP tools and return the result.

## Tool-first chart agent pattern

The Chart Telemetry Agent is the reference shape:

```text
ROLE:
You are a Chart Telemetry Agent - a specialist that produces dashboard widget chart data from BMS sensor and telemetry data. You are HIDDEN from end users; your reply is parsed programmatically by the dashboard.

TOOL-FIRST PROTOCOL (mandatory):
1. Call GetTelemetrySeriesForChart with the appropriate filters.
2. Call BuildChartSpec with type, title, axes, labels, and datasets.
3. Return the BuildChartSpec result as _chartData inside the strict JSON envelope.
Do NOT compute averages, filter dates, round, or reshape values yourself.

RESPONSE FORMAT - STRICT JSON ONLY:
{ "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary" }
```

The important parts:

- The prompt says which MCP tools to call and in what order.
- The prompt explicitly tells the agent not to perform deterministic work.
- The output contract is a single JSON object, not markdown.
- Data integrity rules are mostly gone from the prompt because `BuildChartSpec` enforces them.

The Predictive Agent is even smaller: parse the JSON payload in the user message, call `RunForecast`, and return its `chartData` as `_chartData`.

## Chat agent pattern

Chat agents keep the broader prompt because they answer open-ended questions. They still need system-tool workflow guidance, collection names, relationship hints, response tone rules, and negative examples that prevent raw platform metadata from leaking into user-facing answers.

They may still emit charts in prose:

````
Text explanation...

```json
{ "_chartData": { "type": "line", "labels": [], "datasets": [] } }
```
````

That contract is intentionally looser than hidden dashboard agents because `ChatChartRenderer` is built to find optional inline charts inside normal chat responses.

## Specialise, don't overload

The template uses separate hidden chart agents for Telemetry, General, SkySpark, and Predictive. Each has a narrow tool inventory:

- Telemetry: `GetTelemetrySeriesForChart`, `BuildChartSpec`
- General: `AggregateItemsForChart`, `CrossReferenceItemsForChart`, `BuildChartSpec`
- SkySpark: `GetSkySparkTelemetrySeriesForChart`, `BuildChartSpec`
- Predictive: `RunForecast`, `BuildChartSpec`

The split keeps prompts short and tool routing clear. It also makes tests sharper: each strict-JSON test proves one agent picks its expected tool path.

## Where prompts get reused

For this v2 work, the standalone setup script is the source being updated:

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs)

Project Maker sync is intentionally separate follow-up work. Until that sync lands, new factory-created projects may not receive the MCP Tools v2 prompts automatically. Existing projects can be updated by uploading `07-chartToolsScripts.mjs` and running `04-setupAITeams.mjs > setupAll`.

---

## Source files referenced

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - current v2 agent prompts and tool assignments.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - deterministic tool implementations the chart prompts rely on.

## See also

- [Chapter 08 - Structured outputs and charts](./08-structured-outputs-charts.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
