[In-depth: Template data model](./imp-data-model.md) < Back | **Return to** > [Developer Guide](../README.md)

---

# In-depth: Template permissions

Permissions are **additive** across user groups: a user receives the union of all groups they belong to.

The **manager** project typically grants administrators **full access** via `permissions.accessAll` on the manager group (see [`QuickViewManagerConfig` userGroups](../../../setup/template%20packages/managerSrc/manifest.json) in the manifest).

## Child projects (typical QMV pattern)

Child projects created by Project Maker usually define **Admin** vs **Viewer** style access. A common pattern (match your actual Twinit permission profiles to this table):

| Service area | Admin | Viewer |
|--------------|-------|--------|
| **Passport / workspaces** | ALL / broad | READ-only where needed |
| **File Service** | Upload, delete, read | Read (and download) |
| **Datasources** | Model import orchestrator (run/configure) | Mapbox token orchestrator READ/RUN only, no import |
| **Item Service — user configs** | ALL | READ |
| **Item Service — scripts** | ALL | NONE |
| **Item Service — model collections** (`bim_model_version`, `rvt_*`, `data_cache`, geom views/resources) | ALL | READ on model data |
| **Item Service — other NamedUserCollections** | ALL | Often NONE except where you explicitly grant read |

## BMS / telemetry collections

Grant **Admin** full access to **`bms_*`** collections and telemetry readings if admins should run seeds, sync, or debug queries. Grant **Viewer** **READ** (and optionally narrow to specific collections) if read-only operators should see sensor data in the UI or AI tools.

Exact permission JSON should be validated in the Twinit console for your environment.

For more tables and examples, see **Quick Model View — In-Depth: Template Permissions** (`imp-perms.md` in that repository).

---

[In-depth: Template data model](./imp-data-model.md) < Back | **Return to** > [Developer Guide](../README.md)
