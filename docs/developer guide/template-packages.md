[Developer Guide](./README.md) < Back | **Template packages**

---

# Template packages and deploying a default project

## Deploying this template from the repository

This application is distributed as a **Twinit Template Package**: a zip archive whose layout and `manifest.json` Twinit understands. In this repo, the **package source** (the folder you zip) lives under:

**[`setup/template packages/managerSrc`](../../setup/template%20packages/managerSrc)**

That folder contains `manifest.json`, `configs/`, `scripts/`, and any other materials referenced by the manifest. To produce a deployable package:

1. Select **everything inside** `managerSrc` (so `manifest.json` ends up at the **root** of the zip, not nested inside an extra folder unless you intend that structure).
2. Create a **zip** file from those contents.
3. In the **Twinit extension**, create a **new application project** (or open the target project).
4. **Right-click** the project → **Deploy Template to Project**.
5. Choose the zip you created (or a release zip your team provides).

Deployment runs the manifest-driven steps and applies the default scripts, user configs, user groups, and associations defined in the package. After deployment, continue the [numbered deploy guide](./README.md#new-deployments) (web client, testing, hosting) and run seed or AI scripts as needed.

If your team also ships a ready-made `.zip` under `setup` or in releases, use that file the same way; the authoritative **editable source** for this template is still `managerSrc`.

---

## What a template package is

A **Template Package** bundles material used to recreate **scripts**, **user configurations**, **Object Model API (OMAPI) configs**, **user groups**, **permissions-related setup**, **orchestrators**, **named user collections**, **file uploads**, **item imports**, and more. Deploying it brings the target project toward the state described by the package.

The format is intentionally **simple and extensible**: a zip file with a prescribed top-level layout so Twinit’s deployment can find and apply each part reliably.

### Top-level layout

| Path (in zip) | Role |
|---------------|------|
| `manifest.json` | **Required.** Describes what to deploy and how it maps to files in the package. |
| `configs/` | Optional. User config **definitions** in the manifest; each maps to a `.json` file whose basename matches the config `_name`. |
| `omapiConfig/` | Optional. OMAPI config JSON files; names align with manifest entries. |
| `scripts/` | Optional. Script **definitions** in the manifest; each maps to an `.mjs` file whose basename matches the script `_name`. |
| `README.md` | Optional. Consumer-facing notes (markdown or other format). |
| `fileUploads/` | Optional. Files (and subfolders) to create in the **File Service**; may be tied to manifest `files` entries. |
| `itemsToCreate/` | Optional. Flat folder of JSON files for **Item Service** item creation per manifest `itemsToCreate`. |
| `custom/` | Optional. **Custom** files and init/setup scripts (see [Extending the package](#extending-the-package-custom-folder-init-and-setup-scripts)). |

Unknown manifest fields **must not** appear: fields outside the supported specification can cause deployment to **fail**.

Official detail: [Twinit documentation — Template packages](https://twinit.dev) (Template Package Manifest and related topics).

---

## `manifest.json` essentials

### Required

- **`Template Name`** — Non-empty string; the template application name.
- **`Template Version`** — Non-empty string; should follow [Semantic Versioning](https://semver.org/).

### Optional sections (supported manifest areas)

| Manifest key | Purpose |
|--------------|---------|
| `configs` | User configurations (`configs` folder, `.json` per `_name`). |
| `omapiConfig` | Object Model API configuration (one logical API config per project; see below). |
| `scripts` | Twinit scripts (`scripts` folder, `.mjs` per `_name`). |
| `userGroups` | Groups to create; may include `permissions` on each definition. |
| `userGroupToUserConfig` | Links `{ "group": "...", "config": "..." }`; both must exist. |
| `orchestrators` | Datasource orchestrator definitions (`_params.tasks`, scripts referenced by `userType` / `_scriptName`). |
| `namedUserCollections` | Collection shells; optional `ifExists`: `default`, `recreate`, or `version`. |
| `files` | File Service uploads; files live under `fileUploads/`; `_name`, `_path`, optional `_tags`. |
| `itemsToCreate` | Item Service imports from `itemsToCreate/`; per file optional `ifExists`: omit / `add` / other. |
| `initializeScript` | Path inside package to an `.mjs` that exports `init` (runs **first**). |
| `setupScript` | Path inside package to an `.mjs` that exports `setup` (runs **last**). |

### Deployment order

Twinit applies manifest-driven work in this order so dependencies exist before later steps (for example, user groups before group–config associations):

1. **Initialize script** (`initializeScript`)
2. **Scripts**
3. **User configs**
4. **API (OMAPI) configs**
5. **User groups**
6. **User group → user config** associations
7. **Orchestrators**
8. **Named user collections**
9. **Item import** (`itemsToCreate`)
10. **File upload with tags** (`files` / `fileUploads`)
11. **Setup script** (`setupScript`)

---

## Optional features (summary)

### File uploads (`files` + `fileUploads/`)

- Manifest lists files with `_name`, `_path` (folder path within File Service), and optional `_tags`.
- Physical files go under **`fileUploads/`**; folder structure is preserved.
- Matching uses `_name` and `_path`; unmatched files can still be uploaded without tags.
- Existing folders are skipped; existing files get a **new version**.

### Item import (`itemsToCreate` + `itemsToCreate/`)

- JSON files in a **flat** `itemsToCreate/` folder; manifest references `collectionName` and `file` names.
- **`ifExists` on an item file**: omit → items not created if policy applies; **`add`** → create even when collection has items; other values (e.g. `default`) → do not create.

### Named user collections (`namedUserCollections`)

- Each entry is a valid **NamedUserCollection** definition.
- **`ifExists`**: `default` (skip if same name exists), **`recreate`** (delete same-named collection and items, then create), **`version`** (new empty version; old items stay on previous version).

### OMAPI config (`omapiConfig` + `omapiConfig/`)

- Manifest array is limited to **one** deployed API config per project/workspace.
- Entry includes `_name`, `_shortName`, `_description`; `_userType` becomes `api-config` when deployed.
- JSON file in `omapiConfig/` must match the config **`_name`**. Endpoints reference scripts by `_userType` and `_scriptName` — deploy **scripts first**.
- Optional **`doNotDeploy`: true** — update/version in Twinit but do not auto-publish to the Object Model API service.
- If a config exists, deployment typically creates a **new version**.

### Orchestrators (`orchestrators`)

- Definitions include `_name`, `_description`, `_userType`, `_schemaversion`, `_params.tasks` (sequence, script targets, etc.).
- **`ifExists`**: `default` (skip if same name) or **`recreate`** (delete then create).
- Tasks reference scripts that must already exist in the project.

### Scripts (`scripts` + `scripts/`)

- Manifest entries: `_name`, `_shortName`, `_description`, `_userType`.
- File: **`scripts/<_name>.mjs`** (name must match).
- New script is created; existing same-named script gets a **new version**.

### User configs (`configs` + `configs/`)

- Manifest entries: `_name`, `_shortName`, `_description`, `_userType`.
- File: **`configs/<_name>.json`** with the full user config JSON (`handlers`, `homepage`, `groupedPages`, `settings`, etc.).
- Same versioning behavior as scripts when the config already exists.

### User groups (`userGroups`)

- `_name`, `_shortName`, `_description`; optional **`permissions`** (e.g. `{ "accessAll": true }` or granular `namedUserItems` actions).
- Manifest does not yet cover every permissions scenario; use a **custom setup script** for complex cases.
- If a group **already exists**, it is **skipped**.

### Group ↔ config (`userGroupToUserConfig`)

- `{ "group": "<User Group _name>", "config": "<User Config _name>" }`.
- Both must exist; missing either skips the link. Existing association is skipped.

---

## Versioned scripts, user configs, and API configs

Instead of a single `Sample Script.mjs`, use a **folder** named like the script file:

`scripts/Sample Script.mjs/version_1.mjs`, `version_2.mjs`, …

Naming must follow **`version_<number>.<ext>`**. Deployment maps them to sequential versions in Twinit (see Twinit docs for edge cases when numbers are non-contiguous or start high).

---

## Extending the package: `custom/` folder, init and setup scripts

Put **non-standard** assets under **`custom/`** so they do not collide with future top-level manifest features (for example avoid a root-level `collections/` unless Twinit later defines it).

### `initializeScript` and `setupScript`

In `manifest.json`:

```json
{
  "Template Name": "...",
  "Template Version": "1.0.0",
  "initializeScript": "custom/initScript.mjs",
  "setupScript": "custom/setupMyTemplate.mjs"
}
```

- **`init`** — exported async function from the init file; runs **before** all other manifest steps.
- **`setup`** — exported async function from the setup file; runs **after** all other manifest steps.

Both receive **`(input, libraries, ctx, callback)`**:

| Parameter | Use |
|-----------|-----|
| `input` | `manifest`, `packageData` (JSZip API for zip contents), `project` (target project). |
| `libraries` | Twinit SDK (e.g. `PlatformApi`, `IafScriptEngine`, `IafItemSvc`, …). |
| `ctx` | Current user context for SDK calls. |
| `callback` | Optional log lines for deployment output; guard with `if (callback)` before calling. |

Example uses: read `custom/collections.json` via `packageData.file('custom/collections.json').async('string')`, parse JSON, call `IafItemSvc.createNamedUserItems`, assign `project._namespaces`, set permissions, or run migrations.

---

## This template’s `manifest.json`

The Asset Intelligence / manager template manifest in the repo is:

**[`setup/template packages/managerSrc/manifest.json`](../../setup/template%20packages/managerSrc/manifest.json)**

It currently registers manager and project **user configs**, **scripts** (including **Project Maker**, import helper, mapbox, BMS equipment template), **user groups**, and **group–config** associations. Edit that manifest and the matching files under `configs/` and `scripts/`, then **re-zip** `managerSrc` contents to produce an updated package.

For behaviour after deploy (telemetry, seeds, AI), see [Telemetry data and sources](./telemetry-data-and-sources.md) and [AI Agents and Teams](./ai-agents-and-teams.md).

---

[Developer Guide](./README.md) < Back | **Template packages**
