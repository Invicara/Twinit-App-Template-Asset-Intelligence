[Build and run the web client](./d3-webclient.md) < Back | **Next** > [Deploy the web client for users](./d5-deploy-to-cloud.md)

---

# Deploy step 4: Test the template

## Manager flow

1. Run the web client locally and sign in.
2. Load the **manager** project.
3. Open **Project Maker** and **create a test child project**; wait until creation completes and the project appears in the list.
4. Switch to the **child** project and verify:
   * **Admin** user: dashboard (default in this repo), user groups, and any extra handlers you added (model import, viewer, etc.).
   * **Viewer** user: **Simple viewer** if you use the stock viewer template.

## Asset Intelligence–specific checks

In a child project (or your primary dev project), run Twinit scripts as appropriate:

* **Seeds / demo data:** `seedBMSData`, `seedGeneralData`, `seedSchemas` (under `setup/AI-Chat-Scripts/`) if you use the packaged demo datasets.
* **AI:** `setupAITeams.setupAll` and optional `testAITeams` helpers (see [AI Agents and Teams](../ai-agents-and-teams.md)).
* **Telemetry:** after configuring Project Maker datasource settings, run telemetry setup / sync per [Telemetry data and sources](../telemetry-data-and-sources.md).

## Model import and Mapbox (same as QMV)

If your **user config** includes handlers for **model import** and **Mapbox**, test upload/import and GIS the same way you would with Quick Model View. Deep dives:

* **Quick Model View** repo: `docs/developer guide/deploy/d4-test.md` (screenshots and BIM workflow).
* **Imported model / files / Mapbox secrets:** see [In-depth: template data model](../implementation/imp-data-model.md).

---

[Build and run the web client](./d3-webclient.md) < Back | **Next** > [Deploy the web client for users](./d5-deploy-to-cloud.md)
