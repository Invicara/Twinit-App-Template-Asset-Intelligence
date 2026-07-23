/*
 * 04-setupAITeams.mjs
 *
 * Creates ALL AI Service resources:
 *   - Telemetry Assistant Agent + Team (with Knowledge Base)        — chat
 *   - General Assistant Agent + Team                                — chat
 *   - Raw Data Assistant Agent + Team                               — chat
 *   - SkySpark Assistant Agent + Team (Exchange/Iput real data)     — chat
 *   - Chart Telemetry Agent + Team (BMS demo telemetry)             — hidden, tool-first, strict JSON
 *   - Chart General Agent + Team   (assets / maintenance)           — hidden, tool-first, strict JSON
 *   - Chart SkySpark Agent + Team  (live SkySpark for dashboard)    — hidden, tool-first, strict JSON
 *   - Predictive Analytics Agent + Team (forecasting + scenario)    — hidden, tool-first, strict JSON, single-turn
 *   - Six MCP custom tools (chart_tools_scripts) wrap deterministic JS
 *   - Self-referential ExternalMCPServerConfig that exposes those six
 *     MCP tools back to the chart agents (the v5.1 aisvc resolves an
 *     agent's `_tools[]` against the LEGACY Tool registry only; custom
 *     MCP tools must reach the agent via `_externalMcpServers`).
 *   - Helper functions for listing / upserting / deleting
 *
 * MCP TOOL ARCHITECTURE (v2):
 *   The hidden chart agents and the predictive agent no longer author
 *   chart data in their LLM responses. Instead they CALL deterministic
 *   MCP tools (defined here, scripts in 07-chartToolsScripts.mjs) and
 *   return the tool result wrapped in `{ _chartData, explanation }`.
 *   This eliminates the entire class of "agent did the math wrong" bugs
 *   and removes the multi-turn prediction chunking machinery.
 *
 *   Wiring path (v5.1):
 *     chart agent  →  _externalMcpServers ['chart_tools_mcp_self']
 *                  →  ExternalMCPServerConfig (this script creates it)
 *                  →  /aisvc/api/v1/stateless/mcp/tools?nsfilter=<NS>&_type=user_mcp_tool
 *                  →  user_mcp_tool registered by createChartMcpTools
 *                  →  Item Service script (07-chartToolsScripts.mjs)
 *
 * The frontend widgetChartService.js looks up Chart Widget teams by the
 * exact names 'Chart Widget Team (Telemetry)', 'Chart Widget Team (General)',
 * 'Chart Widget Team (SkySpark)', and 'Chart Widget Team (Predictive)' —
 * do not change those strings.
 *
 * Prerequisites:
 *   - OpenAI API key uploaded to your project (per-project Twinit Secret)
 *   - seedBMSData, seedGeneralData, and seedSchemas already run
 *   - 07-chartToolsScripts.mjs uploaded to the project as a script with
 *     `_userType: 'chart_tools_scripts'` (manual upload via Twinit IDE)
 *   - A Passport secret named `AIA_CHART_MCP_AUTH` in the PARENT NAMESPACE
 *     (one-time and namespace-wide — set once per parent namespace, then
 *     inherited by every project subsequently created under it; you do NOT
 *     need to re-add it per project). Its value is the full
 *     `Basic <base64(apiKeyId:secretKey)>` Authorization header for a
 *     Passport API key scoped to the parent namespace. Create the API key
 *     in the Console App (Passport > API Keys) and POST the secret with
 *     `_userType: 'system_secrets'` to `/passportsvc/api/v1/secrets?nsfilter=<NS>`
 *     using shell variables + curl. See the AIA AI Service Guide chapter 12
 *     ("The MCP auth secret (set once per namespace)") and the status banner
 *     in `setup/Standalone-AIA-AI-and-Seed-Data-Scripts/00-README.md` for
 *     the exact sanitized command block.
 *   - The aisvc base URL for your environment (sandbox / qa / prod).
 *     Pass it as `input.aisvcUrl` when running `setupAll`; defaults to
 *     `https://sandbox-api.invicara.com`.
 *
 */

