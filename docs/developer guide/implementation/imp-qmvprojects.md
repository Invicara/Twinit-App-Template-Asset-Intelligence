[In-depth: Project Maker](./imp-projmake.md) < Back | **Next** > [In-depth: Template data model](./imp-data-model.md)

---

# In-depth: Child projects (Quick Model View–style)

Child projects are what users work in after Project Maker creates them. They receive:

* **Admin** and **Viewer** user groups (or equivalents) and user configs from the templates in the manager package.
* **Import orchestrator** wired to [`importHelperTemplate.mjs`](../../../setup/scripts/importHelperTemplate.mjs) for BIMPK / SGPK import (same pattern as QMV).
* **Mapbox token orchestrator** when you enable the Mapbox workflow (`mapboxTemplate.mjs` + encrypted collection)—same as QMV.
* **Simple viewer** and related **ModelContext** logic under `simpleViewer/` (same code lineage as QMV).

**Asset Intelligence** additions (seeds, BMS collections, AI) are applied by running the extra scripts in Twinit after the child project exists; they are not always part of the Project Maker “create” log unless you extended it.

For step-by-step **import and viewer** testing, follow Quick Model View **In-Depth: Quick Model View Projects** (`imp-qmvprojects.md`) and **deploy d4-test.md** screenshots.

---

[In-depth: Project Maker](./imp-projmake.md) < Back | **Next** > [In-depth: Template data model](./imp-data-model.md)
