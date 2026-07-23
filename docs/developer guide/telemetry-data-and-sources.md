[Developer Guide](./README.md) < Back | **Telemetry data and sources** | Next > [AI Agents and Teams](./ai-agents-and-teams.md)

---

# Telemetry data and sources

This page is the **entry point** for understanding where BMS-style telemetry data comes from in this template, how it lands in the **Item Service**, and where the **web client** reads it. Detailed steps for wiring an **external** building datasource (connectors, orchestrators, eval-data shapes) are in the dedicated guide below—this page does not repeat that material.

## Two ways to obtain telemetry-shaped data

| Path | Purpose | Primary scripts / files |
| ---- | ------- | ------------------------- |
| **Seeded demo data** | Quick start, AI demos, and UI development **without** a live BMS connection | [`setup/AI-Chat-Scripts/seedBMSData.mjs`](../../setup/AI-Chat-Scripts/seedBMSData.mjs) |
| **Live datasource** | Sync equipment and points from a real system (for example Skyspark via `J2_connector`) | [`setup/scripts/Project Maker.mjs`](../../setup/scripts/Project%20Maker.mjs), [`setup/scripts/bmsHelperTemplate.mjs`](../../setup/scripts/bmsHelperTemplate.mjs), plus equipment processing under [`setup/template packages/managerSrc/scripts/`](../../setup/template%20packages/managerSrc/scripts/) |

You can use **only** the seed path for local experimentation. The **live** path is what you extend when replacing the default datasource with your own service, subject to the eval-data contracts described in [Telemetry Setup (datasource configuration)](./implementation/data/telemetry-setup.md).

## Seeded demo data (default BMS dataset)

[`seedBMSData.mjs`](../../setup/AI-Chat-Scripts/seedBMSData.mjs) populates the project **directly** via the Item Service:

- Creates **NamedUserCollections** for systems, components, and spaces (`bms_systems_coll`, `bms_components_coll`, `bms_spaces_coll`).
- Creates a **NamedTelemetryCollection** for sensor points (`bms_sensor_points_coll`) with `_tsProperties` (for example hourly granularity).
- Inserts **related items** for systems, components, spaces, and sensor data points, including **relationships** between components, spaces, and sensors.
- Generates roughly **30 days** of **synthetic** hourly readings per sensor (`generateReadings`) and writes them with `createRelatedReadingItems`, including `_tsMetadata` (`_sourceId`, `_telItemId`).

That script is the “default data” story: no connector runs; readings are produced in code for demonstration. Run order for AI features is documented in [`setupAITeams.mjs`](../../setup/AI-Chat-Scripts/setupAITeams.mjs) (seed scripts before AI setup).

## Live datasource (Project Maker and BMS helper)

When you configure telemetry in **Project Maker**, the template provisions connectors, orchestrators, and processor scripts so eval data from your provider can be transformed and written into the expected collections. The exact provider settings, `cmd.query`, and orchestrator user types are documented here:

- **[Telemetry Setup — datasource configuration](./implementation/data/telemetry-setup.md)** — `activeTelemetryProvider`, `TELEMETRY_DATASOURCE_PROVIDERS`, Skyspark example, **alternative datasources**, and the **standard eval shapes** (BMS equipment grid vs time-series grid).

Supporting code you will touch when changing how raw vendor data is interpreted:

- **[`setup/scripts/Project Maker.mjs`](../../setup/scripts/Project%20Maker.mjs)** — top of file: `activeTelemetryProvider` and `TELEMETRY_DATASOURCE_PROVIDERS`; telemetry setup tasks use `getActiveTelemetryDatasourceConfig` and related helpers (see comments in that file).
- **[`setup/template packages/managerSrc/scripts/bmsDatasourceAdapterTemplate.mjs`](../../setup/template%20packages/managerSrc/scripts/bmsDatasourceAdapterTemplate.mjs)** — `transformToStandardEvalData*`: for Skyspark-compatible eval results, data is mapped to standard shapes; for another API, edit this file only. Composed into `iaf_bms_helper` at project create. See [bms-and-telemetry-datasource-setup.md](./implementation/data/bms-and-telemetry-datasource-setup.md).
- **[`setup/template packages/managerSrc/scripts/bmsEquipmentTemplate.mjs`](../../setup/template%20packages/managerSrc/scripts/bmsEquipmentTemplate.mjs)** — equipment sync, historical/current handling, and Item Service reads such as `getRelatedReadingItems`; comments reference the same telemetry-setup doc for alternative datasource mapping.

To **swap in your own telemetry service**, you typically: add a provider entry (or replace the active one) in Project Maker, ensure your connector (or custom connector) returns eval data your transformer can normalize, implement `transformToStandardEvalData` accordingly, and run the Project Maker telemetry setup so orchestrators and collections align with your deployment. See [Telemetry Setup](./implementation/data/telemetry-setup.md) for connector notes and JSON shape examples.

## What about `importHelperTemplate.mjs`?

[`setup/scripts/importHelperTemplate.mjs`](../../setup/scripts/importHelperTemplate.mjs) is used for **BIM model import** (orchestrated file import workflows). It is **not** part of the BMS telemetry ingestion path. Use the BMS/telemetry scripts above for time-series and equipment sync.

## How the web client retrieves and uses telemetry

After data exists in the Item Service (seed or sync), the UI and AI layers read it through normal platform APIs:

- **[`app/ipaCore/components/AIAssistantChat/useItemServiceData.js`](../../app/ipaCore/components/AIAssistantChat/useItemServiceData.js)** — discovers collections, loads items, and fetches readings via `IafItemSvc.getRelatedReadingItems` for telemetry collections.
- **[`app/ipaCore/components/AIAssistantChat/LiveSeedDataViewerComponent.jsx`](../../app/ipaCore/components/AIAssistantChat/LiveSeedDataViewerComponent.jsx)** — surfaces summaries and charts over recent readings.
- **AI Assistant** — agents do not read the DB directly; they use Twinit AI tools (`GetRelatedItemsTool`, `GraphQueryTool`, etc.) against the same collections once [AI agents are set up](./ai-agents-and-teams.md).

So: **telemetry storage and retrieval** are Item Service–centric; **ingestion** is either script-seeded or datasource-driven as in the table above.

---

[Developer Guide](./README.md) < Back | **Telemetry data and sources** | Next > [AI Agents and Teams](./ai-agents-and-teams.md)
