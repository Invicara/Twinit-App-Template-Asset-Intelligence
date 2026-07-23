# AIA Unified Scripts — Setup Guide

> **Status (Project Maker 2.3.0 and later — MCP Tools v2):** the full AIA stack is now **run automatically** as part of `createNewQuickModelViewProject` (inlined into `setup/template packages/managerSrc/scripts/Project Maker.mjs`). A single click produces a project with:
>
> - BMS / general seed data + schemas + telemetry knowledge base
> - The chart-tools implementation script (`chartToolsTemplate.mjs`) uploaded as `_userType: 'chart_tools_scripts'`
> - **6 MCP chart tools** (user_mcp_tool) registered against that script
> - **8 AI agents + 8 teams** (telemetry, general, raw, chart-telemetry, chart-general, chart-skyspark, skyspark-chat, predictive)
>
> The Project Maker UI still includes the masked **OpenAI API Key** input next to the project name; when filled, the key is uploaded as a Twinit Secret before the AI agents are created.
>
> **Two API keys, two scopes:**
>
> - The **OpenAI API key** (above) is **per-project** — entered in the Project Maker UI every time and uploaded into the new project's namespace by STEP 18b. Leaving it blank logs a clear warning and gracefully skips agent creation (seeds, schemas, KB, MCP tools still land). Call `uploadOpenAiSecret` → `completeAiSetup` later to finish.
> - The MCP-tool auth secret **`AIA_CHART_MCP_AUTH`** is **one-time and namespace-wide**. The chart and predictive agents reach the 6 MCP tools through a self-referential `ExternalMCPServerConfig` (`chart_tools_mcp_self`) that resolves this secret by name. There is no platform API to mint an API key, so this remains an operator step — but it only has to be done **once per parent namespace**. Every project subsequently created under that namespace inherits the secret automatically, and no extra step is required at project create time.
>
> **One-time namespace setup (run only when the secret does not yet exist for the parent namespace):**
>
> ```bash
> NS="AIAUP_xxxxxxxx"                # parent namespace for all AIA projects
> APIKEY_ID="<apiKeyId>"             # Console App > Passport > API Keys (scoped to NS)
> APIKEY_SECRET='<secretKey>'
> HEADER_VALUE="Basic $(printf '%s' "$APIKEY_ID:$APIKEY_SECRET" | base64 | tr -d '\n')"
> curl -sS -X POST \
>   "https://sandbox-api.invicara.com/passportsvc/api/v1/secrets?nsfilter=$NS" \
>   -H "Authorization: $HEADER_VALUE" \
>   -H "Content-Type: application/json" \
>   --data @- <<EOF
> [
>   {
>     "_name": "AIA_CHART_MCP_AUTH",
>     "_value": "$HEADER_VALUE",
>     "_userType": "system_secrets",
>     "_namespaces": ["$NS"],
>     "_description": "Self-referential MCP Authorization header used by the chart agents."
>   }
> ]
> EOF
> unset NS APIKEY_ID APIKEY_SECRET HEADER_VALUE
> ```
>
> If the namespace secret is missing when STEP 19 runs (typically only the very first time you create a project under a fresh namespace), `_runAiaSetup` returns without creating the 8 agents/teams and emits a clear recovery message via the callback. After adding the namespace secret above, run `Project Maker > completeAiSetup` (idempotent — re-runs MCP tools + self MCP server config + 8 agents/teams). See AIA AI Service Guide chapter 12 ("The MCP auth secret (set once per namespace)") for the full explanation.
>
> The standalone scripts in this folder are retained for:
>
> - Manual re-runs against a project that was created **before** Project Maker 2.3.0 (use `runAiaSetup` / `completeAiSetup` on `Project Maker.mjs` for the equivalent inlined flow).
> - Retrofitting an existing 2.2.x project to MCP Tools v2: upload `07-chartToolsScripts.mjs` as `chart_tools_scripts`, then run `completeAiSetup`.
> - Development iteration on the AIA logic (edit a script here, run it standalone, then port back into `Project Maker.mjs` / `chartToolsTemplate.mjs`).
> - Targeted re-runs of individual steps (e.g. re-seeding BMS data, refreshing AI teams) without touching the rest of the project.
>
> The `telemetry-reference-guide.md` knowledge base file upload remains **manual** in both flows (see Prerequisites below).

