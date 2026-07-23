[Developer Guide](../README.md) < Back | **Customize**

---

# Change theme colors

Edit `settings.styles` in the same user configs as branding (manager, admin template, viewer template). CSS custom properties control header, nav, accent, FancyTree levels, and (in admin) element table tokens.

Example keys (see live JSON for full list):

```json
"styles": {
  "--app-accent-color": "#C71784",
  "--head-bkg-color": "white",
  "--head-appname-color": "black",
  "--nav-bkg-color": "#1D1D1D",
  "--fancytree-one-color": "#C71784"
}
```

[`QuickViewAdminConfigTemplate.json`](../../../setup/configs/QuickViewAdminConfigTemplate.json) in this repo already includes extended table variables (`--element-table-*`).

For a longer reference list, open Quick Model View **customize/change-theme.md**.

---

[Developer Guide](../README.md) < Back
