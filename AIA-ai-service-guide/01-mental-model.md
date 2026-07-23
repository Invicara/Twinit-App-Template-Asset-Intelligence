# Chapter 01 - Mental model

*The Twinit AI Service primitives and how they map onto this template's eight teams, one knowledge base, and six custom MCP chart tools.*

---

## Contents

- [The six primitives we use](#the-six-primitives-we-use)
- [Identity vs behaviour](#identity-vs-behaviour)
- [Our 8-agent / 8-team / 1-KB / 6-MCP layout](#our-8-agent--8-team--1-kb--6-mcp-layout)
- [Resource hierarchy diagram](#resource-hierarchy-diagram)

---

The Twinit AI Service has a small core vocabulary: **Conversation**, **Team**, **Agent**, **Tool**, and **Knowledge Base**. MCP Tools v2 adds one more practical distinction for this template: **custom MCP tools**, which are typed wrappers around uploaded JavaScript script methods.

Once you can separate identity fields (`_userType`, `_namespaces`) from behaviour fields (`_background`, `_tools`, `_flow`, `_knowledgebases`, `_script`), the whole system becomes easier to reason about. Chat agents can stay conversational. Hidden dashboard agents can become strict, tool-first workers that return machine-readable chart data.

## The six primitives we use

A **Conversation** is one stateful chat session between a user and a team. It is created by `IafAISvc.createConversation` and continues as long as the same `_id` is sent on each turn.

A **Team** is the container the frontend targets through `_teamId`. Every team has an `_agents` array and a `_flow`. In this template every team is single-agent, which keeps routing predictable.

An **Agent** is a role with a model, an `_background`, `_tools`, and optional `_knowledgebases`. Chat agents use long conversational prompts. Hidden chart agents use short tool-first prompts and strict JSON output contracts.

A **System Tool** is a built-in AI Service capability such as `GetSchemaDefinitionsTool`, `GetNamedUserItemsTool`, `GetRelatedItemsTool`, or `GraphQueryTool`. Chat agents still rely on these heavily.

A **Custom MCP Tool** is a project-defined tool registered with `IafAISvc.createMcpTools`. In this template each custom tool points at a method in `07-chartToolsScripts.mjs` through `_script: { _userType, _scriptName }`. The chart agents use these tools for deterministic data access, aggregation, chart validation, and forecasting.

A **Knowledge Base** is a vectorised file made available to an agent through `_knowledgebases`. This template uses one optional Telemetry Reference Guide KB.

## Identity vs behaviour

Two fields establish a resource's identity:

- **`_userType`** is the stable identifier agents and scripts are referenced by.
- **`_namespaces`** scopes resources to a project.

Behaviour fields are expected to change during iteration:

- **`_background`** defines agent behaviour and response contract.
- **`_tools`** lists system tools and MCP tools the agent may call.
- **`_script`** on an MCP tool points to uploaded JavaScript source.
- **`_knowledgebases`** lists KBs the agent can search.
- **`_flow`** defines team routing.
- **`_config`** sets model and provider.

If you change an identity field, update every resource that references it. If you change behaviour, re-run `setupAll` and the v2 tests.

## Our 8-agent / 8-team / 1-KB / 6-MCP layout

| Team `_name` | Agent `_userType` | Surface | What it does |
|--------------|-------------------|---------|--------------|
| Telemetry Assistant | `telemetry_assistant_agent` | Chat | Answers BMS sensor and telemetry questions, optionally using the Telemetry Reference Guide KB |
| General Assistant | `general_assistant_agent` | Chat | Answers questions about assets, maintenance, and structural data |
| Raw Data Assistant | `raw_data_assistant_agent` | Chat | Returns full item-property detail without interpretation |
| SkySpark Assistant | `skyspark_assistant_agent` | Chat | Queries live SkySpark-sourced equipment and points |
| Chart Widget Team (Telemetry) | `chart_telemetry_agent` | Dashboard widget | Calls `GetTelemetrySeriesForChart` and `BuildChartSpec` for BMS charts |
| Chart Widget Team (General) | `chart_general_agent` | Dashboard widget | Calls `AggregateItemsForChart`, `CrossReferenceItemsForChart`, and `BuildChartSpec` |
| Chart Widget Team (SkySpark) | `chart_skyspark_agent` | Dashboard widget | Calls `GetSkySparkTelemetrySeriesForChart` and `BuildChartSpec` for live telemetry charts |
| Chart Widget Team (Predictive) | `predictive_analytics_agent` | Dashboard widget | Calls `RunForecast` for single-turn forecast widgets |

The four chat teams are visible in the chat selector. The four dashboard teams are hidden by `HIDDEN_TEAM_NAMES` in `AIAssistantChat.jsx`.

The six MCP chart tools are:

- `GetTelemetrySeriesForChart`
- `GetSkySparkTelemetrySeriesForChart`
- `AggregateItemsForChart`
- `CrossReferenceItemsForChart`
- `BuildChartSpec`
- `RunForecast`

## Resource hierarchy diagram

```mermaid
flowchart TB
    user[UserPrompt] --> conv[Conversation]
    conv --> team[Team]
    team --> agent[Agent]
    agent --> sysTools[SystemTools]
    agent --> mcpTools[CustomMcpTools]
    agent --> kb[KnowledgeBase]
    mcpTools --> scripts[chart_tools_scripts]

    subgraph chatTeams [Chat Visible Teams]
      tel[TelemetryAssistant]
      gen[GeneralAssistant]
      raw[RawDataAssistant]
      sky[SkySparkAssistant]
    end

    subgraph dashboardTeams [Dashboard Hidden Teams]
      ct[ChartTelemetry]
      cg[ChartGeneral]
      cs[ChartSkySpark]
      cp[ChartPredictive]
    end

    team -.- chatTeams
    team -.- dashboardTeams
```

---

## Source files referenced

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - standalone setup for eight agents, eight teams, and six MCP tools.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - script methods behind the MCP chart tools.
- [`app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx`](../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx) - `HIDDEN_TEAM_NAMES`.
- Twinit platform documentation at [twinit.dev](https://twinit.dev), APIs v5.1.

## See also

- [Chapter 03 - Agent prompt pattern](./03-agent-prompt-pattern.md)
- [Chapter 04 - Tools and schemas](./04-tools-and-schemas.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
