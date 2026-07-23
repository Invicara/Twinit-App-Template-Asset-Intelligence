# AIA AI Service Guide

*A field guide to building deep AI features on Twinit AI Service, drawn from the patterns and trade-offs we landed on in this template.*

This guide is grounded in the experience of building two specific surfaces for the Asset Intelligence template against the current version of Twinit AI Service:

- **AI Dashboard** (`[../app/ipaCore/pageComponents/AiaDashboard/](../app/ipaCore/pageComponents/AiaDashboard/)`) — chart widgets generated and refreshed by AI agents, including the predictive forecasting flow.
- **AI Assistant Chat** (`[../app/ipaCore/components/AIAssistantChat/](../app/ipaCore/components/AIAssistantChat/)`) — a floating chat surface backed by team-based conversations against multiple agents.

Everything in the chapters that follow is what we learned wiring those two against the AI Service as it stands today. Patterns we describe may need revisiting as the Service evolves.

---

## Contents

- [Who this guide is for](#who-this-guide-is-for)
- [Scope](#scope)
- [Quick scan path](#quick-scan-path)
- [Chapters](#chapters)
- [Source-of-truth disclaimer](#source-of-truth-disclaimer)

---

## Who this guide is for

This guide is for developers who already have a working understanding of the Twinit platform and want to use the AI Service to build something more substantial than a single-team chatbot. It is written first for internal Invicara teams continuing work on this template, and second for external developers picking the template up cold.

It is not a tutorial. If you are starting from zero with the AI Service, work through the courses on [Twinit Academy](https://academy.twinit.io/) first and use the API reference at [twinit.dev](https://twinit.dev) as you go. This guide assumes you can read those, and adds a layer on top: *what we built with them*, *which patterns held up under pressure*, and *where we hit walls and worked around them*.

## Scope

In scope:

- Patterns for designing agents, teams, prompts, schemas, and knowledge bases for non-trivial use cases.
- The frontend wiring that makes those agents usable in a chat surface and an AI-assisted dashboard.
- Limitations of the current AI Service surface and the workarounds we adopted.

Out of scope:

- Replacing the official Twinit AI Service documentation. This guide assumes you have it open in another tab when you need it.
- Tutorial content for first-time Twinit developers. Start with [Twinit Academy](https://academy.twinit.io/) for that.
- Anything specific to non-AI parts of this template (manager / child projects, model viewer, template packages, and so on). Those are covered in the existing [Developer Guide](../docs/developer%20guide/README.md).

## Quick scan path

If you only have time for four chapters, read them in this order:

1. [Chapter 01 - Mental model](./01-mental-model.md) - the primitives, team layout, and MCP tool layer.
2. [Chapter 03 - Agent prompt pattern](./03-agent-prompt-pattern.md) - chat prompts vs strict tool-first chart prompts.
3. [Chapter 12 - MCP tool design](./12-mcp-tool-design.md) - the six deterministic chart tools and how to add another one.
4. [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md) - what changed, why, and how to verify it.

That sequence will give you the shape of the guide in about 20 minutes.

## Chapters


| #   | Chapter                                                                | One-line summary                                                                                 |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 01  | [Mental model](./01-mental-model.md)                                   | The AI Service primitives, eight-team layout, and custom MCP tool layer.                         |
| 02  | [Project bootstrap](./02-project-bootstrap.md)                         | From an empty Twinit project to a working AI chat and dashboard, in dependency order.            |
| 03  | [Agent prompt pattern](./03-agent-prompt-pattern.md)                   | Chat prompts vs strict tool-first dashboard chart prompts.                                       |
| 04  | [Tools and schemas](./04-tools-and-schemas.md)                         | System query tools, custom MCP chart tools, and why schemas are non-optional.                    |
| 05  | [Knowledge bases](./05-knowledge-bases.md)                             | Optional KB example: when to use one, the workflow we used, and why missing files are non-fatal. |
| 08  | [Structured outputs and charts](./08-structured-outputs-charts.md)     | The `_chartData` JSON contract and the parsing pipeline.                                         |
| 09  | [Multi-turn and large payloads](./09-multi-turn-and-large-payloads.md) | Historical chunking pattern, now legacy for prediction after MCP Tools v2.                       |
| 11b | [Predictive case study](./11b-predictive-case-study.md)                | Single-turn `RunForecast` prediction architecture.                                               |
| 12  | [MCP tool design](./12-mcp-tool-design.md)                             | The six custom chart tools, schemas, script wiring, the per-project `AIA_CHART_MCP_AUTH` Passport secret (required at create in the UI; Application-namespace API key scope; the two runtime failure modes), and extension checklist. |
| 13  | [Testing and iteration](./13-testing-and-iteration.md)                 | Smoke tests, strict-JSON tests, MCP tool tests, and iteration loops.                             |
| 14  | [MCP Tools v2 migration reference](./14-v2-migration-reference.md)     | File-by-file old-vs-new reference with rationale and verification.                               |


## Source-of-truth disclaimer

For the AI Service itself — its REST and JavaScript APIs, supported models and providers, system tools, schema language — the source of truth is always the Twinit platform documentation at [twinit.dev](https://twinit.dev) and the courses on [Twinit Academy](https://academy.twinit.io/). Anything in this guide that contradicts those should be treated as a bug in this guide.

What this guide adds is a record of choices: which API options we picked, which patterns we adopted, which limitations we worked around, and what we would do differently. Those are observations from one team's deep use of the Service, not platform-level rules.

---

## See also

- [Chapter 01 - Mental model](./01-mental-model.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
- Existing [Developer Guide](../docs/developer%20guide/README.md) for non-AI parts of this template

