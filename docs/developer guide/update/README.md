[Developer Guide](../README.md) < Back | **Update guide**

---

# Updating an existing deployment

This template follows **semantic versioning** (`major.minor.patch`). Plan upgrades the same way as Quick Model View: jump at most **one minor** at a time unless your release notes say otherwise (e.g. go `2.0.x → 2.1.x` before `2.2.x`).

## Typical update sequence

1. **Twinit extension** — Upgrade to the version your team requires before redeploying scripts (older extensions may not deploy script versions correctly).
2. **Manager project** — Redeploy an updated **template package zip** built from [`setup/template packages/managerSrc`](../../../setup/template%20packages/managerSrc), or manually align scripts/configs with the new `manifest.json`.
3. **`CURRENT_MAKER_VERSION`** — In [`Project Maker.mjs`](../../../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs), bump the maker version constant (and align `Template Version` in [`manifest.json`](../../../setup/template%20packages/managerSrc/manifest.json)) when you ship template changes so Project Maker can offer **updates** to existing child projects.
4. **Child projects** — Use **Project Maker → Update** (or your scripted flow) so each child receives new scripts, orchestrators, and config templates.
5. **Web client** — Merge repo changes, run **`npm install`**, adjust `package.json` / overrides if the release notes require it, rebuild and redeploy **`build/`**.
6. **Post-deploy scripts** — Re-run **seed**, **schema**, or **AI setup** scripts only when the release notes tell you to (idempotent designs help).

## Version sources of truth

| Location | Field |
|----------|--------|
| [`manifest.json`](../../../setup/template%20packages/managerSrc/manifest.json) | `Template Version` |
| [`package.json`](../../../package.json) | `version` (web client) |
| `Project Maker.mjs` | `CURRENT_MAKER_VERSION` |

For a **screenshot-heavy** walkthrough of a specific QMV upgrade (example: 2.0 → 2.1), open the **Quick Model View** repository’s `docs/developer guide/update/README.md` in parallel—the mechanics are the same; only manifest contents and extra scripts differ in Asset Intelligence.

---

[Developer Guide](../README.md) < Back
