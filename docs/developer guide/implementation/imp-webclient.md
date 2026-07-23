[Developer Guide](../README.md) < Back | **Next** > [In-depth: Project Maker](./imp-projmake.md)

---

# In-depth: Template web client

The web client is an **ipa-core** React application. It extends ipa-core with template-specific **pageComponents** and a custom **header** (and optional **sidebar**).

User configs must use the correct **`_userType`** values expected by ipa-core for your flow (`quick-view` for the manager config, `quick-temp` for templates—see [`manifest.json`](../../../setup/template%20packages/managerSrc/manifest.json)).

## Custom header and sidebar

Configured via `settings.headerComponent` / `settings.sidebarComponent` in user config JSON, pointing at:

* [`app/ipaCore/components/HeaderBar/HeaderBar.jsx`](../../../app/ipaCore/components/HeaderBar/HeaderBar.jsx)
* [`app/ipaCore/components/SidebarNav/SidebarNav.jsx`](../../../app/ipaCore/components/SidebarNav/SidebarNav.jsx) (when enabled in config)

## Page components shipped in this repo

| Area | Path under `app/ipaCore/pageComponents/` |
|------|------------------------------------------|
| **Project Maker** | `projectMaker/projectMakerView.jsx` |
| **Model import** | `modelImport/SimpleModelImportView.jsx` |
| **Simple viewer** | `simpleViewer/SimpleViewerView.jsx` |
| **Mapbox settings** | `mapboxSettings/MapboxSettingsView.jsx` |
| **AI-assisted dashboard** | `AiaDashboard/AiaDashboardView.jsx` |
| **Seed data viewer** | `seedDataViewer/SeedDataViewer.jsx` |
| **Alerts (stubs)** | `alertsSection/` |

> The **default** [`QuickViewAdminConfigTemplate.json`](../../../setup/configs/QuickViewAdminConfigTemplate.json) in this fork wires **AI Dashboard** and **User Groups** only. Add **handlers** for model import, viewer, Mapbox, or seed viewer if you want those routes in the admin shell—the components are already present.

## Standard ipa-core pages

* **User groups** — `users/UserGroupView` (see [Twinit docs — UserGroup handler](https://twinit.dev/docs/uiframework/userconfigs/pagehandlers/usergroup)).

## Global AI chat

[`app/client/index.jsx`](../../../app/client/index.jsx) mounts [`AIAssistantChat`](../../../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx) beside `IpaMainLayout`.

## Further reading

* [Web client and configuration](../web-client-and-configuration.md)
* [In-depth: child projects](./imp-qmvprojects.md) (model import + viewer behavior)
* Quick Model View **imp-webclient.md** for additional narrative and antd usage notes.

---

[Developer Guide](../README.md) < Back | **Next** > [In-depth: Project Maker](./imp-projmake.md)
