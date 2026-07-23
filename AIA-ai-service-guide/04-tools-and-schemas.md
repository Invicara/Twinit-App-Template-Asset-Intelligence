# Chapter 04 - Tools and schemas

*How to pick between the system query tools, and why schemas are mandatory rather than nice-to-have.*

---

## Contents

- [The four tools we use](#the-four-tools-we-use)
- [Custom MCP chart tools](#custom-mcp-chart-tools)
- [Picking a tool](#picking-a-tool)
- [Why schemas are non-optional](#why-schemas-are-non-optional)
- [Designing `_itemTypes` and `_relationshipTypes` for the LLM](#designing-_itemtypes-and-_relationshiptypes-for-the-llm)
- [How `_enum` and `_description` shape output](#how-_enum-and-_description-shape-output)
- [Common schema mistakes](#common-schema-mistakes)

---

Four system tools cover the vast majority of open-ended read scenarios in this template: `GetSchemaDefinitionsTool` exposes the schema to the agent, `GetNamedUserItemsTool` resolves a collection by `_userType`, `GetRelatedItemsTool` queries items inside a known collection, and `GraphQueryTool` traverses relationships across collections. Choosing between the last two is a question of how many hops the answer requires.

Dashboard chart generation now also uses six custom MCP chart tools. Those are not generic query helpers; they are typed, script-backed operations for deterministic chart work.

Schemas are the ingredient that makes any of these tools usable in practice. Without a schema definition the LLM has no way to know what fields a `BMSComponent` has or which collections it relates to, and the queries the tools generate either come back empty or hallucinate field names. The schema design choices — particularly `_enum` and `_description` — materially changed the quality of generated queries. The schema lives in two source files that must be kept in sync: the `_AIA_ITEM_TYPES` / `_AIA_READING_TYPES` / `_AIA_SCHEMA_DEFINITION` constants inlined into [`../setup/scripts/Project Maker.mjs`](../setup/scripts/Project%20Maker.mjs) (production source for newly-created projects) and the standalone [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs) (the dev-iteration mirror).

## The four tools we use

- **`GetSchemaDefinitionsTool`** - returns the project's schema so the agent knows what fields exist on each `_itemType`. Always step 1 in our agent workflows.
- **`GetNamedUserItemsTool`** - resolves a collection by `_userType` to a `_userItemId` that the other tools need.
- **`GetRelatedItemsTool`** - queries items in a single collection, supports MongoDB-style operators (`$regex`, `$gt`, `$in`, etc.).
- **`GraphQueryTool`** - traverses relationships across multiple collections, used for any prompt that crosses a `_relationshipType`.

## Custom MCP chart tools

MCP Tools v2 adds these custom tools for hidden dashboard chart agents:

| Tool | Used by | Purpose |
|------|---------|---------|
| `GetTelemetrySeriesForChart` | Chart Telemetry | BMS demo time-series data, aligned and aggregated |
| `GetSkySparkTelemetrySeriesForChart` | Chart SkySpark | Live SkySpark time-series data |
| `AggregateItemsForChart` | Chart General | Bar, pie, donut, and funnel aggregations |
| `CrossReferenceItemsForChart` | Chart General | Scatter and radar data |
| `BuildChartSpec` | All hidden chart agents | Final `_chartData` construction and validation |
| `RunForecast` | Predictive | Single-turn deterministic forecast chart |

These tools are implemented in [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) and registered in `createChartMcpTools` inside [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs). See [Chapter 12](./12-mcp-tool-design.md) for schemas, sample inputs, and the add-a-tool checklist.

## Picking a tool

A small decision tree, with a worked example for each branch:

- **Single collection** ("Show me all CCTV cameras"): the answer comes from one collection (`ai_demo_assets_coll`). The agent uses `GetNamedUserItemsTool` to resolve the collection, then `GetRelatedItemsTool` with a `dtType` filter.
- **One or more hops** ("Which sensors are in Meeting Room 1?"): the answer crosses a relationship (`Space -> hasSensor -> SensorDataPoint`). The agent uses `GraphQueryTool` so it can traverse rather than running two separate queries and joining client-side.
- **Always include `GetSchemaDefinitionsTool` and `GetNamedUserItemsTool`.** The first lets the agent see the data model so it knows which fields exist; the second lets it resolve a collection name to a `_userItemId` it can pass to the other tools. Without these two, every prompt fails before it gets to the picking step.

Every chat agent in this template lists all four system tools. Hidden chart agents list only the system tools they need as fallbacks plus their custom MCP chart tools.

## Why schemas are non-optional

The Twinit documentation states that schema definitions are mandatory for the query tools. In practice this means: no schema, no usable agent. The Item Service itself is happy without schemas, but `GetRelatedItemsTool` and `GraphQueryTool` need them to translate natural language into a valid query. (Twinit's underlying query generators are sometimes referred to as `RelatedQueryTool` and `GraphQueryTool` in the documentation; the tools we equip on agents are `GetRelatedItemsTool` and `GraphQueryTool`.)

## Designing `_itemTypes` and `_relationshipTypes` for the LLM

The BMS schema in [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs) (or the matching `_AIA_ITEM_TYPES` constant inlined into [`../setup/scripts/Project Maker.mjs`](../setup/scripts/Project%20Maker.mjs)) is the worked example. See `BMSComponent` for an `_itemType` that uses `_enum` on `componentType`, and `hasComponent` (with its `_isInverse` partner) for a `_relationshipType`. Reading the file alongside this chapter is faster than re-explaining it here.

## How `_enum` and `_description` shape output

`_enum` constrains the LLM's filter values to known options - critical for typed fields like `componentType`. `_description` is what the LLM reads when it has to decide whether a field is relevant to a prompt; vague descriptions produce vague queries. The BMS component description in our schema deliberately spells out what each enum value means in one sentence, which is more verbose than feels natural but visibly improved query quality.

## Common schema mistakes

Omitting `_relationshipTypes` and then wondering why `GraphQueryTool` returns nothing; using vague `_description` text that the LLM then interprets liberally; forgetting to update collections to reference the new `_itemTypes` after the schema is uploaded (`updateNamedUserItem` step in `03-schemaDefinitions.mjs`).

---

## Source files referenced

- [`setup/scripts/Project Maker.mjs`](../setup/scripts/Project%20Maker.mjs) (and the mirror [`setup/template packages/managerSrc/scripts/Project Maker.mjs`](../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs)) - **production source** for newly-created projects: the `_AIA_ITEM_TYPES`, `_AIA_READING_TYPES`, `_AIA_SCHEMA_DEFINITION`, `_AIA_COLLECTION_ITEM_TYPE_MAP`, and `_AIA_NAME_BASED_ITEM_TYPE_MAP` constants, applied by the `_applySchemaDefinitions` helper.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs) - standalone mirror for dev iteration and manual re-runs. Same `_itemTypes`, `_readingTypes`, and `_relationshipTypes` as the inlined version; must be kept in sync.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) (and its inlined `_AIA_*_AGENT_BG` counterparts in `Project Maker.mjs`) - agents that list these tools in `_tools`.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - script methods behind the custom MCP chart tools.
- Twinit Item Service schema documentation at [twinit.dev](https://twinit.dev)

## See also

- [Chapter 03 - Agent prompt pattern](./03-agent-prompt-pattern.md)
- [Chapter 05 - Knowledge bases](./05-knowledge-bases.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
