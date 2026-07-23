[Gather information](./d1-gather.md) < Back | **Next** > [Build and run the web client](./d3-webclient.md)

---

# Deploy step 2 (alternate): Manual deploy to Twinit

If you cannot use **Deploy Template to Project**, you can recreate the package contents manually:

1. Create a manager project in Twinit.
2. Upload each **script** listed in [`manifest.json`](../../../setup/template%20packages/managerSrc/manifest.json) from [`setup/template packages/managerSrc/scripts`](../../../setup/template%20packages/managerSrc/scripts), matching `_name` and `_userType` (see also [`setup/scriptInfo.json`](../../../setup/scriptInfo.json) for the same script list).
3. Upload each **user config** JSON from [`configs`](../../../setup/template%20packages/managerSrc/configs) per manifest `configs`.
4. Create **user groups** and **userGroupToUserConfig** associations as in the manifest.
5. Create **orchestrators** and any **OMAPI** configs if your manifest includes them.

This is the same conceptual process as the Quick Model View **manual** deploy guide; follow that template’s screenshots if you need step-by-step IDE clicks. Prefer the [template package zip](./d2b-deploy-pkg-twinit.md) to avoid skew between manifest and project.

---

[Gather information](./d1-gather.md) < Back | **Next** > [Build and run the web client](./d3-webclient.md)
