# Developer Guide: Asset Intelligence Twinit Application Template

The Developer Guide explains how this template is put together and how to deploy, update, and customize it. The **pipeline matches Quick Model View**: a **manager** project, **template package** deploy, **Project Maker**, **child projects**, **model import**, **simple viewer**, and optional **Mapbox**—with **Asset Intelligence** additions (BMS/telemetry, seeds, AI-assisted dashboard, Twinit AI chat).

> **Required**: Valid Twinit access, ability to run this React ipa-core web client locally or host its static build, and completion of [Twinit Academy](https://academy.twinit.io/) Self-Led Developer training (React UI and platform). Steps assume you use the Twinit VS Code extension and understand workspaces, projects, scripts, and user configs.

## Understanding how the template works

Read the [general introduction](./implementation/general-intro.md) before your first deploy.

## New deployments

Follow these steps in order (parallel to Quick Model View’s deploy guide):

1. [Gather information and check Twinit access](./deploy/d1-gather.md)
2. Deploy the application template to Twinit  
   * [Use a template package (recommended)](./deploy/d2b-deploy-pkg-twinit.md)  
   * [Manual deploy (alternate)](./deploy/d2a-deploy-man-twinit.md)
3. [Build and run the web client](./deploy/d3-webclient.md) (details: [Web client and configuration](./web-client-and-configuration.md))
4. [Test the template](./deploy/d4-test.md)
5. [Deploy the web client for users](./deploy/d5-deploy-to-cloud.md)

## Updating an existing deployment

See the [update guide](./update/README.md) for versioning, redeploying the manager package, Project Maker updates to child projects, and web client bumps.

## In-depth implementation

* [In-depth: Template web client](./implementation/imp-webclient.md)
* [In-depth: Project Maker](./implementation/imp-projmake.md)
* [In-depth: Child projects](./implementation/imp-qmvprojects.md)
* [In-depth: Template data model](./implementation/imp-data-model.md) (CAD/model/File/Mapbox detail via Quick Model View docs; BMS/telemetry here)
* [In-depth: Template permissions](./implementation/imp-perms.md)

## Template package and platform configuration

* [Template packages](./template-packages.md) — Zip layout, `manifest.json`, init/setup scripts.
* [Telemetry data and sources](./telemetry-data-and-sources.md)
* [Telemetry Setup (datasource configuration)](./implementation/data/telemetry-setup.md)
* [AI Agents and Teams](./ai-agents-and-teams.md)

## Customizing the web client

* [Change the logo](./customize/change-logo.md)
* [Change the application title](./customize/change-name.md)
* [Change theme colors](./customize/change-theme.md)
* [Customize invitation emails](./customize/customize-email.md)

## Finding support

[digitaltwin-factory community](https://community.digitaltwin-factory.com/) · [Twinit Academy cohorts](https://community.digitaltwin-factory.com/cohorts-npcs64ni) · [Knowledgebase](https://community.digitaltwin-factory.com/knowledgebase-5wzpkylt) · [Ask the Community](https://community.digitaltwin-factory.com/ask-the-community)

---
[Home](../../README.md) · [General introduction](./implementation/general-intro.md) · [Deploy step 1](./deploy/d1-gather.md) · [Web client](./web-client-and-configuration.md)