## Overview

These scripts provision the **Asset Intelligence Application (AIA)** backend on a new Twinit project. They are split by developer ownership so each person maintains their own scripts independently.

| Owner  | Scope |
|--------|-------|
| AI Chat      | Synthetic BMS demo data, assets, maintenance, schema definitions, AI agents/teams, knowledge base |
| AI Dashboard | SkySpark telemetry datasource setup, schema definitions for SkySpark collections, Chart Widget AI agent/team |

All scripts are **Twinit Client Scripts** (ES modules, `export default scriptModule`). Run them via the Twinit VS Code extension or the Twinit IDE script runner.

---

## Prerequisites

Before running any script you must have:

1. **A Twinit project** — either created via the Project Maker or manually. The scripts are self-contained and do not assume the Project Maker has run.
2. **An OpenAI API key uploaded** to the project via the Twinit IDE (Project Settings > Secrets). This is per-project.
3. **The `AIA_CHART_MCP_AUTH` Passport secret in the parent namespace** (one-time, namespace-wide — set once via `curl` against the Passport secret service using the block in the status banner above; inherited by every project under that namespace). Required for step 4 (`setupAll`) to upsert the self-referential `chart_tools_mcp_self` `ExternalMCPServerConfig` that the 6 chart / predictive agents reference.
4. **`telemetry-reference-guide.md` uploaded** to the project's File Service via the Twinit IDE file browser (used as an AI Knowledge Base for the Telemetry Assistant).

---

## File Structure

```
setup/scripts/AIA-AI-and-Seed-Data-Scripts/
├── 00-README.md                              ← This file
├── 01-seedBMSData.mjs                        ← [AI Chat]      Synthetic BMS collections + items + telemetry
├── 02a-seedGeneralData.mjs                   ← [AI Chat]      Assets + maintenance collections + items
├── 02b-setupTelemetryDatasource.mjs          ← [AI Dashboard] SkySpark collections, orchestrators, initial sync
├── 03-schemaDefinitions.mjs                  ← [Unified]      All schema definitions (AI Chat + AI Dashboard)
├── 04-setupAITeams.mjs                       ← [Unified]      8 AI agents + 8 teams + knowledge base + MCP chart tools
├── 05-testAITeams.mjs                        ← [AI Chat]      Test harness for all AI teams
├── 06-bmsEquipmentProcessor.mjs             ← [AI Dashboard] Backend script: BMS equipment sync + telemetry processor (DEPLOY)
├── 07-chartToolsScripts.mjs                  ← [Unified]      MCP chart tool scripts (uploaded as _userType: chart_tools_scripts)
└── telemetry-reference-guide.md              ← [AI Chat]      KB file to upload to File Service
```

---

## Run Order

| Step | Script | Action | Owner | Depends On |
|------|--------|--------|-------|------------|
| 0a | `telemetry-reference-guide.md` | Upload to File Service | AI Chat | Project exists |
| 0b | `06-bmsEquipmentProcessor.mjs` | Deploy to platform as backend script (`_userType: iaf_bms_equipments.js`) | AI Dashboard | Project exists |
| 0c | `07-chartToolsScripts.mjs` | Upload to project as a script with `_userType: 'chart_tools_scripts'`. Re-upload whenever this file changes (e.g. the windowed `_ts` read query landed here) | Unified | Project exists |
| 1 | `01-seedBMSData.mjs` | Run → `runAll` (optionally pass `input.daysBack` / `input.daysForward` to widen or shrink the runway) | AI Chat | Project exists |
| 2a | `02a-seedGeneralData.mjs` | Run → `runAll` | AI Chat | Project exists (parallel with 1 and 2b) |
| 2b | `02b-setupTelemetryDatasource.mjs` | Run → `runAll` | AI Dashboard | Step 0b (BMS processor deployed) (parallel with 1 and 2a) |
| 3 | `03-schemaDefinitions.mjs` | Run → `runAll` | Unified | Steps 1, 2a, and 2b all complete |
| 4 | `04-setupAITeams.mjs` | Run → `setupAll` (re-bakes agent prompts and re-registers the 6 MCP chart tools) | Unified | Steps 0a, 0c, 3 |
| 5 | `05-testAITeams.mjs` | Run → `testSeedDataInvariants` first (seed-only integrity check: physical bounds, EM-MAIN >= subs, freshness, read clamp), then `testBuildChartSpecValidation`, `testRunForecastBranches`, and the four strict-JSON chart-agent tests | Unified | Step 4 (testSeedDataInvariants only needs steps 0c + 1) |

