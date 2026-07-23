[Developer Guide](./README.md) < Back | **Web client and configuration**

---

# Web client and configuration

This guide follows the same intent as the **Build and Run the Web Client** step in the Quick Model View template developer guide (`deploy/d3-webclient.md` in that repository): get the React **ipa-core** app running, point it at the correct Twinit **application** and **API environment**, and know which files to change for navigation, branding, and feature wiring.

> **Required**: Complete the Self-Led Developer courses on [Twinit Academy](https://academy.twinit.io/) (React UI and Twinit platform topics) before relying on this template in production. The steps below assume familiarity with npm, webpack, user configs, and the Twinit VS Code extension.

## What this web client is

The UI is a **Twinit ipa-core** application: [`app/client/index.jsx`](../../app/client/index.jsx) mounts `IpaMainLayout` from `@invicara/ipa-core` with local [`ipaConfig`](../../app/ipaCore/ipaConfig.js). **Page components** live under [`app/ipaCore/pageComponents/`](../../app/ipaCore/pageComponents/), **shared components** under [`app/ipaCore/components/`](../../app/ipaCore/components/). The **AI chat** bubble is mounted beside the main layout in `index.jsx` ([`AIAssistantChat`](../../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx)).

Runtime **API endpoints** and **application id** are supplied from [`app/public/config.js`](../../app/public/config.js), which is loaded **before** the bundle via [`app/public/index.html`](../../app/public/index.html). That makes `endPointConfig` available globally for `IafSession.setConfig` in `onConfigLoad`.

---

## Install and run locally

1. Install **Node** (Node **18** is the version commonly used with this stack; other versions may work but are not guaranteed).
2. From the repository root, run **`npm install`**.

If `@dtplatform` or `@invicara` packages fail to authenticate, configure **`.npmrc`** and environment variables per [twinit.dev — npm install](https://twinit.dev/docs/apis/javascript/npm-install) and the [digitaltwin-factory knowledge base](https://community.digitaltwin-factory.com/knowledgebase-5wzpkylt/post/authentication-errors-installing-twinit-npm-libraries-ySEzOpPtA3uKVfw).

3. Update configuration (next section).
4. Run **`npm run watch`** (or **`npm start`**) to start the webpack dev server. The default port is **8083** (see `package.json` scripts). Set **`baseRoot`** in `config.js` to match how you open the app (for example `http://localhost:8083`).

Production build: **`npm run build`**.

### Windows and `npm start`

The `start` script in `package.json` sets `NODE_OPTIONS` using Unix-style shell syntax. On **Windows CMD**, if `npm start` fails, use **`npm run watch`** instead, or set `NODE_OPTIONS=--max-old-space-size=2048` in your environment and run webpack per your shell’s rules.

---

## Point the client at your Twinit project

Keep **`applicationId`** and **service origins** aligned with the Twinit **environment** where you deployed the template (sandbox vs production, region, etc.).

| File | What to set |
|------|-------------|
| [`app/ipaCore/ipaConfig.js`](../../app/ipaCore/ipaConfig.js) | `applicationId` — must match your Twinit **application** id. `configUserType` — must match how the app resolves user config (here `quick-view` for the manager flow; child projects often use configs with `quick-temp` per your manifest). `appName` — internal label; can match your product name. |
| [`app/public/config.js`](../../app/public/config.js) | Same `applicationId`. Set `itemServiceOrigin`, `passportServiceOrigin`, `fileServiceOrigin`, `datasourceServiceOrigin`, `graphicsServiceOrigin` to your platform API base URL(s). Set **`aisvcServiceOrigin`** if you use the **AI Service** (chat, teams). Set `baseRoot` to the URL users use to open the web client. |

All `*ServiceOrigin` values should refer to the **same Twinit stack** you used when deploying scripts and configs from the [template package](./template-packages.md).

---

## User configs: navigation, homepage, and chrome

Twinit **user configs** (JSON) define which **handlers** (pages) exist, the **homepage**, **sidebar groups**, and **settings** (title, header/sidebar components, theme variables).

Authoritative copies for packaging are under:

- [`setup/template packages/managerSrc/configs/`](../../setup/template%20packages/managerSrc/configs/)

Keep [**`setup/configs/`**](../../setup/configs/) in sync when you edit locally so scripts and docs stay consistent.

| Config file | Typical use |
|-------------|-------------|
| [`QuickViewManagerConfig.json`](../../setup/configs/QuickViewManagerConfig.json) | **Manager** project: Project Maker, user administration. |
| [`QuickViewAdminConfigTemplate.json`](../../setup/configs/QuickViewAdminConfigTemplate.json) | **Admin** template for child projects: in this repo defaults to **AI Assisted Dashboard** as homepage plus **User Group** admin. |
| [`QuickViewViewerConfigTemplate.json`](../../setup/configs/QuickViewViewerConfigTemplate.json) | **Viewer** template: **Simple viewer** only. |

To customize:

- **`handlers`** — Add or remove pages; `pageComponent` is a path under `app/ipaCore/pageComponents/` (for example `AiaDashboard/AiaDashboardView`, `simpleViewer/SimpleViewerView`). Match `path` and `handler` keys to ipa-core routing expectations.
- **`homepage.handler`** — Which handler opens after login.
- **`groupedPages`** — Sidebar structure and order (`position`, `pages`).
- **`settings.appTitle`** — Visible application title.
- **`settings.headerComponent` / `sidebarComponent`** — Override header or sidebar (paths under `ipaCore`).
- **`settings.styles`** — CSS custom properties consumed by the shell and viewer (accent, nav, header, element table, etc.).

After editing, redeploy the **user config** to Twinit (new template zip or manual update) so the cloud project picks up changes.

**Optional pages in the codebase** (not wired in the default admin JSON above) include components such as **model import** and **seed data viewer** under `pageComponents/` — you can add new `handlers` entries if you want those routes in your fork.

---

## Branding and static assets

| Area | Location |
|------|----------|
| Browser tab title | [`app/public/index.html`](../../app/public/index.html) (`<title>`). |
| Favicon | `app/public/logo_32px.png` (referenced from `index.html`). |
| Header logo / name | [`app/ipaCore/components/HeaderBar/`](../../app/ipaCore/components/HeaderBar/) (for example [`Logo.jsx`](../../app/ipaCore/components/HeaderBar/Logo.jsx)) and `settings.appTitle` / `appImage` in user config. |
| Global SCSS | [`app/client/styles/app.scss`](../../app/client/styles/app.scss) |

---

## Feature areas developers often extend

| Topic | Where to work | Notes |
|-------|----------------|-------|
| **AI assistant** | [`setup/AI-Chat-Scripts/`](../../setup/AI-Chat-Scripts/), [`AIAssistantChat`](../../app/ipaCore/components/AIAssistantChat/) | See [AI Agents and Teams](./ai-agents-and-teams.md). |
| **Telemetry / BMS** | Project Maker, `bmsHelperTemplate.mjs`, seeds | See [Telemetry data and sources](./telemetry-data-and-sources.md). |
| **Dashboard widgets** | [`AiaDashboard/`](../../app/ipaCore/pageComponents/AiaDashboard/) (`dashboardService.js`, `widgetService.jsx`, `AiaDashboardView.jsx`) | Widget definitions and layout; adjust for your KPIs and collections. |
| **Mapbox / GIS in viewer** | [`mapboxTemplate.mjs`](../../setup/scripts/mapboxTemplate.mjs), viewer config, secrets in Item Service | Same pattern as Quick Model View: token script + orchestrator + encrypted collection; see that template’s developer guide (`implementation/data/mapbox-secrets.md`) if you enable maps. |
| **Model import** | [`importHelperTemplate.mjs`](../../setup/scripts/importHelperTemplate.mjs), orchestrator in your manifest / Project Maker | BIMPK import pipeline; orchestrator must reference the correct `_userType` / `_scriptName`. |
| **User invitations** | [`setup/_email templates/`](../../setup/_email%20templates/) | HTML bodies for invite and reminder emails; align with your branding and support links. |
| **npm / Twinit library versions** | [`package.json`](../../package.json) `dependencies`, `overrides` | `overrides` pins nested `@dtplatform/*` versions used by ipa-core; bump carefully and test viewer + script engine together. |

---

## Template package and deploy flow (reminder)

Changes to **scripts** and **user configs** that should apply to **new** projects belong in the [template package](./template-packages.md) (`managerSrc`), then redeploy via **Deploy Template to Project**. One-off changes can be applied directly in Twinit for an existing project.

---

## Related documentation

* [Template packages](./template-packages.md) — Zip layout, `manifest.json`, deployment order.
* [Telemetry data and sources](./telemetry-data-and-sources.md) — Seeded vs live telemetry.
* [Telemetry Setup (datasource configuration)](./implementation/data/telemetry-setup.md) — External BMS / Skyspark-style wiring.
* [AI Agents and Teams](./ai-agents-and-teams.md) — Agents, teams, `setupAITeams.mjs`.

---

[Developer Guide](./README.md) < Back | **Web client and configuration**
