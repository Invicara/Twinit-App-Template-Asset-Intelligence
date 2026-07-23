[Developer Guide](../README.md) < Back | **Next** > [Gather info and check access](../deploy/d1-gather.md)

---

# General introduction: Asset Intelligence template

## Purpose

This repository is an **Asset Intelligence** variant built on the **Quick Model View (QMV) Twinit application template** pipeline. It reuses the same core ideas:

* A **manager** Twinit project holds the **template package** materials (scripts, user configs, Project Maker logic).
* The **Project Maker** creates **child projects** with Admin and Viewer groups, model import orchestration, viewer, and (when configured) Mapbox.
* On top of that, this template adds **BMS/telemetry** tooling, **seed data** scripts, **Twinit AI** agents/teams, and an **AI-assisted dashboard** as the default admin experience.

So: **yes** — you get the **same class of setup and pipeline** as QMV (template zip → deploy → manager → new projects → model/GIS stack), **plus** the Asset Intelligence features documented under [Telemetry](../telemetry-data-and-sources.md) and [AI Agents and Teams](../ai-agents-and-teams.md).

## Manager vs child projects

| Project type | Role |
|--------------|------|
| **Manager** (e.g. “QMV Manager”) | Hosts **Project Maker**, manager user config, and templates used when creating child projects. You deploy the [template package](../template-packages.md) here first. |
| **Child project** | Created from Project Maker; receives Admin/Viewer configs, import orchestrator, viewer, and your chosen template version. This is where end users work with models, assets, and (after setup) telemetry and AI. |

## What is unique in this fork

* Default **admin** user config emphasizes **AI Assisted Dashboard** and user administration; you can add handlers for model import, Mapbox settings, seed data viewer, etc. (components exist under `app/ipaCore/pageComponents/`).
* **Scripts** in the package include **BMS / equipment** processing (`bmsEquipmentTemplate.mjs`, `bmsHelperTemplate.mjs`) and **AI** setup under `setup/AI-Chat-Scripts/`.
* **Floating AI chat** is mounted from [`app/client/index.jsx`](../../../app/client/index.jsx).

## Before you deploy

Read [Template packages](../template-packages.md) and complete Twinit Academy coursework for React UI and platform basics. Then follow the [numbered deploy steps](../README.md#new-deployments).

---

[Developer Guide](../README.md) < Back | **Next** > [Gather info and check access](../deploy/d1-gather.md)
