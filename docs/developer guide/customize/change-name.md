[Developer Guide](../README.md) < Back | **Customize**

---

# Change the application title

Edit `settings.appTitle` in each user config that should show a different name.

```json
"settings": {
  "appTitle": "Asset Intelligence App"
}
```

## Where to edit

* **Manager:** [`QuickViewManagerConfig.json`](../../../setup/configs/QuickViewManagerConfig.json)
* **Child project templates:** [`QuickViewAdminConfigTemplate.json`](../../../setup/configs/QuickViewAdminConfigTemplate.json), [`QuickViewViewerConfigTemplate.json`](../../../setup/configs/QuickViewViewerConfigTemplate.json)
* **Browser tab:** [`app/public/index.html`](../../../app/public/index.html) `<title>` (optional alignment with `appTitle`)

Keep `setup/configs` and `setup/template packages/managerSrc/configs` in sync before rebuilding your template zip.

---

[Developer Guide](../README.md) < Back
