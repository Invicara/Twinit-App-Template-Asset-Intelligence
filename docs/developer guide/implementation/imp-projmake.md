[In-depth: Web client](./imp-webclient.md) < Back | **Next** > [In-depth: Child projects](./imp-qmvprojects.md)

---

# In-depth: Project Maker

The **Project Maker** creates and updates **child** Twinit projects from the **manager** project.

* UI: [`projectMakerView.jsx`](../../../app/ipaCore/pageComponents/projectMaker/projectMakerView.jsx) and subfolders `ProjectList/`, `ProjectCreate/`.
* Server logic: [`Project Maker.mjs`](../../../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs) (keep in sync with [`setup/scripts/Project Maker.mjs`](../../../setup/scripts/Project%20Maker.mjs) when editing).

It reads version constants, calls ipa-core script APIs, and copies template scripts/configs into new projects. **Telemetry** provider settings for the manager live at the top of `Project Maker.mjs`—see [Telemetry data and sources](../telemetry-data-and-sources.md).

For narrative and screenshots of the Project Maker UX, use the Quick Model View guide **In-Depth: Quick Model View Manager** (`imp-projmake.md` in that repo).

---

[In-depth: Web client](./imp-webclient.md) < Back | **Next** > [In-depth: Child projects](./imp-qmvprojects.md)
