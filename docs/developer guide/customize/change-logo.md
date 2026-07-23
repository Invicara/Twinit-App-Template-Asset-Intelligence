[Developer Guide](../README.md) < Back | **Customize**

---

# Change the logo in the web client

Set `settings.appImage` in the relevant **user config** JSON (manager, admin template, viewer template, or an existing project config).

## Use an image URL

```json
"appImage": {
   "url": "https://example.com/your-logo.png"
}
```

## Where to edit in this repository

| Target UI | Edit (source copies) |
|-----------|----------------------|
| **Manager** (Project Maker shell) | [`QuickViewManagerConfig.json`](../../../setup/configs/QuickViewManagerConfig.json) and mirror under [`managerSrc/configs`](../../../setup/template%20packages/managerSrc/configs) |
| **New child projects** | [`QuickViewAdminConfigTemplate.json`](../../../setup/configs/QuickViewAdminConfigTemplate.json), [`QuickViewViewerConfigTemplate.json`](../../../setup/configs/QuickViewViewerConfigTemplate.json) + `managerSrc/configs` |
| **Logo component** | [`Logo.jsx`](../../../app/ipaCore/components/HeaderBar/Logo.jsx) if you need layout changes beyond `appImage` |

Redeploy the template package or update live configs in Twinit after editing.

More examples: Quick Model View **customize/change-logo.md** (includes screenshots).

---

[Developer Guide](../README.md) < Back
