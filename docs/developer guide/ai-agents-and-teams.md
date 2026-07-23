[Telemetry data and sources](./telemetry-data-and-sources.md) < Previous | **AI Agents and Teams**

---

# AI Agents and Teams

This page describes how **Twinit AI Service** concepts map to the **Twinit App Template — Asset Intelligence** codebase: where agents and teams are created, how they behave, and how you can add or modify them.

## Twinit AI building blocks (short overview)

| Concept | Role |
| -------- | ---- |
| **Agent** | An AI-powered step with a role (`_background`), a model (`_config`), optional **tools** (`_tools`), optional **knowledge bases** (`_knowledgebases`), and a stable id (`_userType`). Agents call the LLM and may invoke tools to read platform data or run queries. |
| **Tool** | A capability the platform exposes to an agent (for example resolving collections, running Item Service queries, or code assistance). You attach tools by name in the agent’s `_tools` array. Twinit provides **system tools**; you can also use **custom tools** where supported. |
| **Knowledge base** | Vectorised content (from an uploaded file) used for retrieval-augmented generation (RAG). Referenced by `_userType` on the knowledge base and listed on the agent under `_knowledgebases`. |
| **Team** | A **workflow** over one or more agents. Agents run in the order defined by `_flow`, passing context through the chain. The web client talks to a **team** via `IafAISvc.createConversation` using the team’s `_id`. |

Agents are either **system** (provided by Twinit) or **custom** (you define them in your project). This template registers **custom** agents through the Platform API from a setup script.

