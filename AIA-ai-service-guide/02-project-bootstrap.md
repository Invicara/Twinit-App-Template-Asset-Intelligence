# Chapter 02 - Project bootstrap

*The dependency-correct path from an empty Twinit project to a working AI chat and dashboard. As of Project Maker 2.2.x, the whole chain runs automatically; the manual sequence is preserved as an alternative.*

---

## Contents

- [Two paths](#two-paths)
- [Default path: automated by Project Maker](#default-path-automated-by-project-maker)
- [What the automated path actually does](#what-the-automated-path-actually-does)
- [Public exports for partial re-runs](#public-exports-for-partial-re-runs)
- [Verifying the install](#verifying-the-install)
- [Alternative path: standalone scripts (manual)](#alternative-path-standalone-scripts-manual)

---

The AI Service does nothing useful in isolation. It assumes a project context with an OpenAI key in Passport, the right files in the File Service, schema definitions on the relevant Item Service collections, and any backend processor scripts already deployed to the platform. If you skip a step or run them out of order, the failure modes are subtle: an agent will appear to work, then return empty results or 403 the moment a tool tries to read.

The good news is that all of this is now wired into a single button click in the Project Maker factory. The standalone scripts in `setup/scripts/AIA-AI-and-Seed-Data-Scripts/` are retained as a fallback and as the testbed for prompt iteration, but they are no longer the default path.

## Two paths

**Default path (recommended):** Create a new project from the Project Maker factory UI. Enter the project name, paste an OpenAI API key into the masked input next to it, click Create. The factory runs `createNewQuickModelViewProject` which provisions everything end-to-end. See [Default path: automated by Project Maker](#default-path-automated-by-project-maker).

**Alternative path:** Run the standalone scripts in `setup/scripts/AIA-AI-and-Seed-Data-Scripts/` manually against a Twinit project. Use this when you are retrofitting a project created before Project Maker 2.2.0, iterating on AIA logic during development, or doing targeted re-runs of one step against an existing project. See [Alternative path: standalone scripts (manual)](#alternative-path-standalone-scripts-manual).

## Default path: automated by Project Maker

Prerequisites:

- An existing Project Maker factory project (created from the `[setup/template packages/](../setup/template%20packages/)` zip per `[docs/developer guide/template-packages.md](../docs/developer%20guide/template-packages.md)`).
- The current `Project Maker.mjs` script uploaded into that factory project (see `[setup/scripts/Project Maker.mjs](../setup/scripts/Project%20Maker.mjs)`).
- **A per-project OpenAI API key** to paste into the UI. This is entered every time you create a project; STEP 26 uploads it as a Twinit Secret (`_name: 'OPENAI_API_KEY'`) into the new project's namespace. The Project Maker UI treats it as **required at create** — the Create button is disabled until it is filled. The script-side pipeline does not gate at the orchestrator level, so the recovery path for projects created via direct script invocation without the key is `uploadOpenAiSecret` followed by `setupAiTeams` (see [Public exports for partial re-runs](#public-exports-for-partial-re-runs)).
- **An `AIA_CHART_MCP_AUTH` Passport secret** uploaded into the new project's namespace. Generate a **Twinit API Key** in the Console App **scoped to the Application namespace** the new project will live under (Sandbox: [`/passportsvc/api/accounts#authenticator`](https://sandbox-api.invicara.com/passportsvc/api/accounts#authenticator) — Production: [`/passportsvc/api/accounts?continue#authenticator`](https://api.invicara.com/passportsvc/api/accounts?continue#authenticator)), then enter the **API Key ID + Secret** into the Project Maker UI: it base64-encodes them into the `Basic` header and `_uploadMcpAuthSecret` stores the secret in the new project's namespace at STEP 26b. Picking the wrong namespace at API key generation will let setup finish but every chart/predictive widget will fail at conversation time — see [Chapter 12 - The two failure modes](./12-mcp-tool-design.md#the-two-failure-modes). The Project Maker UI now treats both keys as **required at create**: the Create button is disabled until the project name, OpenAI key, and Twinit API Key ID + Secret are all provided. The script-side pipeline still does not gate at the orchestrator level, so the `uploadMcpAuthSecret` + `completeAiSetup` recovery path (which accepts a pre-built `Basic ...` header value) remains for legacy projects or direct script invocations.
- **Optional.** Upload `[telemetry-reference-guide.md](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md)` to the new project's File Service afterwards if you want the Telemetry Assistant to have the ASHRAE / cross-sensor reference knowledge base. The KB step gracefully skips when the file is absent — see [Chapter 05](./05-knowledge-bases.md).

Steps:

1. Open the Project Maker factory project's web client.
2. In the Create Project form, fill in the new project name and (optionally) the OpenAI API key.
3. Click Create. The progress list streams every step in real time.
4. When the run completes, switch into the new project and open the chat surface to verify the four chat teams are listed and the dashboard widgets work.

## What the automated path actually does

The pipeline below runs inside `createNewQuickModelViewProject` in `[setup/scripts/Project Maker.mjs](../setup/scripts/Project%20Maker.mjs)` (mirrored in `[setup/template packages/managerSrc/scripts/Project Maker.mjs](../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs)`):

```mermaid
flowchart TD
    Create[STEP 2: createProject] --> Switch[STEP 3: switchProject]
    Switch --> Admin[STEPS 4-6: Admin group + user config]
    Admin --> ImportOrch[STEPS 10-11: Import helper + bimpk orchestrator]
    ImportOrch --> Gis[STEPS 12-15: Secrets coll + Mapbox]
    Gis --> Tel[STEP 18: runFullTelemetrySetup]
    Tel --> AiaUp[STEP 25: Upload aiaSetupTemplate script]
    AiaUp --> OpenKey[STEP 26: _uploadOpenAiSecret]
    OpenKey --> McpKey[STEP 26b: _uploadMcpAuthSecret]
    McpKey --> Aia[STEP 27: _runAiaSetup]
    Aia --> Advisory[STEP 28: complete + secretAdvisory if MCP secret missing]
    Advisory --> Done[New project ready]

    subgraph aia [STEP 27 - _runAiaSetup]
      Bms[_seedBmsData]
      Gen[_seedGeneralData]
      Sch[_applySchemaDefinitions]
      Kb["_createTelemetryKnowledgeBase<br/>(graceful skip if KB file absent)"]
      McpTools[_aiaCreateChartMcpTools]
      McpCfg["_aiaCreateSelfReferentialMcpServer<br/>(no gate; returns secretAdvisory)"]
      Teams[_setupAiTeams]
      Bms --> Gen --> Sch --> Kb --> McpTools --> McpCfg --> Teams
    end
```



Step-by-step:

- **STEPS 1-15.** Existing project-creation work: admin user group, configs, import-helper script + bimpk orchestrator, secrets collection, Mapbox script, Mapbox permission profile and token orchestrator.
- **STEP 18 - `runFullTelemetrySetup`.** Telemetry collections, SkySpark SYNC / REALTIME / first-sync / fetcher / scheduled-sync orchestrators, alerts backfill + scheduled orchestrators (with defensive try/catch so transient network blips on the 90-day backfill do not abort the run — see release notes for v2.2.2).
- **STEP 25 - Upload `aiaSetupTemplate` script.** Copies the AIA setup script template into the new project so its concern helpers (`_uploadOpenAiSecret`, `_uploadMcpAuthSecret`, `_runAiaSetup`, ...) can be loaded by name on the next step.
- **STEP 26 - `_uploadOpenAiSecret`.** Uploads the OpenAI key entered in the UI as a Twinit Secret (`_name: 'OPENAI_API_KEY'`) inside the new project. The UI treats this field as **required at create**, so the helper expects a value; idempotent — rotates the value via `updateSecret` if a same-named secret already exists. Direct script invocations that omit the key are still tolerated (callback message logged, AIA setup runs but agents will fail at conversation time until the key is uploaded via `uploadOpenAiSecret`).
- **STEP 26b - `_uploadMcpAuthSecret`.** Uploads the `AIA_CHART_MCP_AUTH` Passport secret into the new project's namespace, built from the Twinit API Key ID + Secret the UI base64-encodes into a `Basic` header. Same required-at-create + idempotent semantics as STEP 26. Recovery path for projects created without it: `Project Maker > uploadMcpAuthSecret { mcpAuthHeader: "Basic ..." }`.
- **STEP 27 - `_runAiaSetup`.** Orchestrates the AIA helpers in dependency order:
  - `_seedBmsData` — four BMS collections (systems, components, spaces, sensor points) plus deterministic hourly telemetry readings across a wide window anchored to seed-time (defaults: 90 days back, 365 days forward — surfaced only as real time reaches each row, so a single seed stays fresh for ~12 months without reseeding).
  - `_seedGeneralData` — `ai_demo_assets_coll` and `ai_demo_maintenance_coll` plus the asset → maintenance relations.
  - `_applySchemaDefinitions` — uploads the combined `_itemTypes` + `_readingTypes` and stamps each collection with its types.
  - `_createTelemetryKnowledgeBase` — creates the KB from `telemetry-reference-guide.md` if present in File Service; logs a skip otherwise.
  - `_aiaCreateChartMcpTools` — registers the six `user_mcp_tool` wrappers pointing at the `chart_tools_scripts` upload (best-effort, non-fatal).
  - `_aiaCreateSelfReferentialMcpServer` — upserts the `chart_tools_mcp_self` `ExternalMCPServerConfig` that the chart / predictive agents reference. **No gate on the `AIA_CHART_MCP_AUTH` secret**: the config is always created. If the secret isn't found in this project's namespace, the step returns a `secretAdvisory` (not a failure), `_setupAiTeams` still creates all 8 agents/teams, and Project Maker surfaces the advisory at the end. Add the secret at the application namespace or per-project (`uploadMcpAuthSecret`) — no re-provisioning needed. See [Chapter 12 - The MCP auth secret (per project, no gate)](./12-mcp-tool-design.md#the-mcp-auth-secret-per-project-no-gate).
  - `_setupAiTeams` — creates the chat agents, hidden chart agents, and their teams. Always runs (no gate on `AIA_CHART_MCP_AUTH`); only a hard config-creation failure earlier in the chain would skip it. STEP 28 then surfaces any `secretAdvisory` returned by the MCP step.

The whole AIA block is wrapped in its own try/catch so any failure logs a callback but does not abort project creation. The same is true for the alert backfill run inside STEP 18 (see [Chapter 13](./13-testing-and-iteration.md) for the defensive patterns used).

## Public exports for partial re-runs

Project Maker exposes several public exports for re-running individual steps against an existing project. Useful when you need to retrofit an older project, iterate on one helper, or recover from a partial failure without re-running the full create flow:


| Export                         | What it does                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `runAiaSetup`                  | Equivalent of STEP 27 — runs the full AIA chain. Pass `input.deleteExisting=true` to force a clean rebuild of agents/teams.                    |
| `seedBmsData`                  | Re-seed the four BMS demo collections + telemetry readings.                                                                                    |
| `seedGeneralData`              | Re-seed assets + maintenance collections.                                                                                                      |
| `applySchemaDefinitions`       | Re-apply schema and stamp `_itemTypes` on each collection.                                                                                     |
| `createTelemetryKnowledgeBase` | Re-attempt KB creation after uploading `telemetry-reference-guide.md`.                                                                         |
| `setupAiTeams`                 | Recreate the AIA agents and teams. Pass `input.deleteExisting=true` where supported, `input.kbUserType` to attach a KB to the Telemetry agent. |
| `wipeAiaSetup`                 | Remove AIA seed collections + AIA agents/teams. Telemetry orchestrators are left intact.                                                       |
| `uploadOpenAiSecret`           | Upload or rotate `OPENAI_API_KEY` in the current project. Pair with `setupAiTeams` to retrofit AI to an existing project.                      |
| `runFullTelemetrySetup`        | Re-run the full telemetry pipeline (idempotent for collection creation).                                                                       |
| `wipeTelemetrySetup`           | Remove telemetry orchestrators + BMS collections.                                                                                              |


Run any of these from the Twinit IDE script runner against the target project. All of them resolve `_namespaces` via `IafProj.getCurrent(ctx)` so they always target the currently-active project.

## Verifying the install

Open the chat surface in the running web client and confirm the team selector lists Telemetry / General / Raw Data / SkySpark. Ask the Telemetry team a known prompt (for example "How many sensors are tracking CO2 in Meeting Room 1?"). Then open the AI dashboard and create a new chart widget to confirm the hidden Chart Widget teams are reachable from the dashboard.

If the chat selector is empty or the smoke prompt returns an error mentioning the OpenAI provider, the most likely cause is the OpenAI key being absent in the project. Upload it via Twinit IDE → Project Settings → Secrets (or call `uploadOpenAiSecret` from the script runner), then re-run `setupAiTeams` to create the agents.

## Alternative path: standalone scripts (manual)

Use this path when you are retrofitting a project created before Project Maker 2.2.0, when you are iterating on AIA logic during development, or when you need to re-run one specific step against an existing project without touching the rest.

Prerequisites:

- A Twinit project (created via the Project Maker or manually).
- An OpenAI API key uploaded to the project via the Twinit IDE under Project Settings → Secrets (or via the `uploadOpenAiSecret` export described above). This is per-project.
- The `AIA_CHART_MCP_AUTH` Passport secret resolvable for the project (uploaded per-project via the Project Maker UI / `uploadMcpAuthSecret`, or via an API key scoped to the application namespace — see [Chapter 12 - The MCP auth secret (per project, no gate)](./12-mcp-tool-design.md#the-mcp-auth-secret-per-project-no-gate)). `setupAll` in step 5 still upserts the self-referential MCP server config when the secret is missing — the chart/predictive widgets only fail at runtime, the rest of the AIA stack provisions either way.
- The Twinit IDE extension installed locally for running scripts and uploading files.

The full canonical sequence lives in `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/00-README.md](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/00-README.md)`. The condensed version:

### Step 0a - Upload the knowledge base file

**Optional.** Upload `[telemetry-reference-guide.md](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md)` to the project's File Service via the Twinit IDE file browser. The KB is a demonstration, not a requirement — see [Chapter 05](./05-knowledge-bases.md). If you skip it, `setupAll` in step 4 records the KB as `'skipped'` and creates the Telemetry agent with an empty `_knowledgebases` array; everything else still works.

### Step 0b - Deploy the BMS equipment processor

Deploy `06-bmsEquipmentProcessor.mjs` to the platform with `_userType: "iaf_bms_equipments.js"`. This is a backend script invoked by orchestrators; it is *not* a script you run from the IDE script runner. It must be in place before step 2b can create the SkySpark sync orchestrators that reference it. (The automated path performs the equivalent by deploying `bmsEquipmentTemplate.mjs` from the factory's template-script discovery.)

Steps 0a and 0b are independent and can be done in either order.

### Steps 1, 2a, 2b - Seed data

With the prerequisites done, you can run the three seed scripts. They are independent of each other and can run in parallel:

- `01-seedBMSData.mjs` - synthetic BMS systems, components, spaces, and hourly sensor readings across a wide rolling window (~90 days back / ~365 days forward by default, configurable via `input.daysBack` / `input.daysForward`).
- `02a-seedGeneralData.mjs` - building assets and maintenance work orders.
- `02b-setupTelemetryDatasource.mjs` - SkySpark datasource integration and orchestrators (depends on step 0b being deployed).

The schema script in step 3 expects all three to have completed before it runs.

### Step 3 - Schema definitions

Run `03-schemaDefinitions.mjs` after all the seed scripts have completed. This uploads `_itemTypes` and `_readingTypes` and stamps each collection with its types. Schemas are mandatory for the query tools the agents rely on — see [Chapter 04](./04-tools-and-schemas.md) for why. If you skip this step, the agents will be created in step 4 but their queries will return empty or hallucinated results.

### Step 4 - Chart tool script upload

Upload `[07-chartToolsScripts.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs)` to the project as a script with `_userType: 'chart_tools_scripts'`. This is required before the MCP tool wrappers can call `getTelemetrySeriesForChart`, `BuildChartSpec`, `RunForecast`, and the other chart methods.

### Step 5 - Agents, teams, MCP tools, and the knowledge base

Run `setupAll` in `04-setupAITeams.mjs`. It validates model availability, creates or skips the knowledge base, registers the six MCP chart tools, upserts eight agents, and upserts eight teams. Agents are created before the teams that reference them. The function returns a summary object with each resource's `_id` and `_userType` plus MCP tool registration status.

### Step 6 - Smoke tests

Run functions in `05-testAITeams.mjs` to confirm teams and tools are alive end to end. The v2 minimum set is `testBuildChartSpecValidation`, `testRunForecastBranches`, `testChartTelemetryAgentStrictJson`, `testChartGeneralAgentStrictJson`, `testChartSkySparkAgentStrictJson`, and `testPredictiveAgentSingleTurn`.

---

## Source files referenced

- `[setup/scripts/Project Maker.mjs](../setup/scripts/Project%20Maker.mjs)` and `[setup/template packages/managerSrc/scripts/Project Maker.mjs](../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs)` - the automated pipeline (`createNewQuickModelViewProject`, `runFullTelemetrySetup`, `_uploadOpenAiSecret`, `_runAiaSetup`, all public exports listed above). Mirror copies must be kept in sync.
- `[app/ipaCore/pageComponents/projectMaker/ProjectCreate/ProjectCreate.jsx](../app/ipaCore/pageComponents/projectMaker/ProjectCreate/ProjectCreate.jsx)` - the Create Project form, including the OpenAI key input.
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/00-README.md](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/00-README.md)` - canonical manual run order and step-by-step.
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/01-seedBMSData.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/01-seedBMSData.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/02a-seedGeneralData.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/02a-seedGeneralData.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/02b-setupTelemetryDatasource.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/02b-setupTelemetryDatasource.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/03-schemaDefinitions.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/06-bmsEquipmentProcessor.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/06-bmsEquipmentProcessor.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs)`
- `[setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md)`
- `[docs/release-notes.md](../docs/release-notes.md)` - the 2.2.0 / 2.2.1 / 2.2.2 entries that landed this automation

## See also

- [Chapter 01 - Mental model](./01-mental-model.md)
- [Chapter 04 - Tools and schemas](./04-tools-and-schemas.md)
- [Chapter 05 - Knowledge bases](./05-knowledge-bases.md)
- [Chapter 13 - Testing and iteration](./13-testing-and-iteration.md) - includes the dual-source sync caveat for editing AIA prompts/schemas