### Dependency Diagram

```
  Project exists
       │
       ├── Step 0a: Upload telemetry-reference-guide.md
       └── Step 0b: Deploy 06-bmsEquipmentProcessor.mjs (AI Dashboard)
       │
    ┌──┴────────┬───────────────┐
    │           │               │
    ▼           ▼               ▼
 Step 1      Step 2a         Step 2b
 seedBMS     seedGeneral     setupTelemetry
 (AI Chat)   (AI Chat)       Datasource (AI Dashboard)
    │           │            needs 0b deployed
    │           │               │
    └─────┬─────┘───────────────┘
          │
          ▼
       Step 3
       schemas (AI Chat + AI Dashboard types)
          │
          ▼
       Step 4
       AI Teams + Chart Widget (all 8 agents, 8 teams)
       needs 0a
          │
          ▼
       Step 5
       Tests
```

---

## What Each Step Creates

### Step 1 — `01-seedBMSData.mjs`
| Collection `_userType` | Kind | Contents |
|------------------------|------|----------|
| `bms_systems_coll` | NamedUserCollection | 3 HVAC systems |
| `bms_components_coll` | NamedUserCollection | 18 components (AHUs, chillers, fans, sensors, electricity meters) |
| `bms_spaces_coll` | NamedUserCollection | 9 building spaces |
| `bms_sensor_points_coll` | NamedTelemetryCollection | 11 sensor points (8 building sensors + 3 electricity meters) + hourly readings across a rolling 90-days-back / 365-days-forward window anchored to seed-time now (~120k rows total). Values are deterministic per `(sourceId, calendar hour)`; the chart tool's windowed `_ts` read query + `Date.now()` clamp in 07-chartToolsScripts.mjs reveals the forward runway only as real time reaches it, so a single seed stays fresh for ~12 months. |

Relationships: System → Components, Component → SensorPoints, Space → SensorPoints

### Step 2a — `02a-seedGeneralData.mjs`
| Collection `_userType` | Kind | Contents |
|------------------------|------|----------|
| `ai_demo_assets_coll` | NamedUserCollection | 23 building assets across 9 categories |
| `ai_demo_maintenance_coll` | NamedUserCollection | 12 maintenance work orders |

Relationships: Asset → MaintenanceRecords

### Step 2b — `02b-setupTelemetryDatasource.mjs`
| Collection `_userType` | Kind | Contents |
|------------------------|------|----------|
| `bms_equip_coll` | NamedTelemetryCollection | BMS equipment from SkySpark (populated by sync) |
| `iaf_telemetry_timeseries` | NamedTelemetryCollection | Sensor point readings (populated by sync) |
| `bms_assets` | NamedUserCollection | BMS assets from SkySpark (populated by sync) |

Also creates:
- **skyspark SYNC** datasource orchestrator
- **skyspark REALTIME** datasource orchestrator
- **Initial telemetry sync** orchestrator (runs the first data pull)
- **sbg_aia_fetcher** real-time fetcher orchestrator
- **SBG Scheduled Sync** scheduled orchestrator (every 5 minutes)

Individual functions available: `recreateTelemetryCollections`, `enableDatasourceIntegration`, `runInitialDatasourceSync`, `createDatasourceFetcher`, `createScheduledSync`, `wipeEverything`

### Step 3 — `03-schemaDefinitions.mjs`
Uploads the combined schema definition (`_itemTypes` + `_readingTypes`) and stamps each collection with its `_itemTypes`.

| `_itemType` | Collection | Owner |
|-------------|------------|-------|
| BMSSystem | `bms_systems_coll` | AI Chat |
| BMSComponent | `bms_components_coll` | AI Chat |
| Space | `bms_spaces_coll` | AI Chat |
| SensorDataPoint | `bms_sensor_points_coll` | AI Chat |
| Asset | `ai_demo_assets_coll` | AI Chat |
| MaintenanceRecord | `ai_demo_maintenance_coll` | AI Chat |
| BMSEquipment | `bms_equip_coll` | AI Dashboard |
| BMSAsset | `bms_assets` | AI Dashboard |
| BMSSensorPoint | `bms_points_coll` (via _name lookup) | AI Dashboard |

