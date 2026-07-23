# Asset Intelligence (Twinit App Template)

Twinit application template based on the **Quick Model View** pipeline (manager project, Project Maker, child projects, model import, 2D/3D viewer, optional Mapbox), extended with **asset/BMS telemetry**, **demo seed data**, **Twinit AI** agents and chat, and an **AI-assisted dashboard**.

> **Note**: You need a Twinit account, npm, and familiarity with ipa-core React clients. Complete the Self-Led Developer courses on [Twinit Academy](https://academy.twinit.io/) (including React UI) before deploying.

## Capabilities

* **Manager + child projects** — Same Project Maker flow as Quick Model View; create and update child projects from the manager.
* **Model viewing** — Simple viewer, import helper, and Mapbox-related components (enable via user config handlers when needed).
* **Asset Intelligence** — BMS-style collections, seeded or live telemetry, dashboard widgets, floating AI assistant.
* **Template package** — Deploy from `setup/template packages/managerSrc` (zip with `manifest.json` at root).

## Application experience

The web client extends Quick Model View with **alerts**, an **AI-assisted dashboard** (including **predictive** chart widgets), **knowledge-graph** context for alerts, and **ticketing**. Figures below are PNGs in [`docs/img`](./docs/img), in the same spirit as the Quick Model View template README (short blurbs paired with screenshots).

| | |
| --- | --- |
| **AI Assisted Dashboard** — Arrange widgets on a responsive grid; drag-resize; layout is saved per project. Each widget can show AI-generated charts from telemetry or equipment collections. | ![AI Assisted Dashboard — widget grid](./docs/img/widget.png) |
| ![Add widget from AI dialog](./docs/img/addWidget.png) | **New widget from AI** — Describe the insight you want, map data sources, then save to the board. Use the widget menu to **refresh** and re-run the chart pipeline. |
| **Chart example (donut)** — Same widget stack supports multiple Nivo chart types driven by AI output. | ![Donut chart widget](./docs/img/addWidgetDonutChart.png) |
| ![Live / telemetry data viewer](./docs/img/liveDataViewer.png) | **Live data** — Inspect readings and equipment context that feed dashboard widgets and alerts. |
| **Predictive widgets** — For eligible historical series, add a prediction widget: choose a horizon, link a **source** chart, and compare **projected vs actual** series (`predict2.png`, `predict3.png` in `docs/img` show further forecast views). | ![Predictive chart](./docs/img/predict1.png) |
| ![Predictive comparison](./docs/img/predict3.png) | **Forecast on the board** — Predictive replies add new series so operators can see forward-looking outcomes next to historical data. |
| **Alerts — Overview** — Pick a rolling window (e.g. last 7 days), see today’s snapshot, duration and unified bar charts for ops review before **All Alerts**. | ![Alerts overview](./docs/img/alertsOverview1.png) |
| ![All Alerts list](./docs/img/alerts1.png) | **Alerts — All Alerts** — Full list with severity and acknowledgment; open **detail**, **knowledge graph**, or **create ticket** where your role allows. Header notifications can surface “today” items when enabled. |
| **Knowledge graph** — Equipment, rules, sensors, and linked alerts in an interactive graph for “what caused this?” and “what else is affected?”. | ![Knowledge graph overview](./docs/img/knowledgeGraph1.png) |
| ![Knowledge graph detail](./docs/img/knowledgeGraph2.png) | **Graph navigation** — Pan, zoom, and follow breadcrumbs (site / location / alert) depending on configuration. |
| **Tickets — overview** — Sortable work queue across alerts. | ![Tickets overview](./docs/img/ticketsOverview1.png) |
| ![All tickets](./docs/img/tickets1.png) | **Tickets — list** — Track items linked to alerts; use **shareable URLs** (for example `?editTicket=…`) to open the editor from a link. |
| **Create ticket** — Modal from alert context; fields carry alert and asset references where implemented. | ![Create ticket modal](./docs/img/ticketModal.png) |

**Floating AI assistant** — Separate from dashboard widgets: chat anchored to the app for ad-hoc questions (Twinit AI); your administrator configures teams and scripts.

## Documentation

* **[Developer Guide](./docs/developer%20guide/README.md)** — Deploy steps (gather → template zip → web client → test → host), update guide, in-depth topics (web client, Project Maker, child projects, data model, permissions), telemetry, AI, template package spec, customization (logo, title, theme, email).
* **[Release notes](./docs/release-notes.md)** — Version log for this fork (populate per release).

For **generic** Quick Model View workflows (model upload, viewer, invites), use the **Quick Model View** template checkout and read its root `README.md` (and packaged user guide, if present) for QMV-specific behavior.

## Getting started

1. Open the [Developer Guide](./docs/developer%20guide/README.md) and start with the [general introduction](./docs/developer%20guide/implementation/general-intro.md).
2. Follow the numbered **New deployments** steps (template package → configure `ipaConfig.js` / `config.js` → `npm install` → `npm run watch`).
3. Run seed / AI / telemetry scripts in Twinit as described in the developer guide when you need demo data or AI teams.

## Screenshots

UI figures for Asset Intelligence live in **[`docs/img`](./docs/img)** and are embedded above under **Application experience**. Add or replace PNGs there when the skin changes.
