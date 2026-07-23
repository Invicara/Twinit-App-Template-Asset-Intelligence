# Telemetry Setup

> **See also:** [Telemetry data and sources](../../telemetry-data-and-sources.md) for how **seeded demo data** and **live datasource** ingestion fit together, and where the web client reads readings. This page focuses on **configuring an external datasource** (connectors, orchestrators, and eval-data shapes).

## Overview

The telemetry setup connects the app to your external telemetry or BMS datasource (e.g. Skyspark, a building management system, or another provider). When you run the Project Maker’s telemetry setup, it uses the configuration in the Project Maker script to create connectors, sync orchestrators, and collections so the app can ingest and display equipment and points from your datasource.

To connect the app to your datasource you must:

1. **Add your datasource credentials and settings** to the `TELEMETRY_DATASOURCE_PROVIDERS` object in the Project Maker script.
2. **Set the active datasource** by assigning the datasource name (the provider key) to `activeTelemetryProvider` in the same script.

Both values are defined in the Project Maker script.

## Configuring the datasource

### 1. Set `activeTelemetryProvider`

`activeTelemetryProvider` must be set to the **key** of the provider you configure in `TELEMETRY_DATASOURCE_PROVIDERS`. That key is the datasource name (e.g. `"skyspark"`). The Project Maker uses this to decide which provider to use when running telemetry setup.

```js
// Use the same key as one of the keys in TELEMETRY_DATASOURCE_PROVIDERS
const activeTelemetryProvider = "skyspark";
```

### 2. Complete `TELEMETRY_DATASOURCE_PROVIDERS`

`TELEMETRY_DATASOURCE_PROVIDERS` is an object keyed by provider name. Each entry describes one datasource the app can use. You must add your **datasource credentials and settings** to the entry for your provider (or add a new entry with a new key).

Each provider entry must include:

| Property | Description |
| --- | --- |
| **connectorName** | Connector type (e.g. `"J2_connector"` for Skyspark). |
| **connection** | Credentials and endpoint for the datasource. |
| **connection.url** | Base URL of the datasource (e.g. your Skyspark server). |
| **connection.uname** | Username (omit if not used). |
| **connection.pwd** | Password (omit if not used). |
| **connection.project** | Project or site name in the datasource. |
| **processorScript** | IAF script user type and script names used for sync (see below). |
| **orchestratorIds** | User types and display names for sync, realtime, first sync, scheduled, and fetcher orchestrators. |
| **cmd.query** | Query sent to the datasource to fetch equipment and points (e.g. Skyspark Axon expression). |

The **processorScript** object must include:

* `userType` – User type that owns the processor scripts.
* `uploadScriptName` – Script that uploads BMS assets.
* `firstSyncScriptName` – Script for initial sync.
* `scheduledSyncScriptName` – Script for scheduled sync.

The **orchestratorIds** object must include the user types and display names for each orchestrator: `syncUserType`, `syncName`, `realtimeUserType`, `realtimeName`, `firstSyncUserType`, `firstSyncName`, `scheduledUserType`, `scheduledName`, `fetcherUserType`, `fetcherName`. These identify the orchestrators in the platform.

Until you fill in at least one provider (including connection details and `cmd.query`), telemetry setup will not run successfully.

## Example: Skyspark

The following example shows a full Skyspark provider. Replace the placeholder values with your own Skyspark URL, username, password, and project/site name.

```js
const activeTelemetryProvider = "skyspark";

const TELEMETRY_DATASOURCE_PROVIDERS = {
  skyspark: {
    connectorName: "J2_connector",
    connection: {
      url: "https://your-skyspark-server.com",
      uname: "your-username",
      pwd: "your-password",
      project: "your-project-or-site-name"
    },
    processorScript: {
      userType: "iaf_bms_helper",
      uploadScriptName: "uploadBMSAssets",
      firstSyncScriptName: "secondStepFirstSyncOrch",
      scheduledSyncScriptName: "secondStepScheduledSyncOrch"
    },
    orchestratorIds: {
      syncUserType: "skyspark_sync",
      syncName: "skyspark SYNC",
      realtimeUserType: "skyspark_realtime",
      realtimeName: "skyspark REALTIME",
      firstSyncUserType: "bms_first_sync",
      firstSyncName: "Initial telemetry sync",
      scheduledUserType: "sbg_scheduled_sync",
      scheduledName: "SBG Scheduled Sync",
      fetcherUserType: "sbg_aia_fetcher",
      fetcherName: "sbg_aia_fetcher"
    },
    cmd: {
      query: `readAll(equip).sort("dis").map(e => do
        points: readAll(point and equipRef==e->id)
        e.set("points", points)
        end)`
    }
  }
};
```

The `cmd.query` value is a Skyspark Axon expression that reads equipment and their points. You can adjust it to match your Skyspark project’s structure. The telemetry setup and the bmsHelper script use this configuration when creating the connector and running sync.

## Alternative datasources: 

