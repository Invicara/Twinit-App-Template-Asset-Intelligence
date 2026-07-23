# Chapter 13 - Testing and iteration

*Smoke testing chat teams, validating strict chart outputs, testing MCP tools directly, and iterating safely.*

---

## Contents

- [The `testAITeams.mjs` harness](#the-testaiteamsmjs-harness)
- [Required v2 tests](#required-v2-tests)
- [What each test proves](#what-each-test-proves)
- [Iteration loop](#iteration-loop)
- [Watching for regressions](#watching-for-regressions)

---

The AI Service does not ship a full evaluation harness, so this template keeps a small project-local one in [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs). It is not a replacement for automated evals, but it is enough to prove that teams exist, tools are callable, and hidden dashboard agents return the output shape the frontend expects.

## The `testAITeams.mjs` harness

The older smoke tests still follow a simple pattern:

1. Look up a team by `_name`.
2. Call `IafAISvc.createConversation`.
3. Return the raw response for inspection.

MCP Tools v2 adds two more test styles:

- **Strict-JSON agent tests** parse the hidden agent output with `JSON.parse(output.trim())` and assert `_chartData` plus `explanation`.
- **Tool-level tests** call methods in `07-chartToolsScripts.mjs` directly, with no LLM involved.

That split matters. If a tool-level test fails, fix code. If the tool passes but an agent test fails, fix the agent prompt, tool schema, or tool assignment.

## Required v2 tests

Run these after uploading `07-chartToolsScripts.mjs` and running `setupAll`:

| Test | Purpose |
|------|---------|
| `testSeedDataInvariants` | Seed-only integrity check: physical bounds per measurement type, EM-MAIN-01 >= EM-NW-01 + EM-SW-01 every day, last-7-days freshness, no future-dated rows surface through the read window |
| `testBuildChartSpecValidation` | Validates the deterministic chart constructor and rejection cases |
| `testRunForecastBranches` | Exercises linear, Holt smoothing, and Holt-Winters forecast branches |
| `testChartTelemetryAgentStrictJson` | Verifies Telemetry dashboard agent strict JSON and aligned line data |
| `testChartGeneralAgentStrictJson` | Verifies General dashboard agent strict JSON and bar data |
| `testChartSkySparkAgentStrictJson` | Verifies SkySpark dashboard agent strict JSON and line data |
| `testPredictiveAgentSingleTurn` | Verifies single-turn prediction strict JSON with four aligned datasets |

Run `testSeedDataInvariants` first (it's the fastest and catches any regression in the deterministic generator before the heavier agent tests run). Then run the other six three consecutive times against a dev workspace before merging chart-agent changes.

## What each test proves

Tool-level tests prove deterministic functions behave independently of the LLM:

- `BuildChartSpec` accepts a valid chart.
- It rejects mismatched lengths, non-numeric values, unknown chart types, and empty labels.
- `RunForecast` returns prediction charts with ordered confidence bounds.

Agent-level tests prove the LLM wiring:

- The correct hidden team exists.
- The agent calls the right tool path often enough to return a chart.
- The reply is strict JSON, not markdown.
- Labels and datasets are aligned.

They do not prove every real-world prompt will succeed. They prove the main path is alive.

## Iteration loop

For v2 chart work:

1. Edit `07-chartToolsScripts.mjs` for deterministic logic, or `04-setupAITeams.mjs` for agent/tool wiring.
2. Upload `07-chartToolsScripts.mjs` again if script methods changed.
3. Run `04-setupAITeams.mjs > setupAll`.
4. Run tool-level tests first.
5. Run strict-JSON agent tests second.
6. Create dashboard widgets manually for representative chart types.

Project Maker sync remains a separate follow-up. Do not assume newly-created factory projects include v2 until that sync is done.

## Watching for regressions

Three signals are especially useful:

- Conversation `_chats` show which prompts went in and which final replies came out. If strict JSON fails, inspect the latest assistant turn's `_llmResponse` for a malformed envelope or a missing `_chartData` block.
- The frontend warning `strict-JSON parse failed; fell back to legacy fenced-JSON extractor` means a hidden dashboard agent regressed to the old contract.
- Each saved widget now carries a `runTrace` field that captures the transport path, payload size, validation outcome, total time, MCP tools called (`runTrace.toolsCalled`), and — for predictions — the forecast algorithm and fit quality echoed by `_runMeta`. Reading `runTrace` from the dashboard's **View History → Show execution details** panel is faster than walking conversation `_chats` for triage; the panel surfaces the same signals as a labelled bullet list.

If `runTrace.toolsCalled` consistently lacks the tool the agent should have invoked (e.g. a chart widget that came back without `BuildChartSpec` in the chain), the agent prompt or tool wiring needs attention. If `runTrace.toolMeta.algorithm` is missing on prediction widgets after a `setupAll` re-run, the predictive agent prompt likely regressed on the `_runMeta` echo instruction.

A useful one-line smoke test extension for `testPredictiveAgentSingleTurn` in `05-testAITeams.mjs`:

```js
// After parsing the strict-JSON reply:
if (!parsed._runMeta || typeof parsed._runMeta.algorithm !== 'string') {
  return { ok: false, error: '_runMeta.algorithm missing from predictive agent reply' }
}
if (!Array.isArray(parsed._toolsCalled) || !parsed._toolsCalled.includes('RunForecast')) {
  return { ok: false, error: '_toolsCalled missing or does not include RunForecast' }
}
```

A matching assertion can be added to `testChartTelemetryAgentStrictJson`, `testChartGeneralAgentStrictJson`, and `testChartSkySparkAgentStrictJson` so a future agent-prompt regression that drops the `_toolsCalled` echo gets caught before it ships.

Keep adding tests as new chart tools or chart types are introduced. A good test should identify whether failure belongs to tool code, agent routing, frontend parsing, or the agent's echo of trace fields.

---

## Source files referenced

- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs) - v2 test harness.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - setup, MCP registration, and agent prompts.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/07-chartToolsScripts.mjs) - deterministic tool methods under test.

## See also

- [Chapter 08 - Structured outputs and charts](./08-structured-outputs-charts.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