### Step 4 — `04-setupAITeams.mjs`

Creates **8 agents + 8 teams** (4 user-facing chat teams + 4 hidden chart-widget teams), the knowledge base, 6 MCP chart tools, and a self-referential MCP server config that wires those tools back to the chart agents.

| Entity | `_userType` (Agent) / `_name` (Team) | Type | Visible in chat? |
|--------|--------------------------------------|------|------------------|
| Telemetry Assistant Agent | `telemetry_assistant_agent` | Agent | — |
| General Assistant Agent | `general_assistant_agent` | Agent | — |
| Raw Data Assistant Agent | `raw_data_assistant_agent` | Agent | — |
| SkySpark Assistant Agent | `skyspark_assistant_agent` | Agent | — |
| Chart Telemetry Agent | (hidden, fed via MCP) | Agent | — |
| Chart General Agent | (hidden, fed via MCP) | Agent | — |
| Chart SkySpark Agent | (hidden, fed via MCP) | Agent | — |
| Predictive Analytics Agent | (hidden, fed via MCP) | Agent | — |
| Telemetry Assistant | `'Telemetry Assistant'` | Team | Yes |
| General Assistant | `'General Assistant'` | Team | Yes |
| Raw Data Assistant | `'Raw Data Assistant'` | Team | Yes |
| SkySpark Assistant | `'SkySpark Assistant'` | Team | Yes |
| Chart Widget Team (Telemetry) | `'Chart Widget Team (Telemetry)'` | Team | No (dashboard widgets) |
| Chart Widget Team (General) | `'Chart Widget Team (General)'` | Team | No (dashboard widgets) |
| Chart Widget Team (SkySpark) | `'Chart Widget Team (SkySpark)'` | Team | No (dashboard widgets) |
| Chart Widget Team (Predictive) | `'Chart Widget Team (Predictive)'` | Team | No (predict-widget flow) |
| Telemetry Reference Guide | `{ns}_telemetry_reference_guide` | Knowledge Base | — |
| GetTelemetrySeriesForChart, GetSkySparkTelemetrySeriesForChart, AggregateItemsForChart, CrossReferenceItemsForChart, BuildChartSpec, RunForecast | `user_mcp_tool` | MCP Tools (6) | — |
| `chart_tools_mcp_self` | `ExternalMCPServerConfig` | MCP Server Config | — |

---

## Backend Scripts (Deploy, Don't Run)

Step 0b is **not** a script you run from the IDE script runner. It is a **backend script** that you deploy (upload) to the Twinit platform so that orchestrators and the frontend can call it at runtime.

### `06-bmsEquipmentProcessor.mjs` — [AI Dashboard]

This is the BMS equipment orchestrator processor script. It contains the functions that the SkySpark datasource orchestrators call when they sync data:

- `secondStepFirstSyncOrch` — called by the "Initial telemetry sync" orchestrator
- `secondStepScheduledSyncOrch` — called by the "SBG Scheduled Sync" orchestrator
- `uploadBMSAssets` — called by the "skyspark SYNC" orchestrator
- `inputSensorData` — processes SkySpark eval data into telemetry readings
- `bmsEquipmentSync` — transforms and stores BMS equipment items

Deploy to the platform with `_userType: "iaf_bms_equipments.js"` (this is the value referenced by `02b-setupTelemetryDatasource.mjs` in its orchestrator task params).

---

## SkySpark Telemetry Configuration

The SkySpark connection details are configured in `02b-setupTelemetryDatasource.mjs` at the top of the file in `TELEMETRY_DATASOURCE_PROVIDERS`. To use a different datasource, add a new provider key and set `activeTelemetryProvider` accordingly.

The orchestrators reference the BMS processor script by `_userType: "iaf_bms_equipments.js"`. This is `06-bmsEquipmentProcessor.mjs` — it must be deployed to the platform (step 0b) before running step 2b.

---

## Script Metadata

When uploading these scripts to the Twinit platform, use:

| Field | Value |
|-------|-------|
| `_userType` | `aia-setup` |
| `_name` | Match the filename (e.g. `01-seedBMSData`) |
| `_shortName` | Match the filename |