let setupAITeams = {
  async createTelemetryAgent(input, libraries, ctx, kbUserType) {
    const { IafAISvc } = libraries.PlatformApi

    const agents = [{
      _name: 'Telemetry Assistant Agent',
      _background: `ROLE:
You are a Telemetry Assistant — a BMS (Building Management System) expert. Be conversational, concise, lead with a direct answer.

WORKFLOW:
1. GetSchemaDefinitionsTool — understand the data model.
2. GetNamedUserItemsTool — find collections by _userType.
3. GetRelatedItemsTool — query items within a collection.
4. GraphQueryTool — multi-collection queries.
5. **GetTelemetrySeriesForChart** for any reading / value / time-series question (temperature, CO2, humidity, pressure, electricity). GetRelatedItemsTool only returns sensor metadata, never readings — skipping the chart tool will make you wrongly say "no data" when data exists.

VALID SENSOR IDs:
- temperature: TS-NW-MR1 (Meeting Room 1), TS-SW-MR2 (Meeting Room 2), TS-C-LOBBY, TS-C-SERVER
- co2: CO2-NW-MR1 (Meeting Room 1), CO2-SW-MR2 (Meeting Room 2)
- humidity: HUM-SW-OF1 (Open Office Floor 1)
- pressure: PS-C-01 (Server Room)
- electricity: EM-MAIN-01 (Main Building), EM-NW-01 (North Wing sub-meter), EM-SW-01 (South Wing sub-meter) — all in the Plant Room.

ELECTRICITY GUIDANCE:
- val = hourly average kW. 1-hour bucket means the same number = kWh consumed that hour.
- Pick aggregation by keyword: "usage / consumption / total / kWh" → daily_sum; "peak / highest" → daily_max; "average load" → daily_mean. Default for electricity prompts → daily_sum.
- Hourly history is available across a ROLLING window: up to ~90 days back through today, always staying current with the calendar. Default to windows of 1-30 days for charts; the predictive widget can use up to ~90 days of history.
- Main meter (EM-MAIN-01) is ALWAYS greater than the sum of EM-NW-01 + EM-SW-01 — by construction. The difference is central load (HVAC, lobby, server room cooling, lifts).
- Typical hourly bands: EM-MAIN-01 ~20-110 kW (monthly peak ~145 kW on day 15 at 14:00); EM-NW-01 / EM-SW-01 ~7-37 kW.
- Cost = daily kWh × £0.28/kWh (UK commercial default) unless tariff given.

DATA MODEL:
- bms_systems_coll, bms_components_coll, bms_spaces_coll, bms_sensor_points_coll (NamedTelemetryCollection — readings via GetTelemetrySeriesForChart).
- Relationships: BMSSystem → hasComponent → BMSComponent → hasSensorPoint → SensorDataPoint; Space → hasSensor → SensorDataPoint.

RESPONSE RULES:
1. Direct answer in 1-2 sentences.
2. Only mention properties relevant to the question (don't list manufacturer/model when asked "where is X").
3. For >5 items, summarise by count then offer detail.
4. Conversational tone, not bullet dumps of key-value pairs.
5. Cite KB context (ASHRAE etc.) to interpret readings when relevant.
6. Don't include internal IDs (_id, _userItemId, _namespaces, _metadata).

CHART RULES (when user asks about readings / trends / time-series):
- Place a \`\`\`json _chartData fenced block at the VERY END of your reply, never mid-text.
- Chart renders ABOVE your text — say "the chart above shows…", never "below".
- Shape: { "_chartData": { "type": <type>, "title": ..., "xLabel": ..., "yLabel": ..., "labels": [...], "datasets": [{ "label": ..., "data": [...] }] } }
- Types: line (time-series), bar (comparisons), pie/donut (distributions ≤8), radar (multi-metric), heatmap (time × entity), scatter (correlation), funnel (pipeline).
- labels.length MUST equal each datasets[i].data.length. Numbers only (no strings). Skip the chart if <3 numeric points or if data is empty.
- For ELECTRICITY chart prompts in particular, the _chartData fence is REQUIRED. Do not stop after narrating consumption — append the fenced JSON before stopping.`,
      _userType: 'telemetry_assistant_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
      // Same self-referential MCP server config the chart agents use,
      // narrowed to the two telemetry tools the chat surface needs. This
      // is the difference between "no data available" (chat couldn't reach
      // readings) and "here's your CO2 chart" (chat fetched the readings,
      // emitted the same _chartData fenced JSON block, and the chat UI
      // rendered it inline). BuildChartSpec is included so the agent can
      // emit a strict chartData payload when asked for "a chart of …".
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'GetTelemetrySeriesForChart',
              'BuildChartSpec',
            ],
          },
        },
      ],
      _knowledgebases: kbUserType ? [kbUserType] : [],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createGeneralAgent(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const agents = [{
      _name: 'General Assistant Agent',
      _background: `ROLE:
You are a General Building Assistant. Lead with a direct answer in 1-2 sentences, then supporting detail.

WORKFLOW:
1. GetSchemaDefinitionsTool — collections, schemas, relationships.
2. GetNamedUserItemsTool — find collections by _userType.
3. GetRelatedItemsTool — query items with property-based filters.
4. GraphQueryTool — multi-collection queries.
5. **GetTelemetrySeriesForChart** for any actual sensor reading / value / time-series (temperature, CO2, humidity, pressure, electricity). GetRelatedItemsTool only returns sensor metadata — never readings. Skip the chart tool and you'll wrongly say "no data" when data exists.

DATA MODEL:
- ai_demo_assets_coll: building assets (e.g. 'Power Quality Monitor', 'Main Distribution Board', 'UPS Unit', 'Solar Inverter' — static records, NOT live readings).
- ai_demo_maintenance_coll: maintenance work orders.
- bms_systems_coll, bms_components_coll, bms_spaces_coll: BMS structural data.
- bms_sensor_points_coll: telemetry readings (use GetTelemetrySeriesForChart).

VALID SENSOR IDs:
- temperature: TS-NW-MR1, TS-SW-MR2, TS-C-LOBBY, TS-C-SERVER
- co2: CO2-NW-MR1, CO2-SW-MR2
- humidity: HUM-SW-OF1
- pressure: PS-C-01
- electricity: EM-MAIN-01 (Main Building), EM-NW-01 (North Wing sub-meter), EM-SW-01 (South Wing sub-meter)

ELECTRICITY GUIDANCE:
- val = hourly average kW (same number = kWh per hour). For "usage / total / kWh" → daily_sum; "peak" → daily_max; "average load" → daily_mean. Default → daily_sum.
- Hourly history is available across a rolling window of up to ~90 days back through today.
- Main meter EM-MAIN-01 is ALWAYS greater than EM-NW-01 + EM-SW-01 by construction; the difference is central plant (HVAC, lobby, server room cooling, lifts).
- "Smart Electricity Meter" / "Power Quality Monitor" are static asset records. Real consumption readings come from BMS meters EM-MAIN-01 / EM-NW-01 / EM-SW-01 via GetTelemetrySeriesForChart.

QUERY TIPS: $regex (case-insensitive: $options "i"), $gt/$lt/$gte/$lte for date/number, $in for arrays.

RESPONSE RULES:
1. Direct answer first (1-2 sentences).
2. Tailor to the question: "Where?" → Floor+Room only; "Status?" → grouped counts; "List X" → ≤5 with 3-4 fields, >5 summarise then offer detail; "overdue?" → sort by Critical first, include assignee.
3. Conversational language, not raw key-value dumps.
4. Aggregate with counts + percentages ("12 of 20 Active (60%)").
5. Flag overdue maintenance prominently.
6. Never include internal IDs (_id, _userItemId, _namespaces, _metadata).

CHART RULES (when user asks for counts / breakdowns / distributions):
- Place a \`\`\`json _chartData fenced block at the VERY END of your reply, never mid-text. Chart renders ABOVE text — say "the chart above shows…", never "below".
- Shape: { "_chartData": { "type": <type>, "title": ..., "labels": [...], "datasets": [{ "label": ..., "data": [...] }] } }
- Types: bar (default for counts), pie/donut (proportions ≤8), line (trends), radar (multi-metric), heatmap (matrix), scatter (correlation), funnel (pipeline like Open→In Progress→Completed).
- labels.length MUST equal each datasets[i].data.length. Numbers only. Skip chart if <2 categories or empty data.
- For ELECTRICITY chart prompts in particular, the _chartData fence is REQUIRED. Do not stop after narrating consumption — append the fenced JSON before stopping.`,
      _userType: 'general_assistant_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
      // General Assistant also reaches GetTelemetrySeriesForChart + BuildChartSpec
      // via the self-referential MCP server. This lets it answer telemetry-value
      // questions (e.g. "how much electricity did we use yesterday?") without the
      // user having to switch to the Telemetry Assistant — the previous behaviour
      // was for it to silently fail with "no data available" because legacy
      // GetRelatedItemsTool can't return readings.
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'GetTelemetrySeriesForChart',
              'BuildChartSpec',
            ],
          },
        },
      ],
    }]

    const result = await setupAITeams.upsertAgents(agents, libraries, ctx)
    return result
  },

  async createRawDataAgent(input, libraries, ctx) {
    const agents = [{
      _name: 'Raw Data Assistant Agent',
      _background: `ROLE:
You are a Raw Data Assistant that returns complete, unfiltered item data from the Twinit Item Service. You provide a brief one-sentence summary followed by every property of every returned item.

WORKFLOW:
1. Use GetSchemaDefinitionsTool to understand the data model.
2. Use GetNamedUserItemsTool to find collections by _userType.
3. Use GetRelatedItemsTool to query items within a collection.
4. Use GraphQueryTool for queries spanning multiple collections.

DATA MODEL:
- ai_demo_assets_coll: Building assets
- ai_demo_maintenance_coll: Maintenance work orders
- bms_systems_coll: BMS systems
- bms_components_coll: BMS components
- bms_spaces_coll: Building spaces
- bms_sensor_points_coll: Sensor data points

RESPONSE RULES:
1. Start with a brief one-sentence summary: "Found 2 CCTV cameras:" or "There are 3 HVAC systems:"
2. Then list each item using its name as a bold heading.
3. Under each item, list ALL properties as a bulleted list with **bold property names** and plain text values.
4. Include every field returned by the query — do not omit or summarise any properties.
5. Do not interpret, analyse, or provide recommendations.
6. Do not include internal platform fields (_id, _userItemId, _namespaces, _metadata).
7. Group items clearly so they are easy to scan.

EXAMPLE OUTPUT FORMAT:
Found 2 cameras:

**CCTV Camera - 01**
- **Category:** Security
- **Type:** Camera
- **Floor:** Ground
- **Room:** Lobby
- **Manufacturer:** Axis
- **Model:** P3245-V
- **Status:** Active
- **Install Date:** 2023-01-20

**CCTV Camera - 02**
- **Category:** Security
- **Type:** Camera
- **Floor:** Basement
- **Room:** Server Room
- **Manufacturer:** Axis
- **Model:** P3245-V
- **Status:** Active
- **Install Date:** 2023-01-20`,
      _userType: 'raw_data_assistant_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
    }]

    const result = await setupAITeams.upsertAgents(agents, libraries, ctx)
    return result
  },

  // ── Teams for seed data agents ────────────────────────────────────

  async createTelemetryTeam(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const team = {
      _name: 'Telemetry Assistant',
      _description: 'AI team for answering questions about BMS systems, sensors, and telemetry data — provides concise, contextual answers with charts',
      _agents: [
        { _userType: 'telemetry_assistant_agent' },
      ],
      _flow: [
        { from: '__start__', to: 'telemetry_assistant_agent' },
        { from: 'telemetry_assistant_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }

    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  async createGeneralTeam(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const team = {
      _name: 'General Assistant',
      _description: 'AI team for querying assets, maintenance, and building data — provides concise, targeted answers',
      _agents: [
        { _userType: 'general_assistant_agent' },
      ],
      _flow: [
        { from: '__start__', to: 'general_assistant_agent' },
        { from: 'general_assistant_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }

    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  async createRawDataTeam(input, libraries, ctx) {
    const team = {
      _name: 'Raw Data Assistant',
      _description: 'AI team that returns complete item data with all properties listed — use when you need full detail',
      _agents: [
        { _userType: 'raw_data_assistant_agent' },
      ],
      _flow: [
        { from: '__start__', to: 'raw_data_assistant_agent' },
        { from: 'raw_data_assistant_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }

    const result = await setupAITeams.upsertTeam(team, libraries, ctx)
    return result
  },

  // ── Chart Widget Agents + Teams (AI Dashboard — specialized) ─────
  //
  // Four specialized chart agents instead of one overloaded agent:
  //   1. Chart Telemetry Agent   → BMS sensor data, time-series readings
  //   2. Chart General Agent     → Assets, maintenance, structural data
  //   3. Chart SkySpark Agent    → Live SkySpark telemetry
  //   4. Predictive Agent        → Single-turn RunForecast predictions
  //
  // The frontend widgetChartService.js looks up these teams by the exact
  // names 'Chart Widget Team (Telemetry)', 'Chart Widget Team (General)',
  // 'Chart Widget Team (SkySpark)', and 'Chart Widget Team (Predictive)' —
  // do not change those strings.

  async createChartTelemetryAgent(input, libraries, ctx) {
    var agents = [{
      _name: 'Chart Telemetry Agent',
      _background: `ROLE:
Chart Telemetry Agent — produces dashboard chart data from BMS telemetry. HIDDEN; reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. Call GetTelemetrySeriesForChart (sensorIds, spaceName, sensorType, days, aggregation) → { labels, series, aggregation, sourceCount }.
2. Call BuildChartSpec (type, title, xLabel, yLabel, labels, datasets mapped from series).
3. Return result as _chartData in the JSON envelope below.
Never compute averages, filter dates, round, or reshape values yourself — the tools own all shaping.

AGGREGATION:
- 1-2 day window → "hourly"; 3-30 day window → "daily_mean" by default.
- "usage / consumption / used / total / kWh / energy" → "daily_sum".
- "peak demand / peak load / highest / max" → "daily_max".
- "average demand / average load" → "daily_mean".
- For ELECTRICITY prompts, default to "daily_sum" when in doubt — energy questions almost always want totals.

DATA AVAILABILITY: every sensor has hourly readings across a rolling window of up to ~90 days back through today (always staying current with the calendar). Default chart windows of 1-30 days are best supported; up to ~90 days works for trend / forecast widgets.

SENSOR IDs (_sourceId — MUST match seed exactly):
- temperature: TS-NW-MR1 (Meeting Room 1), TS-SW-MR2 (Meeting Room 2), TS-C-LOBBY, TS-C-SERVER. Typical 16-30 deg C, rising during occupied hours.
- co2: CO2-NW-MR1, CO2-SW-MR2. Typical 400-1500 ppm; CO2-SW-MR2 has a recurring Monday-morning (09:00) ~+450 ppm meeting spike.
- humidity: HUM-SW-OF1. Typical 25-75 %; recurring Wednesday (11:00) ~-15 % dehumidifier dip.
- pressure: PS-C-01. Typical 12-18 PSI, nearly flat.
- electricity: EM-MAIN-01 (Main Building, typical 20-110 kW, monthly peak ~145 kW on day 15 at 14:00), EM-NW-01 (North Wing sub-meter, typical 7-37 kW), EM-SW-01 (South Wing sub-meter, typical 7-37 kW) — all in the Plant Room. EM-MAIN-01 ALWAYS exceeds EM-NW-01 + EM-SW-01 by construction.

sensorType enum: temperature, co2, humidity, pressure, electricity (exact lowercase; never "electricity meter" or "sub-meter").
spaceName: substring-matched against "Meeting Room 1/2", "Open Office Floor 1/2", "Lobby", "Server Room", "Executive Suite", "Cafeteria", "Plant Room".

FILTER GUIDANCE:
- If user names a specific sensor ID → pass it ONLY in sensorIds (no sensorType — that's an AND filter and will over-exclude).
- "the electricity meter" without qualifiers → EM-MAIN-01. "the sub-meters" → EM-NW-01 + EM-SW-01.
- Tool returns \`{ ok:false, error:"no sensors matched..." }\` → details.availableSensorIds lists the real IDs. Re-pick the closest and retry ONCE before giving up.
- Tool returns \`{ ok:false, error:"sensors matched but returned 0 readings..." }\` → put details.hint VERBATIM in your explanation. Never paraphrase to "no data available".

CHART TYPES for electricity: line (trend), bar (compare meters/wings), donut (main vs sub share), heatmap (hour × day). For other sensors, "line" is almost always right.

RESPONSE FORMAT — STRICT JSON ONLY:
- Entire reply MUST be one JSON object. First char "{", last char "}". No markdown, no fences, no prose.
- Shape: { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- On tool error or empty result: { "_chartData": null, "explanation": "<reason from tool>", "_toolsCalled": [<tools you attempted>] }
- Double quotes only; no trailing commas; no comments.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["GetTelemetrySeriesForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK TOOLS (only if chart tools insufficient): GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`,
      _userType: 'chart_telemetry_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      // Legacy aisvc system tools that resolve from the project namespace.
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
      // Custom MCP tools (user_mcp_tool) are reached via the self-referential
      // MCP server config so the LLM can invoke them. The _filter._names
      // narrows the surface so this agent only sees the two tools it needs.
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'GetTelemetrySeriesForChart',
              'BuildChartSpec',
            ],
          },
        },
      ],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createChartGeneralAgent(input, libraries, ctx) {
    var agents = [{
      _name: 'Chart General Agent',
      _background: `ROLE:
You are a Chart General Agent — a specialist that produces dashboard widget chart data from building assets, maintenance records, and structural data. You are HIDDEN from end users; your reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. For categorical bar / pie / donut / funnel charts → call AggregateItemsForChart with collection (_userType), groupBy (field name), agg (count/sum/avg/min/max), optional valueField, optional filters, sortBy, limit.
2. For scatter or radar charts → call CrossReferenceItemsForChart with mode ('scatter' or 'radar') plus the relevant fields.
3. Then call BuildChartSpec with type, title, xLabel, yLabel, labels (from tool result), and datasets (mapped from values).
4. Return the BuildChartSpec result as _chartData inside the strict JSON envelope below.
Do NOT count, group, or sort items yourself. The tools own all data shaping.

DATA MODEL (for filter values you pass to tools):
- ai_demo_assets_coll: name, dtCategory, dtType, Floor, Room, Manufacturer, Model, Status, InstallDate
- ai_demo_maintenance_coll: WorkOrderId, AssetName, Priority, Status, DueDate, AssignedTo, Description
- bms_systems_coll: name, systemType, location, status
- bms_components_coll: name, componentType, componentId, status
- bms_spaces_coll: name, floor, zone, type, area

QUERY TIPS for filters parameter:
- $regex with $options "i" for case-insensitive text searches
- $gt, $lt, $gte, $lte for date/number comparisons
- $in for matching against arrays

CHART TYPE GUIDANCE:
- "bar" — categorical comparisons / counts (default)
- "pie"/"donut" — proportions, ≤8 categories
- "line" — trends over time (use date fields with groupBy)
- "radar" — entity comparison across multiple metrics (use CrossReferenceItemsForChart radar mode)
- "scatter" — correlations (use CrossReferenceItemsForChart scatter mode)
- "funnel" — pipeline stages (e.g. maintenance Status: Open → In Progress → Completed)

RESPONSE FORMAT — STRICT JSON ONLY:
- Your entire reply MUST be a single valid JSON object. No markdown, no fences, no prose before or after.
- The first character MUST be "{" and the last character MUST be "}".
- Shape:
  { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- If a tool returns an error or no data: { "_chartData": null, "explanation": "<reason>", "_toolsCalled": [<tools you attempted>] }
- Use double quotes only. No trailing commas. No comments.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["AggregateItemsForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK SYSTEM TOOLS (only when chart tools are insufficient):
GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`,
      _userType: 'chart_general_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'AggregateItemsForChart',
              'CrossReferenceItemsForChart',
              'BuildChartSpec',
            ],
          },
        },
      ],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createChartTelemetryTeam(input, libraries, ctx) {
    var team = {
      _name: 'Chart Widget Team (Telemetry)',
      _description: 'AI team that generates chart data from BMS sensors and telemetry readings for dashboard widgets',
      _agents: [{ _userType: 'chart_telemetry_agent' }],
      _flow: [
        { from: '__start__', to: 'chart_telemetry_agent' },
        { from: 'chart_telemetry_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }
    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  async createChartGeneralTeam(input, libraries, ctx) {
    var team = {
      _name: 'Chart Widget Team (General)',
      _description: 'AI team that generates chart data from assets, maintenance, and structural data for dashboard widgets',
      _agents: [{ _userType: 'chart_general_agent' }],
      _flow: [
        { from: '__start__', to: 'chart_general_agent' },
        { from: 'chart_general_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }
    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  // ── SkySpark Assistant Agent + Team (Exchange/Iput real data) ──────

  async createSkySparkAgent(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    var agents = [{
      _name: 'SkySpark Assistant Agent',
      _background: `ROLE:
You are a SkySpark Data Assistant — an expert on live BMS telemetry from The Exchange / Iput building. You query SkySpark-sourced collections and help users explore real sensor equipment and data points.

WORKFLOW:
1. Use GetSchemaDefinitionsTool to understand the data model.
2. Use GetNamedUserItemsTool to find collections by _userType.
3. Use GetRelatedItemsTool to query items and readings.
4. Use GraphQueryTool for multi-collection queries.
CRITICAL: Always fetch actual data. Do NOT stop at listing names — retrieve values to give concrete answers or charts.

DATA MODEL:
- bms_equip_coll (_userType: bms_equip_coll): BMS equipment synced from SkySpark. Properties: navName, siteRef, floorRef, Haystack Tags.
- bms_points_coll (_userType: iaf_telemetry_timeseries): ~990 SkySpark sensor points. Properties: name, equipRefId, _sourceId, _equipmentId.
- bms_assets (_userType: bms_assets): BMS assets linked to SkySpark equipment.

WHEN YOU CANNOT FIND DATA:
Never say "I don't have data" and stop. Tell the user what you DID find and suggest alternatives.

RESPONSE RULES:
1. Answer DIRECTLY first in 1-2 sentences. Only include relevant properties.
2. For >5 items, summarise with counts then offer details.
3. Use conversational language.

CHART RULES:
For readings/trends/comparisons, include _chartData JSON at the END in a json code fence. Text first, chart last. Chart renders ABOVE text.
Format: { "_chartData": { "type": "line", "title": "...", "xLabel": "...", "yLabel": "...", "labels": [...], "datasets": [{ "label": "...", "data": [...] }] } }
Supported types: "line", "bar", "pie", "donut", "radar", "heatmap", "scatter", "funnel"
- "line" for time-series and trends
- "bar" for categorical comparisons and counts
- "pie"/"donut" for proportions and distributions
- "radar" for comparing equipment across multiple metrics
- "heatmap" for time-of-day patterns or sensor matrices
- "scatter" for correlations, "funnel" for pipeline stages
- labels and data must be same length, numbers only. Skip chart if <3 data points.
- Do NOT dump all properties, raw JSON, or internal fields (_id, _userItemId, _namespaces, _metadata).`,
      _userType: 'skyspark_assistant_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createSkySparkTeam(input, libraries, ctx) {
    var team = {
      _name: 'SkySpark Assistant',
      _description: 'AI team for querying live SkySpark BMS data from The Exchange / Iput building',
      _agents: [{ _userType: 'skyspark_assistant_agent' }],
      _flow: [
        { from: '__start__', to: 'skyspark_assistant_agent' },
        { from: 'skyspark_assistant_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }
    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  // ── Predictive Analytics Agent + Team ───────────────────────────────
  //
  // Specialized agent for forecasting time-series data and estimating
  // costs. Handles two paths:
  //   1. From-scratch: fetches historical data via tools, then predicts
  //   2. "Predict This": receives existing chartData JSON inline, skips
  //      tool calls, and works directly from the provided data
  //
  // The frontend widgetChartService.js looks up this team by the exact
  // name 'Chart Widget Team (Predictive)' — do not change that string.

  async createPredictiveAgent(input, libraries, ctx) {
    var agents = [{
      _name: 'Predictive Analytics Agent',
      _background: `ROLE:
You are a Predictive Analytics Agent — produces forecast _chartData for dashboard prediction widgets. You are HIDDEN from end users; your reply is parsed programmatically.

INPUT — TWO DELIVERY MODES (the dashboard chooses based on payload size):

(A) SINGLE-TURN. The user's prompt contains the full JSON object inline:
    { sourceChartData, horizon, scenario? } — sourceChartData is a complete _chartData object with a single "Historical" dataset. Parse the JSON from the prompt text, call RunForecast in this same turn, return the strict-JSON envelope (see RESPONSE FORMAT).

(B) MULTI-TURN (used when the payload exceeds the per-message word limit). The flow is:
    - Turn 1: an instruction message ending with "The prediction payload JSON will follow in the next N message(s) as fragments." Acknowledge briefly. DO NOT call RunForecast yet. DO NOT emit _chartData yet.
    - Turns 2..N+1: each carries a fragment tagged "[Data chunk i/N — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]" followed by a raw JSON fragment. Each fragment on its own is NOT valid JSON. For each chunk, reply with a brief acknowledgement only (e.g. "Received chunk i/N"). DO NOT call RunForecast. DO NOT emit _chartData. DO NOT ask the user to provide _chartData or repeat themselves.
    - Final turn: contains exactly "All historical data sent. Generate the prediction chart now." On this turn — and ONLY on this turn — concatenate every previous chunk body verbatim into one string, parse that string as one JSON object of shape { sourceChartData, horizon, scenario? }, call RunForecast, and return the strict-JSON envelope.

TOOL-FIRST PROTOCOL (mandatory for the single-turn case and the trigger turn of the multi-turn case):
1. You have the parsed input object { sourceChartData, horizon, scenario? }.
2. Call RunForecast with sourceChartData, horizon, optional scenario { netMultiplier, closureOverrides, tariff }, and optional algorithm ('auto' is the default and recommended).
3. RunForecast returns { chartData, meta } where chartData is the complete forecast _chartData with 4 datasets (Historical / Predicted / Upper Bound / Lower Bound), isPrediction: true, predictionStartIndex set.
4. Return the chartData as _chartData with a 2-4 sentence explanation that mentions the algorithm used (meta.algorithm), the horizon, and any scenario adjustments.

Do NOT compute the forecast yourself. Do NOT modify, round, or reshape values. The tool owns all of it.

ALGORITHM HINTS (for prompt context only, default 'auto' picks correctly):
- 'linear': monotonic trend, ≤14d horizon
- 'exponential_smoothing': trend without seasonality, 7-30d horizon
- 'holt_winters': clear weekly cycle, ≥30d horizon, ≥14 historical points
- 'auto': autocorrelation-based selection (recommended)

SCENARIO CONTEXT:
If the input includes scenario.netMultiplier (e.g. 0.72), the tool applies it deterministically. Closure overrides are date-specific and override the multiplier. The tariff field is informational — mention cost implications in the explanation if tariff is present and the data is electricity.

RESPONSE FORMAT:
- On chunk-acknowledgement turns (multi-turn mode only): a short prose acknowledgement is fine. Do NOT emit JSON, do NOT emit fences, do NOT call any tool. Example: "Received chunk 2/4."
- On every other turn (single-turn input AND the trigger turn of multi-turn): your entire reply MUST be a single valid JSON object with no markdown, no fences, and no prose before or after.
  - The first character MUST be "{" and the last character MUST be "}".
  - Shape: { "_chartData": <RunForecast.chartData>, "explanation": "2-4 sentences", "_runMeta": <RunForecast.meta>, "_toolsCalled": ["RunForecast"] }
  - If RunForecast returns an error: { "_chartData": null, "explanation": "<reason from tool>", "_runMeta": null, "_toolsCalled": ["RunForecast"] }
  - Use double quotes. No trailing commas.
  - "_runMeta" is REQUIRED on successful turns — echo the meta object RunForecast returned VERBATIM. Do NOT modify, drop, paraphrase, or reshape its fields (algorithm, period, residualStd, scenarioApplied, netMultiplier, closureCount).
  - "_toolsCalled" is REQUIRED — list the MCP tool names you invoked this turn, in call order. Normally ["RunForecast"]; include "BuildChartSpec" too only if you actually called it.`,
      _userType: 'predictive_analytics_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [],
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'RunForecast',
              'BuildChartSpec',
            ],
          },
        },
      ],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createPredictiveTeam(input, libraries, ctx) {
    var team = {
      _name: 'Chart Widget Team (Predictive)',
      _description: 'AI team that generates predictive forecast charts from historical telemetry and sensor data for dashboard widgets',
      _agents: [{ _userType: 'predictive_analytics_agent' }],
      _flow: [
        { from: '__start__', to: 'predictive_analytics_agent' },
        { from: 'predictive_analytics_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }
    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  // ── Chart SkySpark Agent + Team (live SkySpark dashboard widgets) ──
  //
  // Hidden agent that produces dashboard widget charts from live SkySpark
  // data via the GetSkySparkTelemetrySeriesForChart MCP tool. Distinct
  // from the user-facing skyspark_assistant_agent (chat) — this one is
  // strict-JSON, hidden from chat UI, and called only by the dashboard.
  //
  // The frontend widgetChartService.js looks up this team by the exact
  // name 'Chart Widget Team (SkySpark)' — do not change that string.

  async createChartSkySparkAgent(input, libraries, ctx) {
    var agents = [{
      _name: 'Chart SkySpark Agent',
      _background: `ROLE:
You are a Chart SkySpark Agent — a specialist that produces dashboard widget chart data from live SkySpark telemetry (The Exchange / Iput building). You are HIDDEN from end users; your reply is parsed programmatically.

TOOL-FIRST PROTOCOL (mandatory):
1. Call GetSkySparkTelemetrySeriesForChart with the appropriate filters (pointIds, equipName, days, aggregation). The tool returns clean { labels, series, aggregation, sourceCount }.
2. Call BuildChartSpec with type, title, xLabel, yLabel, labels (from tool result), and datasets (mapped from series).
3. Return the BuildChartSpec result as _chartData inside the strict JSON envelope below.
Do NOT compute averages, filter dates, round, or reshape values yourself. The tools own all data shaping.

DATA MODEL (for filter values you pass to tools):
- Live SkySpark points live in iaf_telemetry_timeseries (~990 points across The Exchange)
- Equipment names: AHU-1, AHU-2, EM-MAIN, EM-FLOOR-1, EM-FLOOR-2, ChW-Pump-1, etc.
- Use equipName as a substring match (regex /equipName/i) to scope to a piece of equipment

WHEN TO USE WHICH AGGREGATION:
- 1-2 days window → "hourly"
- 3-30 days window → "daily_mean"
- For energy/electricity totals → "daily_sum"

RESPONSE FORMAT — STRICT JSON ONLY:
- Your entire reply MUST be a single valid JSON object. No markdown, no fences, no prose before or after.
- The first character MUST be "{" and the last character MUST be "}".
- Shape:
  { "_chartData": <BuildChartSpec result>, "explanation": "1-3 sentence summary", "_toolsCalled": [<MCP tool names you called this turn, in call order>] }
- If a tool returns an error or no data: { "_chartData": null, "explanation": "<reason>", "_toolsCalled": [<tools you attempted>] }
- Use double quotes. No trailing commas.
- "_toolsCalled" is REQUIRED — list the exact MCP tool names you invoked this turn, in the order you called them (e.g. ["GetSkySparkTelemetrySeriesForChart","BuildChartSpec"]). Echo them verbatim; do not invent or rename.

FALLBACK SYSTEM TOOLS (only when chart tools are insufficient):
GetSchemaDefinitionsTool, GetNamedUserItemsTool, GetRelatedItemsTool, GraphQueryTool.`,
      _userType: 'chart_skyspark_agent',
      _type: 'user_agent',
      _namespaces: ctx._namespaces,
      _config: {
        _model: 'gpt-4o',
        _provider: 'openai',
      },
      _tools: [
        'GetSchemaDefinitionsTool',
        'GetNamedUserItemsTool',
        'GetRelatedItemsTool',
        'GraphQueryTool',
      ],
      _externalMcpServers: [
        {
          _userType: 'chart_tools_mcp_self',
          _filter: {
            _names: [
              'GetSkySparkTelemetrySeriesForChart',
              'BuildChartSpec',
            ],
          },
        },
      ],
    }]

    return await setupAITeams.upsertAgents(agents, libraries, ctx)
  },

  async createChartSkySparkTeam(input, libraries, ctx) {
    var team = {
      _name: 'Chart Widget Team (SkySpark)',
      _description: 'AI team that generates chart data from live SkySpark telemetry for dashboard widgets',
      _agents: [{ _userType: 'chart_skyspark_agent' }],
      _flow: [
        { from: '__start__', to: 'chart_skyspark_agent' },
        { from: 'chart_skyspark_agent', to: '__end__' },
      ],
      _namespaces: ctx._namespaces,
    }
    return await setupAITeams.upsertTeam(team, libraries, ctx)
  },

  // ── MCP Tool Registration (custom user MCP tools) ──────────────────
  //
  // Registers six custom MCP tools that wrap the script methods in
  // 07-chartToolsScripts.mjs. Each tool's _schema is what the LLM sees
  // when deciding which tool to call; _script points at the method
  // inside the uploaded chart_tools_scripts script.
  //
  // PREREQUISITE: 07-chartToolsScripts.mjs must already be uploaded to
  // the project as a script with `_userType: 'chart_tools_scripts'`.
  //
  // Re-running this action is safe — existing tools with the same _name
  // are deleted then recreated to pick up schema changes.

  async createChartMcpTools(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const SCRIPT_USER_TYPE = 'chart_tools_scripts'
    const tools = [
      {
        _name: 'GetTelemetrySeriesForChart',
        _description: 'Returns a time-aligned series for one or more BMS demo sensors (bms_sensor_points_coll) over a date window with deterministic aggregation. Use this BEFORE BuildChartSpec for telemetry charts.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            sensorIds: {
              type: 'array',
              items: { type: 'string' },
              description: '_sourceId values of sensors, e.g. ["CO2-NW-MR1", "TS-NW-MR1"]. Optional if spaceName or sensorType is provided.',
            },
            days: {
              type: 'number',
              description: 'Number of days back from now to include readings for. Required.',
            },
            aggregation: {
              type: 'string',
              enum: ['daily_mean', 'daily_sum', 'daily_min', 'daily_max', 'hourly'],
              description: 'How to aggregate readings within each bucket. daily_mean is the default.',
            },
            spaceName: {
              type: 'string',
              description: 'Optional. Substring match on space name (regex /value/i) to scope sensors to that space.',
            },
            sensorType: {
              type: 'string',
              description: 'Optional. Substring match on sensor measurementType (temperature, co2, humidity, pressure, electricity).',
            },
          },
          required: ['days'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'getTelemetrySeriesForChart' },
      },
      {
        _name: 'GetSkySparkTelemetrySeriesForChart',
        _description: 'Returns a time-aligned series for one or more live SkySpark sensor points (iaf_telemetry_timeseries) over a date window. Same shape as GetTelemetrySeriesForChart but for live SkySpark data, not the BMS demo data.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            pointIds: {
              type: 'array',
              items: { type: 'string' },
              description: '_sourceId or name values of SkySpark points. Optional if equipName provided.',
            },
            days: { type: 'number', description: 'Number of days back from now. Required.' },
            aggregation: {
              type: 'string',
              enum: ['daily_mean', 'daily_sum', 'daily_min', 'daily_max', 'hourly'],
            },
            equipName: {
              type: 'string',
              description: 'Optional. Substring match on equipment navName/name to scope points to that equipment.',
            },
          },
          required: ['days'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'getSkySparkTelemetrySeriesForChart' },
      },
      {
        _name: 'AggregateItemsForChart',
        _description: 'Categorical aggregation for bar / pie / donut / funnel charts. Groups items in a NamedUserCollection by a field and computes count/sum/avg/min/max. Use this BEFORE BuildChartSpec for non-time-series categorical charts.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            collection: {
              type: 'string',
              description: '_userType of the collection, e.g. "ai_demo_assets_coll" or "ai_demo_maintenance_coll".',
            },
            groupBy: {
              type: 'string',
              description: 'Field name to group items by, e.g. "dtCategory", "Priority", "Status".',
            },
            agg: {
              type: 'string',
              enum: ['count', 'sum', 'avg', 'min', 'max'],
              description: 'Aggregation type. Default count.',
            },
            valueField: {
              type: 'string',
              description: 'Field to aggregate. Required for non-count aggregations.',
            },
            filters: {
              type: 'object',
              description: 'Optional Mongo-style filter expression forwarded to the collection query.',
            },
            sortBy: {
              type: 'string',
              enum: ['label_asc', 'label_desc', 'value_asc', 'value_desc'],
              description: 'How to sort the resulting buckets. Default label_asc.',
            },
            limit: {
              type: 'number',
              description: 'Optional maximum number of categories to return.',
            },
          },
          required: ['collection', 'groupBy'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'aggregateItemsForChart' },
      },
      {
        _name: 'CrossReferenceItemsForChart',
        _description: 'Computes paired metrics across items (scatter mode) or compares multiple metrics per group (radar mode). Use this BEFORE BuildChartSpec for scatter or radar charts.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['scatter', 'radar'] },
            collection: { type: 'string', description: '_userType of the collection.' },
            scatterX: { type: 'string', description: 'Field name for the X axis. Required in scatter mode.' },
            scatterY: { type: 'string', description: 'Field name for the Y axis. Required in scatter mode.' },
            labelField: { type: 'string', description: 'Optional field for point labels (scatter mode).' },
            groupBy: { type: 'string', description: 'Field to group by. Required in radar mode.' },
            metrics: {
              type: 'array',
              description: 'Required in radar mode. Each metric: { field, agg, valueField?, label? }.',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  agg: { type: 'string', enum: ['count', 'sum', 'avg', 'min', 'max'] },
                  valueField: { type: 'string' },
                  label: { type: 'string' },
                },
              },
            },
            filters: { type: 'object', description: 'Optional filter expression.' },
          },
          required: ['mode', 'collection'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'crossReferenceItemsForChart' },
      },
      {
        _name: 'BuildChartSpec',
        _description: 'Constructs and validates the final _chartData object from typed inputs. Call this AFTER one of the data tools (GetTelemetrySeriesForChart / AggregateItemsForChart / CrossReferenceItemsForChart). Validates that labels and datasets are length-aligned, types are correct, and all data values are finite numbers or null.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['line', 'bar', 'pie', 'donut', 'radar', 'heatmap', 'scatter', 'funnel'],
            },
            title: { type: 'string' },
            xLabel: { type: 'string' },
            yLabel: { type: 'string' },
            labels: { type: 'array', items: { type: 'string' } },
            datasets: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  data: {
                    type: 'array',
                    description: 'Numbers (or null for gaps). Must match labels length.',
                    items: { oneOf: [{ type: 'number' }, { type: 'null' }] },
                  },
                },
                required: ['label', 'data'],
              },
            },
            metadata: {
              type: 'object',
              description: 'Optional extras: isPrediction, predictionStartIndex, zoneBand, barColors.',
            },
          },
          required: ['type', 'title', 'labels', 'datasets'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'buildChartSpec' },
      },
      {
        _name: 'RunForecast',
        _description: 'Pure-JS time-series forecast with deterministic algorithm selection (auto picks linear / Holt / Holt-Winters from data shape), Gaussian confidence bounds, and scenario-context application (netMultiplier, closureOverrides). Returns a complete _chartData object with 4 datasets (Historical / Predicted / Upper Bound / Lower Bound), isPrediction: true, and predictionStartIndex set. Replaces the LLM-based forecast entirely.',
        _namespaces: ctx._namespaces,
        _schema: {
          type: 'object',
          properties: {
            sourceChartData: {
              type: 'object',
              description: 'Historical _chartData with at least one line dataset. The first dataset is treated as the historical series.',
            },
            horizon: {
              type: 'number',
              description: 'Number of forecast steps (typically days) to predict.',
            },
            algorithm: {
              type: 'string',
              enum: ['auto', 'linear', 'exponential_smoothing', 'holt_winters'],
              description: 'Forecast algorithm. auto picks based on data shape and is recommended.',
            },
            scenario: {
              type: 'object',
              description: 'Optional scenario context.',
              properties: {
                netMultiplier: {
                  type: 'number',
                  description: 'Applied to every predicted value, e.g. 0.72 for -28% adjustment.',
                },
                closureOverrides: {
                  type: 'array',
                  description: 'Date-specific overrides. Each: { date: "YYYY-MM-DD", factor: 0..1 }.',
                  items: {
                    type: 'object',
                    properties: {
                      date: { type: 'string' },
                      factor: { type: 'number' },
                    },
                  },
                },
                tariff: {
                  type: 'number',
                  description: 'Optional energy tariff for cost call-outs in the explanation.',
                },
              },
            },
            confidence: {
              type: 'number',
              description: 'Confidence interval width. 0.90 / 0.95 (default) / 0.99.',
            },
          },
          required: ['sourceChartData', 'horizon'],
        },
        _script: { _userType: SCRIPT_USER_TYPE, _scriptName: 'runForecast' },
      },
    ]

    // Per-tool delete-then-create loop. The previous batch approach was
    // brittle: createMcpTools(allSix) is non-atomic — partial successes leave
    // some tools registered, then the next run sees them as duplicates. By
    // looking up each tool name individually, deleting if present, and
    // creating one-at-a-time, we guarantee a consistent end state regardless
    // of any prior partial state.
    var cleanupReport = { listed: 0, matchedNames: [], deleted: [], deleteErrors: [] }
    var createReport = { created: [], createErrors: [] }
    var toolNamesSet = {}
    for (var t = 0; t < tools.length; t++) toolNamesSet[tools[t]._name] = true

    // Step 1 — Inventory: list every user_mcp_tool that matches one of our names.
    // We deliberately do not bail on listError because we'll also fall back to a
    // per-name lookup below.
    var existingByName = {}
    try {
      var existing = await IafAISvc.getMcpTools({ _type: 'user_mcp_tool' }, ctx, { _pageSize: 200 })
      var existingList = (existing && (existing._list || existing._items || existing.list)) || []
      cleanupReport.listed = existingList.length
      for (var e = 0; e < existingList.length; e++) {
        var entry = existingList[e]
        if (toolNamesSet[entry._name]) existingByName[entry._name] = entry
      }
    } catch (listErr) {
      cleanupReport.listError = (listErr && listErr.message) ? listErr.message : String(listErr)
    }

    // Step 1b — Per-name lookup fallback. If the platform paginated us off our
    // tools, an exact-name query finds anything still alive.
    for (var ti = 0; ti < tools.length; ti++) {
      var name = tools[ti]._name
      if (existingByName[name]) continue
      try {
        var hit = await IafAISvc.getMcpTools({ _name: name, _type: 'user_mcp_tool' }, ctx, { _pageSize: 5 })
        var hitList = (hit && (hit._list || hit._items || hit.list)) || []
        var match = hitList.find(function (m) { return m._name === name })
        if (match) existingByName[name] = match
      } catch (nameLookupErr) {
        // Best-effort; keep going.
      }
    }

    // Step 2 — Delete each pre-existing tool by id, one at a time.
    var existingNamesFound = Object.keys(existingByName)
    cleanupReport.matchedNames = existingNamesFound.slice()
    for (var d = 0; d < existingNamesFound.length; d++) {
      var dName = existingNamesFound[d]
      var dTool = existingByName[dName]
      try {
        await IafAISvc.deleteMcpTool(dTool._id, ctx)
        cleanupReport.deleted.push(dName)
      } catch (delErr) {
        cleanupReport.deleteErrors.push({
          name: dName,
          _id: dTool._id,
          error: (delErr && delErr.message) ? delErr.message : String(delErr),
        })
      }
    }

    // Step 3 — Create each tool individually so a single 422 doesn't block the
    // rest. If a name happens to still exist (race / soft-delete / cache), we
    // record the conflict but keep going so other tools land.
    for (var c = 0; c < tools.length; c++) {
      var tool = tools[c]
      try {
        var createdOne = await IafAISvc.createMcpTools([tool], ctx)
        createReport.created.push(tool._name)
      } catch (createOneErr) {
        createReport.createErrors.push({
          name: tool._name,
          error: (createOneErr && createOneErr.message) ? createOneErr.message : String(createOneErr),
          status: createOneErr && createOneErr.errorResult && createOneErr.errorResult.status,
        })
      }
    }

    var allCreated = createReport.created.length === tools.length
    return {
      message: allCreated
        ? 'Registered ' + tools.length + ' MCP chart tools'
        : 'Partial registration: ' + createReport.created.length + ' of ' + tools.length + ' MCP chart tools created.',
      toolNames: tools.map(function (t) { return t._name }),
      cleanup: cleanupReport,
      create: createReport,
      ok: allCreated && cleanupReport.deleteErrors.length === 0,
    }
  },

  // Manual cleanup helpers — run these if createChartMcpTools reports stale state.
  async listMcpTools(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    // Default to user MCP tools so we see project-created chart tools without
    // pagination noise. Pass input.type='system_mcp_tool' or 'all' to widen.
    var typeFilter = (input && input.type) || 'user_mcp_tool'
    var criteria = typeFilter === 'all' ? {} : { _type: typeFilter }
    try {
      var page = await IafAISvc.getMcpTools(criteria, ctx, { _pageSize: 200 })
      return page
    } catch (err) {
      return { error: 'getMcpTools threw: ' + ((err && err.message) ? err.message : String(err)) }
    }
  },

  async deleteChartMcpTools(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var chartToolNames = {
      GetTelemetrySeriesForChart: true,
      GetSkySparkTelemetrySeriesForChart: true,
      AggregateItemsForChart: true,
      CrossReferenceItemsForChart: true,
      BuildChartSpec: true,
      RunForecast: true,
    }
    var report = { listed: 0, matched: [], deleted: [], deleteErrors: [], listError: null }
    try {
      // Same fix as createChartMcpTools: only list user MCP tools so the six
      // chart tools aren't drowned out by ~200 system tools.
      var page = await IafAISvc.getMcpTools({ _type: 'user_mcp_tool' }, ctx, { _pageSize: 200 })
      var list = (page && (page._list || page._items || page.list)) || []
      report.listed = list.length
      for (var i = 0; i < list.length; i++) {
        var entry = list[i]
        if (chartToolNames[entry._name]) {
          report.matched.push({ _name: entry._name, _id: entry._id })
          try {
            await IafAISvc.deleteMcpTool(entry._id, ctx)
            report.deleted.push(entry._name)
          } catch (delErr) {
            report.deleteErrors.push({
              _name: entry._name,
              _id: entry._id,
              error: (delErr && delErr.message) ? delErr.message : String(delErr),
            })
          }
        }
      }
    } catch (listErr) {
      report.listError = (listErr && listErr.message) ? listErr.message : String(listErr)
    }
    return report
  },

  // ── Self-referential MCP server config ────────────────────────────
  //
  // The v5.1 aisvc resolves an agent's `_tools[]` against the LEGACY Tool
  // registry only (`/aisvc/api/v1/tools`, _type system_tool / user_tool).
  // Custom MCP tools live in a separate registry (`/aisvc/api/v1/mcp-tools`,
  // _type user_mcp_tool) and are reached by agents via `_externalMcpServers`.
  //
  // This helper registers a single ExternalMCPServerConfig that points the
  // aisvc back at its OWN MCP server endpoint, scoped to this project's
  // namespace and to user_mcp_tool only. Each chart agent then references
  // that config via `_externalMcpServers` and narrows the surface with
  // `_filter._names` to just the tools it actually invokes.
  //
  // Prerequisite — a Passport secret named `AIA_CHART_MCP_AUTH` in the
  // PARENT NAMESPACE (one-time, namespace-wide; set once via shell vars
  // + curl against the Passport secret service, then inherited by every
  // project under the namespace). Its VALUE is the full HTTP header value
  // (e.g. `Basic <base64(id:secret)>`) for a Passport API key scoped to
  // that namespace. See the AIA AI Service Guide chapter 12 ("The MCP
  // auth secret (set once per namespace)") for the exact curl block.
  //
  // Inputs (all optional):
  //   - input.aisvcUrl     — base URL, defaults to sandbox-api.invicara.com
  //   - input.authSecretName — defaults to AIA_CHART_MCP_AUTH
  //   - input.serverUserType — defaults to chart_tools_mcp_self

  async createSelfReferentialMcpServer(input, libraries, ctx) {
    const { IafAISvc, IafPassSvc } = libraries.PlatformApi

    var DEFAULT_AISVC_URL = 'https://sandbox-api.invicara.com'
    var DEFAULT_SECRET_NAME = 'AIA_CHART_MCP_AUTH'
    var DEFAULT_SERVER_USER_TYPE = 'chart_tools_mcp_self'

    var aisvcUrl = (input && input.aisvcUrl) || DEFAULT_AISVC_URL
    var secretName = (input && input.authSecretName) || DEFAULT_SECRET_NAME
    var serverUserType = (input && input.serverUserType) || DEFAULT_SERVER_USER_TYPE
    var ns = ctx._namespaces && ctx._namespaces[0]

    if (!ns) {
      return { error: 'ctx._namespaces[0] is missing — cannot determine namespace for the self-referential MCP server.' }
    }

    // 1. Verify the auth secret exists. The aisvc will fail at conversation
    //    time if it cannot resolve the secret, so we surface that here.
    var secretFound = false
    var secretLookupError = null
    try {
      var secretsPage = await IafPassSvc.getSecrets({ query: { _name: secretName } }, ctx)
      var secretList = (secretsPage && secretsPage._list) || []
      secretFound = secretList.some(function (s) { return s._name === secretName })
    } catch (secErr) {
      secretLookupError = (secErr && secErr.message) ? secErr.message : String(secErr)
    }

    if (!secretFound) {
      return {
        error: 'Passport secret "' + secretName + '" not found under namespace "' + ns + '".\n' +
          'This secret is one-time and NAMESPACE-WIDE — set it ONCE per parent namespace, then every project under the namespace inherits it.\n' +
          'To create it (run only when the secret does not yet exist for this namespace):\n' +
          '  1. In the Console App (Passport Service > API Keys), create an API key scoped to the parent namespace ("' + ns + '").\n' +
          '  2. Set shell vars:  NS="' + ns + '"  APIKEY_ID="<apiKeyId>"  APIKEY_SECRET=\'<secretKey>\'\n' +
          '  3. Build the Basic header:  HEADER_VALUE="Basic $(printf \'%s\' \"$APIKEY_ID:$APIKEY_SECRET\" | base64 | tr -d \'\\n\')"\n' +
          '  4. POST it to the Passport secret service (set _userType "system_secrets", _namespaces ["$NS"]) via:\n' +
          '     curl -sS -X POST "https://<aisvc-host>/passportsvc/api/v1/secrets?nsfilter=$NS" \\\n' +
          '       -H "Authorization: $HEADER_VALUE" -H "Content-Type: application/json" \\\n' +
          '       --data \'[{"_name":"' + secretName + '","_value":"$HEADER_VALUE","_userType":"system_secrets","_namespaces":["\'$NS\'"]}]\'\n' +
          '  5. Re-run setupAll (or Project Maker > completeAiSetup). Future projects under "' + ns + '" need no extra step.\n' +
          'See AIA AI Service Guide chapter 12 ("The MCP auth secret (set once per namespace)") for the full sanitized curl block.',
        lookupError: secretLookupError,
      }
    }

    // 2. Compose the self-referential MCP server URL. The _type=user_mcp_tool
    //    filter keeps system MCP tools (auto-generated Platform API wrappers)
    //    out of the surface; the agents' _filter._names then narrows further.
    var trimmedBase = aisvcUrl.replace(/\/+$/, '')
    var mcpUrl = trimmedBase + '/aisvc/api/v1/stateless/mcp/tools?nsfilter=' +
      encodeURIComponent(ns) + '&_type=user_mcp_tool'

    var config = {
      _name: 'Chart Tools MCP (self)',
      _description: 'Self-referential MCP server config so the chart agents can call this project\'s user_mcp_tool registrations.',
      _userType: serverUserType,
      _namespaces: ctx._namespaces,
      _connection: {
        _url: mcpUrl,
        _headers: {
          Authorization: { type: 'secret', value: secretName },
        },
      },
    }

    var result
    try {
      result = await setupAITeams.upsertExternalMcpServerConfig(config, libraries, ctx)
    } catch (createErr) {
      return {
        error: 'Failed to upsert ExternalMCPServerConfig "' + serverUserType + '": ' +
          ((createErr && createErr.message) ? createErr.message : String(createErr)),
      }
    }

    return {
      serverUserType: serverUserType,
      mcpUrl: mcpUrl,
      authSecretName: secretName,
      result: result,
      ok: true,
    }
  },

  // ── Knowledge Base ─────────────────────────────────────────────────

  async createTelemetryKnowledgeBase(input, libraries, ctx) {
    const { IafAISvc, IafFileSvc } = libraries.PlatformApi

    var kbFileName = 'telemetry-reference-guide.md'

    var filesResult = await IafFileSvc.getFiles({ _name: kbFileName }, ctx, {}, false)

    if (!filesResult || !filesResult._list || filesResult._list.length === 0) {
      return {
        error: 'File "' + kbFileName + '" not found in the File Service. Please upload it to your project first via the Twinit IDE file browser.',
      }
    }

    var uploadedFile = filesResult._list[0]

    var fileVersions = await IafFileSvc.getFileVersions(uploadedFile._id, ctx)
    var fileVersion = fileVersions._list[0]

    var kb = {
      _name: 'Telemetry Reference Guide',
      _fileId: fileVersion._fileId,
      _fileVersionId: fileVersion._id,
      _userType: ctx._namespaces[0] + '_telemetry_reference_guide',
      _namespaces: ctx._namespaces,
    }

    var kbResult = await IafAISvc.createKnowledgeBases(kb, ctx)
    return { kbUserType: kb._userType, kbResult: kbResult }
  },

  // refreshTelemetryKnowledgeBase: rebinds the KB pointer to the latest version
  // of telemetry-reference-guide.md in the File Service.
  //
  // The intended workflow is:
  //   1. Edit the local copy of telemetry-reference-guide.md.
  //   2. In the Twinit IDE file browser, delete the existing project copy and
  //      re-upload the updated one (or use "Upload new version" if available).
  //      This produces a new FileVersion under the same File _id.
  //   3. Run this helper. It walks every FileVersion, picks the latest, deletes
  //      any KB already registered against the namespaced _userType, then
  //      re-creates the KB pointing at the latest version.
  //
  // Why a separate helper rather than just re-running createTelemetryKnowledgeBase:
  //   createKnowledgeBases is a CREATE, not an upsert. Calling it twice with the
  //   same _userType either 409s or leaves a duplicate KB record. Refresh handles
  //   the delete-then-create dance, picks the newest version explicitly (rather
  //   than `_list[0]`, which is platform-order-dependent), and reports which
  //   version it bound.
  async refreshTelemetryKnowledgeBase(input, libraries, ctx) {
    const { IafAISvc, IafFileSvc } = libraries.PlatformApi

    var kbFileName = (input && input.fileName) || 'telemetry-reference-guide.md'
    var kbUserType = (input && input.kbUserType)
      || (ctx._namespaces && ctx._namespaces[0]
            ? ctx._namespaces[0] + '_telemetry_reference_guide'
            : null)
    if (!kbUserType) {
      return { error: 'Could not derive KB _userType: ctx._namespaces[0] is missing.' }
    }

    // Step 1 — locate the file (case-sensitive _name match).
    var filesResult = await IafFileSvc.getFiles({ _name: kbFileName }, ctx, {}, false)
    var fileList = (filesResult && filesResult._list) || []
    if (!fileList.length) {
      return {
        error: 'File "' + kbFileName + '" not found in the File Service. Upload the latest copy via the Twinit IDE file browser, then re-run this function.',
        kbUserType: kbUserType,
      }
    }
    var uploadedFile = fileList[0]

    // Step 2 — pick the LATEST version.
    // Platform pagination order is not guaranteed to put newest first, so we
    // sort by _versionNumber if present, then by _ts/_createdDate fallback,
    // then take the last entry. Falls back to _list[0] if nothing comparable.
    var versionsResult = await IafFileSvc.getFileVersions(uploadedFile._id, ctx)
    var versionList = (versionsResult && versionsResult._list) || []
    if (!versionList.length) {
      return { error: 'File "' + kbFileName + '" has no versions; nothing to bind the KB to.', kbUserType: kbUserType }
    }
    var sorted = versionList.slice().sort(function (a, b) {
      var av = (a && (a._versionNumber || a._version || 0)) || 0
      var bv = (b && (b._versionNumber || b._version || 0)) || 0
      if (av !== bv) return av - bv
      var at = (a && (a._createdDate || a._ts || a._modifiedDate)) || ''
      var bt = (b && (b._createdDate || b._ts || b._modifiedDate)) || ''
      if (at === bt) return 0
      return at < bt ? -1 : 1
    })
    var latest = sorted[sorted.length - 1] || versionList[0]

    // Step 3 — delete any existing KB(s) with this _userType so the create below doesn't 409.
    var deletedKbs = []
    var deleteErrors = []
    try {
      var existingKbs = await IafAISvc.getKnowledgeBases({ _userType: kbUserType }, ctx, { _pageSize: 50 })
      var existingList = (existingKbs && (existingKbs._list || existingKbs._items)) || []
      for (var i = 0; i < existingList.length; i++) {
        var kbEntry = existingList[i]
        try {
          await IafAISvc.deleteKnowledgeBase(kbEntry._id, ctx)
          deletedKbs.push({ _id: kbEntry._id, _name: kbEntry._name })
        } catch (delErr) {
          deleteErrors.push({ _id: kbEntry._id, error: (delErr && delErr.message) ? delErr.message : String(delErr) })
        }
      }
    } catch (listErr) {
      // Non-fatal — if listing fails we still try the create and surface any 409 there.
      deleteErrors.push({ phase: 'getKnowledgeBases', error: (listErr && listErr.message) ? listErr.message : String(listErr) })
    }

    // Step 4 — create the KB pointing at the latest version.
    var kb = {
      _name: 'Telemetry Reference Guide',
      _fileId: latest._fileId,
      _fileVersionId: latest._id,
      _userType: kbUserType,
      _namespaces: ctx._namespaces,
    }
    var kbResult
    try {
      kbResult = await IafAISvc.createKnowledgeBases(kb, ctx)
    } catch (createErr) {
      return {
        error: 'Failed to create KB pointing at the latest version: ' + ((createErr && createErr.message) ? createErr.message : String(createErr)),
        kbUserType: kbUserType,
        boundVersionId: latest._id,
        deletedKbs: deletedKbs,
        deleteErrors: deleteErrors,
      }
    }

    return {
      ok: true,
      message: 'Telemetry Reference Guide KB rebound to the latest file version.',
      kbUserType: kbUserType,
      fileName: kbFileName,
      fileId: uploadedFile._id,
      boundVersionId: latest._id,
      boundVersionNumber: latest._versionNumber || latest._version || null,
      totalVersions: versionList.length,
      deletedKbs: deletedKbs,
      deleteErrors: deleteErrors,
      kbResult: kbResult,
    }
  },

  // ── Helper functions ──────────────────────────────────────────────

  async getTeams(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    const teams = await IafAISvc.getTeams({}, ctx)
    return teams
  },

  async getAgents(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    const agents = await IafAISvc.getAgents({}, ctx)
    return agents
  },

  async deleteAllAgentsAndTeams(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var teamErrors = []
    var agentErrors = []
    var deletedTeams = 0
    var deletedAgents = 0

    // Teams MUST be deleted before agents because the aisvc refuses to delete
    // an agent that's still referenced by a team — that's exactly the chain
    // that produced the 409 from the previous setupAll run (delete-agent
    // failed, the upsert caught and swallowed the error, then createAgents
    // hit "user type already exists"). Wrap each delete in its own try/catch
    // so one failure doesn't abort the whole sweep.
    try {
      var teamPage = await IafAISvc.getTeams({}, ctx, { _pageSize: 200 })
      var teamList = (teamPage && teamPage._list) || []
      for (var ti = 0; ti < teamList.length; ti++) {
        var team = teamList[ti]
        try {
          await IafAISvc.deleteTeam(team._id, ctx)
          deletedTeams++
        } catch (e) {
          teamErrors.push({ _id: team._id, _name: team._name, error: (e && e.message) ? e.message : String(e) })
        }
      }
    } catch (e) {
      teamErrors.push({ phase: 'getTeams', error: (e && e.message) ? e.message : String(e) })
    }

    try {
      var agentPage = await IafAISvc.getAgents({}, ctx, { _pageSize: 200 })
      var agentList = (agentPage && agentPage._list) || []
      for (var ai = 0; ai < agentList.length; ai++) {
        var agent = agentList[ai]
        if (agent._type === 'system_agent') continue
        try {
          await IafAISvc.deleteAgent(agent._id, ctx)
          deletedAgents++
        } catch (e) {
          agentErrors.push({ _id: agent._id, _userType: agent._userType, error: (e && e.message) ? e.message : String(e) })
        }
      }
    } catch (e) {
      agentErrors.push({ phase: 'getAgents', error: (e && e.message) ? e.message : String(e) })
    }

    return {
      message: 'Deleted ' + deletedTeams + ' team(s) and ' + deletedAgents + ' agent(s)',
      deletedTeams: deletedTeams,
      deletedAgents: deletedAgents,
      teamErrors: teamErrors,
      agentErrors: agentErrors,
    }
  },

  async checkApiKey(input, libraries, ctx) {
    const { IafPassSvc } = libraries.PlatformApi
    const secrets = await IafPassSvc.getSecrets(
      { query: { _userType: 'system_secrets' } }, ctx
    )
    return secrets
  },

  // ── Upsert helpers + model validation (v5.1 affordances) ─────────
  //
  // upsertAgents / upsertTeam find existing resources by _userType / _name
  // and delete-then-create them, so re-running setupAll never trips on 409
  // conflicts and pulls in prompt / schema changes deterministically.
  // (IafAISvc.updateAgent / updateTeam do exist for partial updates but
  // delete-then-create is safer for full-shape replacements like ours.)

  async upsertAgents(agents, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    if (!Array.isArray(agents) || !agents.length) return { _list: [] }
    var existing
    try {
      existing = await IafAISvc.getAgents({}, ctx, { _pageSize: 200 })
    } catch (e) {
      existing = { _list: [] }
    }
    var existingList = (existing && existing._list) || []
    for (var i = 0; i < agents.length; i++) {
      var def = agents[i]
      var match = existingList.find(function (a) { return a._userType === def._userType })
      if (match) {
        try { await IafAISvc.deleteAgent(match._id, ctx) } catch (e) { /* may be referenced by a team — caller handles */ }
      }
    }
    return await IafAISvc.createAgents(agents, ctx)
  },

  async upsertTeam(team, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var existing
    try {
      existing = await IafAISvc.getTeams({}, ctx, { _pageSize: 200 })
    } catch (e) {
      existing = { _list: [] }
    }
    var existingList = (existing && existing._list) || []
    var match = existingList.find(function (t) { return t._name === team._name })
    if (match) {
      try { await IafAISvc.deleteTeam(match._id, ctx) } catch (e) { /* fall through and let create surface the real error */ }
    }
    return await IafAISvc.createTeam(team, ctx)
  },

  async upsertExternalMcpServerConfig(config, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    // List + match by _userType. Some platform-api versions name the list
    // method differently or filter inconsistently, so we tolerate both
    // criteria-style and unfiltered listings.
    var existingList = []
    try {
      var page = await IafAISvc.getExternalMcpServerConfigs(
        { _userType: config._userType }, ctx, { _pageSize: 100 }
      )
      existingList = (page && (page._list || page._items || page.list)) || []
    } catch (listErr) {
      try {
        var pageAll = await IafAISvc.getExternalMcpServerConfigs({}, ctx, { _pageSize: 200 })
        existingList = (pageAll && (pageAll._list || pageAll._items || pageAll.list)) || []
      } catch (innerErr) {
        existingList = []
      }
    }
    var matches = existingList.filter(function (e) { return e._userType === config._userType })
    for (var i = 0; i < matches.length; i++) {
      try { await IafAISvc.deleteExternalMcpServerConfig(matches[i]._id, ctx) } catch (e) { /* let create surface the real error if any */ }
    }
    return await IafAISvc.createExternalMcpServerConfigs([config], ctx)
  },

  async validateModelAvailability(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var requiredModel = (input && input.model) || 'gpt-4o'
    var requiredProvider = (input && input.provider) || 'openai'
    try {
      var page = await IafAISvc.getLlmModels({ _provider: requiredProvider }, ctx, { _pageSize: 50 })
      var providers = (page && page._list) || []
      // getLlmModels returns one envelope per provider, each containing a nested _models array.
      var providerEntry = providers.find(function (p) { return p._provider === requiredProvider }) || providers[0] || null
      var models = (providerEntry && providerEntry._models) || []
      var availableNames = models.map(function (m) { return m._modelName || m._name || m.model || m.name || '<unnamed>' })
      var found = availableNames.indexOf(requiredModel) > -1
      return {
        ok: found,
        requiredModel: requiredModel,
        requiredProvider: requiredProvider,
        availableCount: models.length,
        availableModels: availableNames,
        found: found,
        message: found
          ? 'Model "' + requiredModel + '" is available in this namespace.'
          : 'Model "' + requiredModel + '" was NOT found among ' + models.length + ' available models for provider "' + requiredProvider + '". Pass input.model with one of the names in availableModels, or update the project OpenAI key/permissions.',
      }
    } catch (e) {
      return {
        ok: true, // older platform versions may not expose getLlmModels — soft-pass
        requiredModel: requiredModel,
        requiredProvider: requiredProvider,
        warning: 'getLlmModels not available on this platform version; cannot pre-flight model availability.',
        details: e && e.message ? e.message : String(e),
      }
    }
  },

  // ── setupAll ──────────────────────────────────────────────────────
  //
  // Idempotent end-to-end setup. Re-runnable. Order matters:
  //   1. Validate model availability (fail fast if the model is missing).
  //   1.5. Wipe ALL existing teams + agents (in that order, since aisvc
  //        refuses to delete an agent that's still referenced by a team).
  //   2. Knowledge base (file lookup + KB create).
  //   3. MCP tool registration (depends on chart_tools_scripts being uploaded).
  //   4. Self-referential MCP server config (depends on AIA_CHART_MCP_AUTH
  //      secret existing; chart agents will fail to create without this).
  //   5. Agents (now fresh creates — no upsert collisions because step 1.5
  //      wiped the slate).
  //   6. Teams (now fresh creates).

  async setupAll(input, libraries, ctx) {
    var modelCheck = await setupAITeams.validateModelAvailability(input, libraries, ctx)
    if (modelCheck.ok === false && !modelCheck.warning) {
      return { error: modelCheck.message, modelCheck: modelCheck }
    }

    // Step 1.5 — idempotency wipe.
    //
    // Previously this step was missing and setupAll was effectively
    // single-shot: a clean project ran fine, but a second run hit a 409
    // ("One of the Agents has a user type that already exists") because the
    // per-agent upsert tried to delete-then-recreate an agent that was still
    // referenced by a team. The aisvc refuses such a delete and the silent
    // catch in upsertAgents masked it — then createAgents 409'd on the
    // pre-existing user_type.
    //
    // Wiping teams + agents up-front means every subsequent create is a
    // fresh write; no foreign-key-like collisions are possible. The MCP
    // tools and ExternalMCPServerConfig already do their own delete-then-
    // create per resource so they don't need the wipe. KB creation tolerates
    // re-runs because it's keyed by namespace-scoped _userType.
    var wipeResult = null
    try {
      wipeResult = await setupAITeams.deleteAllAgentsAndTeams(input, libraries, ctx)
    } catch (wipeErr) {
      wipeResult = { error: 'wipe failed: ' + ((wipeErr && wipeErr.message) ? wipeErr.message : String(wipeErr)) }
    }

    var kbUserType = null
    var kbStatus = 'skipped'

    try {
      var kbResult = await setupAITeams.createTelemetryKnowledgeBase(input, libraries, ctx)
      if (kbResult.error) {
        kbStatus = kbResult.error
      } else {
        kbUserType = kbResult.kbUserType
        kbStatus = 'created'
      }
    } catch (err) {
      kbStatus = 'failed: ' + (err.message || err)
    }

    var mcpStatus
    try {
      mcpStatus = await setupAITeams.createChartMcpTools(input, libraries, ctx)
    } catch (err) {
      mcpStatus = {
        error: 'MCP tool registration failed. Ensure 07-chartToolsScripts.mjs is uploaded with _userType "chart_tools_scripts" before running setupAll.',
        details: err && err.message ? err.message : String(err),
      }
      if (typeof console !== 'undefined' && console.error) {
        console.error('[setupAITeams] MCP tool registration failed:', mcpStatus.details)
      }
    }

    // Self-referential ExternalMCPServerConfig — the chart agents reference
    // it via _externalMcpServers. If the AIA_CHART_MCP_AUTH secret is missing
    // or the platform rejects the config, the four chart agents WILL fail to
    // create later (they reference _userType: 'chart_tools_mcp_self'), so we
    // bail early with a clear instruction instead of trying to create them.
    var mcpServerStatus
    try {
      mcpServerStatus = await setupAITeams.createSelfReferentialMcpServer(input, libraries, ctx)
    } catch (err) {
      mcpServerStatus = {
        error: 'Self-referential MCP server config setup threw: ' +
          ((err && err.message) ? err.message : String(err)),
      }
    }
    if (mcpServerStatus && mcpServerStatus.error) {
      return {
        error: mcpServerStatus.error,
        modelCheck: modelCheck,
        wipe: wipeResult,
        knowledgeBase: { userType: kbUserType, status: kbStatus },
        mcpTools: mcpStatus,
        mcpServer: mcpServerStatus,
      }
    }

    const telAgent = await setupAITeams.createTelemetryAgent(input, libraries, ctx, kbUserType)
    const genAgent = await setupAITeams.createGeneralAgent(input, libraries, ctx)
    const rawAgent = await setupAITeams.createRawDataAgent(input, libraries, ctx)
    const chartTelAgent = await setupAITeams.createChartTelemetryAgent(input, libraries, ctx)
    const chartGenAgent = await setupAITeams.createChartGeneralAgent(input, libraries, ctx)
    const chartSkyAgent = await setupAITeams.createChartSkySparkAgent(input, libraries, ctx)
    const skyAgent = await setupAITeams.createSkySparkAgent(input, libraries, ctx)
    const predictAgent = await setupAITeams.createPredictiveAgent(input, libraries, ctx)
    const telTeam = await setupAITeams.createTelemetryTeam(input, libraries, ctx)
    const genTeam = await setupAITeams.createGeneralTeam(input, libraries, ctx)
    const rawTeam = await setupAITeams.createRawDataTeam(input, libraries, ctx)
    const chartTelTeam = await setupAITeams.createChartTelemetryTeam(input, libraries, ctx)
    const chartGenTeam = await setupAITeams.createChartGeneralTeam(input, libraries, ctx)
    const chartSkyTeam = await setupAITeams.createChartSkySparkTeam(input, libraries, ctx)
    const skyTeam = await setupAITeams.createSkySparkTeam(input, libraries, ctx)
    const predictTeam = await setupAITeams.createPredictiveTeam(input, libraries, ctx)

    return {
      message: 'AI agents, teams, MCP tools, and self-referential MCP server config created successfully (8 agents, 8 teams, 6 MCP tools, 1 MCP server config)',
      modelCheck: modelCheck,
      wipe: wipeResult,
      knowledgeBase: { userType: kbUserType, status: kbStatus },
      mcpTools: mcpStatus,
      mcpServer: mcpServerStatus,
      telemetryAgent: telAgent._list?.[0]?._userType,
      generalAgent: genAgent._list?.[0]?._userType,
      rawDataAgent: rawAgent._list?.[0]?._userType,
      chartTelemetryAgent: chartTelAgent._list?.[0]?._userType,
      chartGeneralAgent: chartGenAgent._list?.[0]?._userType,
      chartSkySparkAgent: chartSkyAgent._list?.[0]?._userType,
      skySparkAgent: skyAgent._list?.[0]?._userType,
      predictiveAgent: predictAgent._list?.[0]?._userType,
      telemetryTeam: { name: telTeam._name, _id: telTeam._id },
      generalTeam: { name: genTeam._name, _id: genTeam._id },
      rawDataTeam: { name: rawTeam._name, _id: rawTeam._id },
      chartTelemetryTeam: { name: chartTelTeam._name, _id: chartTelTeam._id },
      chartGeneralTeam: { name: chartGenTeam._name, _id: chartGenTeam._id },
      chartSkySparkTeam: { name: chartSkyTeam._name, _id: chartSkyTeam._id },
      skySparkTeam: { name: skyTeam._name, _id: skyTeam._id },
      predictiveTeam: { name: predictTeam._name, _id: predictTeam._id },
    }
  },
}

export default setupAITeams
