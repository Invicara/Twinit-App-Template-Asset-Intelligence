[In-depth: Child projects](./imp-qmvprojects.md) < Back | **Next** > [In-depth: Template permissions](./imp-perms.md)

---

# In-depth: Template data model

This template manages the **same core model data** as Quick Model View, plus **asset / BMS** collections used by the dashboard and AI.

## CAD model data (QMV-equivalent)

Imported BIM models produce **NamedUserCollections** and related items (elements, properties, geometry views, caches, composite model version). Queries and viewer behavior are described in depth in the **Quick Model View** documentation:

* **Imported model data** — `implementation/data/imported-model.md` in the QMV repo.
* **Model files in File Service** — `implementation/data/model-files.md` in the QMV repo.
* **Mapbox secrets and token orchestration** — `implementation/data/mapbox-secrets.md` in the QMV repo.

The code paths in **this** repo (`importHelperTemplate.mjs`, `SimpleViewerView.jsx`, `ModelContext`, `mapboxUtils.js`) follow the same architecture.

## Asset Intelligence / BMS data

Demo and live telemetry use **NamedUserCollections** and a **NamedTelemetryCollection** (`bms_*` user types). See:

* [Telemetry data and sources](../telemetry-data-and-sources.md)
* [Telemetry Setup (datasource configuration)](./data/telemetry-setup.md)

## AI knowledge and conversations

Knowledge bases and chat history live in Twinit **AI** and **File** services; see [AI Agents and Teams](../ai-agents-and-teams.md).

---

[In-depth: Child projects](./imp-qmvprojects.md) < Back | **Next** > [In-depth: Template permissions](./imp-perms.md)