For deeper platform theory (models, keys, schema and query tools, and so on), use your Twinit AI coursework and [twinit.dev](https://twinit.dev) as the source of truth.

## Where this template defines AI resources

All creation logic for this application’s AI resources lives in:

**[`setup/AI-Chat-Scripts/setupAITeams.mjs`](../../setup/AI-Chat-Scripts/setupAITeams.mjs)**

That script uses `IafAISvc` (and related APIs) from `@dtplatform/platform-api` via the Twinit script runtime. It is the right place to **add new agent factories**, **change prompts and tools**, **wire knowledge bases**, and **define teams and flows**.

Related files:

| File | Purpose |
| ---- | ------- |
| [`setup/AI-Chat-Scripts/testAITeams.mjs`](../../setup/AI-Chat-Scripts/testAITeams.mjs) | Smoke-test helpers that send sample prompts to each team (run from the Twinit IDE after setup). |
| [`app/ipaCore/components/AIAssistantChat/useAIService.js`](../../app/ipaCore/components/AIAssistantChat/useAIService.js) | Web client: loads teams with `IafAISvc.getTeams`, sends messages with `IafAISvc.createConversation` and `_teamId`. |
| [`app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx`](../../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx) | Chat UI; **suggested prompts** are keyed off team **name** substrings (`telemetry`, `general`). |

## Prerequisites before running `setupAITeams`

The header comment in `setupAITeams.mjs` lists the prerequisites:

1. **OpenAI API key** uploaded for the project (Twinit AI uses the provider you configure on the agent, typically OpenAI with `gpt-4o` in this template).
2. **Seed and schema scripts** already run (`seedBMSData`, `seedGeneralData`, `seedSchemas`, and so on—so Item Service data and schema definitions exist for the query tools).

Optional: `checkApiKey` in the same module can help confirm secrets are visible to the runtime.

## What the template creates out of the box

`setupAll` orchestrates:

1. **Telemetry knowledge base** — `createTelemetryKnowledgeBase` finds an uploaded file `telemetry-reference-guide.md` in the File Service, then calls `IafAISvc.createKnowledgeBases` with a `_userType` that includes the namespace prefix (knowledge base `_userType` values must be unique across the application).
2. **Three agents** — created with `IafAISvc.createAgents`:
   - **Telemetry Assistant** (`telemetry_assistant_agent`) — BMS / telemetry focus; includes the KB when creation succeeds.
   - **General Assistant** (`general_assistant_agent`) — assets, maintenance, and general Item Service queries.
   - **Raw Data Assistant** (`raw_data_assistant_agent`) — verbose, property-complete listings.
3. **Three teams** — each created with `IafAISvc.createTeam`, currently **single-agent** flows: `__start__` → agent → `__end__`.

Default **tools** on the three assistants are the same set of **system** data-access tools:

- `GetSchemaDefinitionsTool`
- `GetNamedUserItemsTool`
- `GetRelatedItemsTool`
- `GraphQueryTool`

Together, these match the “platform API + graph query” style described in Twinit AI training: schema awareness, resolving named collections, and querying related items or graphs.

## How agents are structured in code

Each agent is a plain object pushed into an array passed to `IafAISvc.createAgents`. The template sets fields such as:

| Field | Typical use in this template |
| ----- | ---------------------------- |
| `_name` | Display-oriented name. |
| `_background` | Long system-style instructions (role, data model hints, response and chart rules). |
| `_userType` | Stable key used in teams and when referring to the agent elsewhere; must stay consistent with `_flow`. |
| `_type` | `"user_agent"` for these custom agents. |
| `_namespaces` | From script `ctx._namespaces` (project scope). |
| `_config` | `_model` / `_provider` (for example `gpt-4o` and `openai`). |
| `_tools` | Array of system tool names. |
| `_knowledgebases` | Optional: array of knowledge base `_userType` strings (Telemetry agent only, when KB creation succeeds). |

Course examples sometimes add `_agentClass` (for example `CodeAssistAgent`) when using specialised tool stacks. This template relies on the default behaviour for `user_agent` plus the **query** tool set above. If you introduce tools such as `CodeAssistTool`, follow Twinit’s documentation for the matching `_agentClass` and configuration.

## How teams are structured in code

A team object is passed to `IafAISvc.createTeam`. Important fields:

| Field | Purpose |
| ----- | ------- |
| `_name` / `_description` | Shown in UIs and in `getTeams` results. |
| `_agents` | References agents by `{ _userType: '...' }`. |
| `_flow` | Directed edges: `__start__` → first agent(s) → … → `__end__`. |
| `_namespaces` | Same project namespaces as the agents. |

Multi-agent teams are supported by the platform: add more entries to `_agents` and extend `_flow` so each step receives the prior step’s output. This template keeps one agent per team for simplicity.

## Operating and testing

- Run **`setupAll`** (or individual `create*` functions) from the Twinit IDE against your project to register resources.
- Use **`getTeams` / `getAgents`** in `setupAITeams.mjs` to inspect what exists.
- Use **[`testAITeams.mjs`](../../setup/AI-Chat-Scripts/testAITeams.mjs)** to send canned prompts to each team.
- The web client does **not** hard-code team IDs: it calls `getTeams` and lets the user pick a team. After you add teams, refresh the client so new teams appear.

## Updating an existing agent

1. Edit the agent’s `_background`, `_tools`, or `_knowledgebases` in [`setupAITeams.mjs`](../../setup/AI-Chat-Scripts/setupAITeams.mjs).
2. Remove the old agent (or use a cleanup helper). The template includes `deleteAllAgentsAndTeams` for development resets—**destructive**; do not run in production without understanding impact.
3. Re-run the appropriate `create*` function or `setupAll`.

If you only change instructions but keep the same `_userType`, confirm whether your process **updates** or **recreates** agents in your Twinit environment; prefer the pattern your team uses for idempotent deployments.

## Example: adding a different kind of agent (Code Assist style)

Twinit AI courses often demonstrate a **Code Assist** agent that uses **`CodeAssistTool`** and an agent class such as **`CodeAssistAgent`**. To add a similar **second workflow** alongside the existing three:

1. **Add a new function** next to `createGeneralAgent` in [`setupAITeams.mjs`](../../setup/AI-Chat-Scripts/setupAITeams.mjs), for example `createCodeAssistAgent`, building an `agents` array with:
   - `_userType`: a new unique value (for example `code_assist_agent`).
   - `_config`: same provider/model pattern as the other agents unless you need a different model.
   - `_tools`: include `'CodeAssistTool'` (and any others required by the platform for that class).
   - `_agentClass`: set according to Twinit docs for Code Assist (course examples use `CodeAssistAgent`).
   - `_background`: instructions for code snippets, Twinit JS APIs, and safety constraints.

2. **Add a team** function, for example `createCodeAssistTeam`, with `_agents: [{ _userType: 'code_assist_agent' }]` and a `_flow` from `__start__` to that `_userType` to `__end__`.

3. **Call both** from `setupAll` (or from a separate one-off script) so the agent and team are registered in order: **agent first, then team**.

4. **UI (optional)**:[`AIAssistantChat.jsx`](../../app/ipaCore/components/AIAssistantChat/AIAssistantChat.jsx) suggests prompts by team name (`telemetry`, `general`). If you want tailored starters for Code Assist, extend `getPromptsForTeam` and `SUGGESTED_PROMPTS` (for example match `code` or `assist` in the team name).

Exact names for `_agentClass` and optional fields can change by platform version—verify against current Twinit AI documentation.

## Knowledge bases and the Telemetry agent

`createTelemetryKnowledgeBase` demonstrates the usual pattern:

1. Locate a file in the File Service (`telemetry-reference-guide.md`).
2. Resolve its file version IDs.
3. Call `createKnowledgeBases` with a unique `_userType` (here, namespace-prefixed).
4. Pass that `_userType` into `createTelemetryAgent` so `_knowledgebases` includes it.

If the file is missing, the telemetry agent is still created; the knowledge base step records a skip or error in the `setupAll` result.

---

[Developer Guide](./README.md) · [Telemetry data and sources](./telemetry-data-and-sources.md) < Previous | **AI Agents and Teams**