### Connector
For any datasources on the Haystack server, the standard `J2_connector` will allow you to connect to that datasource. When using a datasource that is not on the Haystack server, you must provide a custom connector. See [Connector documentation](https://twinit.dev/docs/apis/rest/datasourcesvc/system-components/system-connectors/j2-connector/) or [Twinit training academy](https://academy.twinit.io/courses/take/5-twinit-self-led-developer-training-intermediate-v2-0/texts/56676217-what-you-will-learn) 

### evalData transformer

If your datasource is not Skyspark, its API may return equipment and points in a different shape. The BMS template expects a **standard eval data shape**. A single transformer function is used for all datasources: for Skyspark it returns `evalData` unchanged; for an alternative datasource you **edit that function** in place to map your API response into the standard shape.

#### Which shape is used where

| Grid shape | Orchestrators / flow | Script functions |
|------------|----------------------|------------------|
| **BMS equipment grid** | **First sync** (e.g. Initial telemetry sync), **scheduled sync** (e.g. SBG Scheduled Sync). The connector runs the same equipment+points query (`cmd.query`), so your transformer must return this shape for those flows. | `bmsEquipmentSync` (creates equipment in `bms_equip_coll`); `inputSensorData` when it detects equipment rows with a nested `points` grid (creates telemetry items and current readings from each point). |
| **Time-series grid** | **Fetcher** (e.g. real-time telemetry fetcher) when it pulls point history (e.g. `hisRead` over an interval). Rows have timestamps and one value per column per time slot. | `inputSensorData` when it detects `cols` and rows with `ts` (historical or current point readings by time). |

Your transformer may need to support both shapes if you use both first/scheduled sync and the fetcher with an alternative datasource: the first sync and scheduled sync pass equipment+points data (BMS equipment grid), while the fetcher may pass point history (time-series grid). Implement logic in `transformToStandardEvalData` to detect and map each format accordingly.

#### Required output shapes

Return either **BMS equipment grid** or **Time-series grid**. Small examples:

**1. BMS equipment grid** — object with `rows`; each row is equipment with `id`, optional `siteRef`/`floorRef`, and `points: { _kind: "grid", rows: [...] }`. Each point has `id` (ref), `navName`, and `curVal` (number, boolean, or `{ _kind: "number", val, unit? }`).

```json
{
  "rows": [
    {
      "id": { "_kind": "ref", "val": "equip-001", "dis": "AHU-01" },
      "siteRef": { "_kind": "ref", "val": "site-1", "dis": "Building A" },
      "floorRef": { "_kind": "ref", "val": "fl-1", "dis": "Floor 1" },
      "points": {
        "_kind": "grid",
        "rows": [
          {
            "id": { "_kind": "ref", "val": "point-001", "dis": "Discharge Air Temp" },
            "navName": "discharge temp",
            "curVal": { "_kind": "number", "val": 18.5, "unit": "°C" }
          },
          {
            "id": { "_kind": "ref", "val": "point-002", "dis": "Supply Fan Status" },
            "navName": "fan status",
            "curVal": true
          }
        ]
      }
    }
  ]
}
```

**2. Time-series grid** — `_kind: "grid"`, `cols` (first column `ts`, then one column per point with `meta.id`, `meta.equipRef`, `meta.navName`, `meta.curVal`), and `rows` with `ts` plus one property per column name (e.g. `v0`, `v1`).

```json
{
  "_kind": "grid",
  "meta": { "ver": "3.0" },
  "cols": [
    { "name": "ts", "meta": { "disKey": "ui::timestamp", "tz": "Dublin" } },
    {
      "name": "v0",
      "meta": {
        "id": { "_kind": "ref", "val": "p:site:r:point-001", "dis": "Discharge Air Temp" },
        "equipRef": { "_kind": "ref", "val": "equip-001", "dis": "AHU-01" },
        "navName": "discharge temp",
        "curVal": { "_kind": "number", "val": 18.5, "unit": "°C" }
      }
    },
    {
      "name": "v1",
      "meta": {
        "id": { "_kind": "ref", "val": "p:site:r:point-002", "dis": "Supply Fan Status" },
        "equipRef": { "_kind": "ref", "val": "equip-001", "dis": "AHU-01" },
        "navName": "fan status",
        "curVal": true
      }
    }
  ],
  "rows": [
    {
      "ts": { "_kind": "dateTime", "val": "2024-04-22T15:00:00+01:00", "tz": "Dublin" },
      "v0": { "_kind": "number", "val": 18.5, "unit": "°C" },
      "v1": true
    },
    {
      "ts": { "_kind": "dateTime", "val": "2024-04-22T16:00:00+01:00", "tz": "Dublin" },
      "v0": { "_kind": "number", "val": 19.2, "unit": "°C" },
      "v1": false
    }
  ]
}
```

No changes are needed in Project Maker or orchestrator params; only edit the transformer when using an alternative datasource.

---
[Developer Guide](../../README.md) · [Telemetry data and sources](../../telemetry-data-and-sources.md)
