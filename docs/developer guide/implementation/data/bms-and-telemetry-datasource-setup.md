# BMS and telemetry datasource setup

## Overview

The telemetry setup connects the app to your external telemetry or BMS datasource (e.g. Skyspark, a building management system, or another provider). When you run the Project Maker’s telemetry setup, it uses the configuration in the Project Maker script to create connectors, sync orchestrators, and collections so the app can ingest and display equipment and points from your datasource.

The BMS helper script normalizes connector `**evalData`** in two places: `**transformToStandardEvalDataForAlerts**` (alerts → `**bms_alert_backfill**`) and `**transformToStandardEvalDataForEquip**` (equipment → `**bms_equipment_points**`). First sync and scheduled sync expand equipment standard eval to a Haystack grid before ingest. See [Alternative datasources](#alternative-datasources) for contracts and examples.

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


| Property               | Description                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| **connectorName**      | Connector type (e.g. `"J2_connector"` for Skyspark).                                               |
| **connection**         | Credentials and endpoint for the datasource.                                                       |
| **connection.url**     | Base URL of the datasource (e.g. your Skyspark server).                                            |
| **connection.uname**   | Username (omit if not used).                                                                       |
| **connection.pwd**     | Password (omit if not used).                                                                       |
| **connection.project** | Project or site name in the datasource.                                                            |
| **processorScript**    | IAF script user type and script names used for sync (see below).                                   |
| **orchestratorIds**    | User types and display names for sync, realtime, first sync, scheduled, and fetcher orchestrators. |
| **cmd.query**          | Query sent to the datasource to fetch equipment and points (e.g. Skyspark Axon expression).        |


The **processorScript** object must include:

- `userType` – User type that owns the processor scripts.
- `uploadScriptName` – Script that uploads BMS assets.
- `firstSyncScriptName` – Script for initial sync.
- `scheduledSyncScriptName` – Script for scheduled sync.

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

## Alternative datasources

### Connector

For any datasources on the Haystack server, the standard `J2_connector` will allow you to connect to that datasource. When using a datasource that is not on the Haystack server, you must provide a custom connector. See [Connector documentation](https://twinit.dev/docs/apis/rest/datasourcesvc/system-components/system-connectors/j2-connector/) or [Twinit training academy](https://academy.twinit.io/courses/take/5-twinit-self-led-developer-training-intermediate-v2-0/texts/56676217-what-you-will-learn).

### BMS helper: two eval transformers (standard shapes)

If your datasource is not Skyspark, its API may return connector `**evalData**` in a different shape. **Edit `bmsDatasourceAdapterTemplate.mjs` only** — Project Maker composes it ahead of `bmsHelperTemplate.mjs` into the runtime `iaf_bms_helper` processor script. A copy is also uploaded to the project as `_userType: iaf_bms_datasource_adapter` for reference.

The adapter defines **three** entry points; orchestrators pass **raw** connector `evalData` into the one that matches the flow:


| Entry-point function                       | Standard output shape                                                              | Typical downstream                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `**transformToStandardEvalDataForAlerts`** | `**bms_alert_backfill**` — `{ kind, version, history, explain }` (optional `meta`) | Alert backfill / scheduled alert processing                   |
| `**transformToStandardEvalDataForEquip**`  | `**bms_equipment_points**` — `{ kind, version, equipment[] }` (optional `meta`)    | First sync and scheduled sync **after** expansion (see below) |


**Runtime flow (conceptual):**

1. Connector returns raw `evalData` for the query used on that path.
2. **Alerts:** `transformToStandardEvalDataForAlerts(rawEvalData)` produces `**bms_alert_backfill`**; that object is what alert orchestration consumes.
3. **Equipment / telemetry:** `transformToStandardEvalDataForEquip(rawEvalData)` produces `**bms_equipment_points`**. The first-sync and scheduled-sync orchestrators then call `**expandBmsEquipmentPointsToHaystackGrid(standardEval)**` and pass the **Haystack grid** to `inputSensorData` and `bmsEquipmentSync`. Expansion is ingest wiring; the **standard eval contract** for equip is still `**bms_equipment_points`**, not the grid.

**Customizing for an alternative datasource:** edit **`bmsDatasourceAdapterTemplate.mjs`** (in `setup/template packages/managerSrc/scripts/`) to map your API into the two shapes above. Re-upload the template package to the manager project, then create a new project or update the `iaf_bms_helper` script version manually. You do not need to change `bmsHelperTemplate.mjs`, Project Maker wiring, or orchestrator identifiers for a normal datasource swap.

#### Minimal examples: standard shapes

The following are **trimmed** examples (real projects have longer `history`, `explain`, and `equipment[].points` arrays). They match the structure of fixture-style exports such as `evalData-backfill-friendly.json` and `evalData-equip-points-friendly.json`.

**1. `bms_alert_backfill`**

```json
{
  "kind": "bms_alert_backfill",
  "version": 1,
  "meta": {
    "source": "your-datasource-or-export",
    "historyRowCount": 2,
    "explainRowCount": 1
  },
  "history": [
    {
      "ts": "2026-01-20T00:07:00Z",
      "tz": "Dublin",
      "ruleId": "p:site:r:rule-001",
      "ruleName": "Example rule",
      "targetId": "p:site:r:target-001",
      "targetName": "Example target",
      "duration": { "value": 1, "unit": "h" }
    }
  ],
  "explain": [
    {
      "ruleId": "p:site:r:rule-001",
      "ruleName": "Example rule",
      "targetId": "p:site:r:target-001",
      "targetName": "Example target",
      "date": "2026-02-12",
      "durationHours": 3.48,
      "timezone": "Dublin",
      "periods": "RJDR",
      "help": "Operator text for this alert.",
      "tuning": {},
      "points": [
        { "id": "p:site:r:point-001", "name": "Example zone CO2" }
      ]
    }
  ]
}
```

**2. `bms_equipment_points`**

```json
{
  "kind": "bms_equipment_points",
  "version": 1,
  "meta": {
    "source": "your-datasource-or-export",
    "equipmentRowCount": 1,
    "pointRowCount": 2,
    "evalMeta": { "ver": "3.0" }
  },
  "equipment": [
    {
      "id": { "id": "p:site:r:equip-001", "name": "AHU-01" },
      "disMacro": "$siteRef $navName",
      "navName": "AHU-01",
      "siteRef": { "id": "p:site:r:site-1", "name": "Building A" },
      "spaceRef": { "id": "p:site:r:space-1", "name": "Floor 1" },
      "points": [
        {
          "id": { "id": "p:site:r:point-001", "name": "Discharge Air Temp" },
          "navName": "discharge temp",
          "curVal": { "_kind": "number", "val": 18.5, "unit": "°C" },
          "equipRef": { "id": "p:site:r:equip-001", "name": "AHU-01" }
        },
        {
          "id": { "id": "p:site:r:point-002", "name": "Supply Fan Status" },
          "navName": "fan status",
          "curVal": true,
          "equipRef": { "id": "p:site:r:equip-001", "name": "AHU-01" }
        }
      ]
    }
  ]
}
```

#### After expansion: what `inputSensorData` consumes (equipment path)

Once `**expandBmsEquipmentPointsToHaystackGrid**` has run on `**bms_equipment_points**`, first sync and scheduled sync feed `**inputSensorData**` a **Haystack-style BMS equipment grid**: an object with `rows`; each row is equipment with `id`, optional `siteRef`/`floorRef`, and `points: { _kind: "grid", rows: [...] }`. Each point has `id` (ref), `navName`, and `curVal` (number, boolean, or `{ _kind: "number", val, unit? }`). That grid shape is **not** the standard eval object; it is the ingest representation **after** expansion.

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

#### Fetcher: time-series grid

The **fetcher** (e.g. real-time telemetry fetcher) may receive `**evalData`** that is already a **time-series grid** when the connector returns point history over an interval (e.g. `hisRead`). That path uses `**inputSensorData`** when it detects `cols` and rows with `ts` (historical or current readings by time). This is separate from the `**bms_equipment_points**` → expand → equipment-grid path; if you use both first/scheduled sync and the fetcher against an alternative datasource, your helper logic may need to map or distinguish both **standard equip** / **expanded grid** concerns and **time-series** payloads, depending on how your connector exposes them.

**Time-series grid** — `_kind: "grid"`, `cols` (first column `ts`, then one column per point with `meta.id`, `meta.equipRef`, `meta.navName`, `meta.curVal`), and `rows` with `ts` plus one property per column name (e.g. `v0`, `v1`).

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

---

[In-Depth: Template Data Model](../imp-data-model.md) < Back