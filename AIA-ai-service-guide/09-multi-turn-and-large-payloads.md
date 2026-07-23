# Chapter 09 - Multi-turn and large payloads

*Current behaviour for large source charts in the predictive flow, plus notes for any other large-payload scenario.*

> Note: an earlier version of this chapter described the chunking pattern as removed in MCP Tools v2 and superseded by single-turn `RunForecast`. That was half right. v2 correctly moved the forecast *computation* out of the LLM, but the per-message input cap still applies and large source charts cannot fit through a single message. The chunking layer is back in v2.1 as a thresholded dispatcher: small payloads use single-turn, large payloads use multi-turn delivery followed by a single `RunForecast` tool call.

---

## Contents

- [The problem: per-message word and token limits](#the-problem-per-message-word-and-token-limits)
- [Where chunking fits in the v2 architecture](#where-chunking-fits-in-the-v2-architecture)
- [The `instruction -> data -> "generate now"` pattern](#the-instruction---data---generate-now-pattern)
- [Chunking with `splitIntoChunks` and `buildPredictionPayloadChunks`](#chunking-with-splitintochunks-and-buildpredictionpayloadchunks)
- [Delivery gate: no chart render until every chunk has landed](#delivery-gate-no-chart-render-until-every-chunk-has-landed)
- [When to fall back to single-turn](#when-to-fall-back-to-single-turn)
- [Honest costs of the approach](#honest-costs-of-the-approach)

---

The Predictive flow needs to send the agent the full historical chart it should forecast from. For real-world series — say, 90 days of hourly readings — the JSON payload comfortably exceeds what we can squeeze into a single conversation message. Rather than truncate the input, we split it across turns: turn one carries the instruction, turns two through N carry data chunks, and the final turn says "generate the prediction chart now".

This is a transport workaround, not an architectural choice. It works because the team's session context is preserved across turns. It also adds latency, makes failures harder to recover from, and depends on the agent treating the assembled payload as a single unit before calling RunForecast.

## The problem: per-message word and token limits

A single `_input.message` larger than a few hundred words begins to degrade response quality, and beyond a certain size the conversation fails outright with the AI Service returning *"The prompt should have around 200-words* or less than or equal to 300 tokens. Reduce the No. of words in the prompt."* — *before the agent has a chance to see the message at all*. The exact limit varies by model and load, which is itself part of the problem: you cannot rely on a fixed threshold. The frontend treats the threshold defensively at `SINGLE_TURN_CHAR_LIMIT = 700` characters (instruction + payload JSON combined). This was empirically calibrated against the live AI Service: chunked message bodies of ~720-895 chars consistently pass on the multi-turn path, so a 700-char single-turn message leaves a small safety margin under the proven-good ceiling. The figure was previously set to 1500 chars on guesswork from the v1 notes; that proved too lenient and typical dashboard widgets (14-30 daily points) fell into single-turn and got rejected.

## Where chunking fits in the v2 architecture

v2's signature win is that `RunForecast` is a deterministic JS tool — the LLM no longer authors `_chartData` by hand. That win does not depend on the source chart fitting in one user message. It depends on the agent eventually having access to the parsed `sourceChartData` object so it can pass it as a tool argument.

So chunking and `RunForecast` are complementary:

| Concern | Owner |
|---|---|
| Forecast computation | `RunForecast` (deterministic JS in `07-chartToolsScripts.mjs`) |
| Algorithm selection / explanation | Predictive agent (LLM) |
| Delivering the source chart to the agent | Frontend transport (chunked when large, single-turn when small) |

The agent prompt (`createPredictiveAgent` in `04-setupAITeams.mjs`) is now dual-mode: it accepts single-turn input verbatim *and* the multi-chunk delivery contract. On the trigger turn of a multi-chunk flow it reconstructs the payload, calls `RunForecast` exactly once, and returns the same strict-JSON envelope as the single-turn path.

## The `instruction -> data -> "generate now"` pattern

`sendMultiTurnPrediction` in `widgetChartService.js` issues these turns in sequence:

1. **Turn 1 - instruction.** Carries the prediction instruction (`[Context: Prediction] Forecast the next N days.`) plus an explicit delivery contract: *"The prediction payload JSON will follow in the next N message(s) as fragments. Concatenate every chunk's body verbatim. Do NOT parse individual chunks as JSON. Do NOT call RunForecast yet. Acknowledge each chunk briefly."*
2. **Turns 2 through N+1 - data chunks.** Each tagged `[Data chunk i/N — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]` so the agent recognises the bounds and the contract. Each chunk reuses the same `conversationId`.
3. **Final turn - trigger.** `"All historical data sent. Generate the prediction chart now."` — and *only* on this turn does the agent reconstruct the JSON, call `RunForecast`, and return the strict-JSON envelope.

Only the trigger response is parsed for `_chartData`. The intermediate responses are captured for the conversation log and the `onProgress` callback but never read for chart output, so a chart that escapes the agent's prompt during a chunk-ack turn cannot accidentally overwrite the real prediction.

## Chunking with `splitIntoChunks` and `buildPredictionPayloadChunks`

`splitIntoChunks(text, maxChars = 800)` prefers JSON-safe boundaries — it walks back to the most recent `},` or `],` inside the candidate window, then falls back to a bare `,` and finally to whitespace. Character count, not token count, drives the split: we do not have access to a tokeniser in this surface, so we approximate. 800 chars gives roughly 250-270 tokens, comfortably under a 300-token cap with envelope overhead.

`buildPredictionPayloadChunks(payload)` is the shape used by the dashboard predict flow. It serialises `{ sourceChartData, horizon, scenario }` once, then hands the result to `splitIntoChunks`. The agent receives the wrapped payload across N messages and reconstructs the single object by concatenating chunk bodies verbatim. (The pre-v2 chunker wrapped `{ _chartData: chartData }` because the LLM expected that shape — v2 chunks the new tool-argument-shaped payload instead.)

The chunk envelope is deliberately **Shape B** — the bracketed marker followed by a raw JSON fragment, *no* `json` code fence per chunk. Each fragment on its own is not valid JSON, so wrapping it in a fence would invite the agent to parse-per-chunk and fail.

## Delivery gate: no chart render until every chunk has landed

The dashboard flow makes multi-turn delivery itself the contract, not just an optimisation. `sendMultiTurnPrediction` enforces:

- **Stable-conversation-ID assertion.** Every chunk POST reuses the conversation id returned by turn 1. If any reply comes back with a different `_id`, the helper aborts immediately and surfaces `Chunk i created a new conversation (X) instead of reusing Y; aborting.` This catches a class of backend regressions silently before they corrupt the prediction context.
- **`chunksDelivered === totalChunks` gate.** A counter increments only after each chunk POST succeeds. The "Generate the prediction chart now" trigger fires only if the counter equals `totalChunks`; otherwise the helper returns an error and the dialog renders a clear failure message instead of an empty preview.
- **No `_chartData` in the final reply ⇒ explicit failure.** If the trigger reply does not contain a parseable strict-JSON envelope (after one auto-retry and a chats-walk fallback), the helper returns `Historical data was sent in N chunks but the prediction agent did not return a chart. Please retry.` The dialog surfaces this message and the user can re-run; we deliberately do not auto-retry (a stuck agent will keep giving the same answer; surfacing the failure to the user is faster).

The agent prompt mirrors the contract: `createPredictiveAgent` explicitly tells the model to acknowledge each chunk briefly, never ask the user to re-provide the payload, and wait for the explicit trigger before emitting any prediction output. Acknowledgement turns are allowed to be prose; the trigger turn must be strict JSON.

## When to fall back to single-turn

The dispatcher in `requestPredictionFromWidget` checks whether the combined instruction + serialised payload is under `SINGLE_TURN_CHAR_LIMIT` (700 chars). If so, it sends one message and the agent reconstructs nothing — same code path as `requestChartFromPrompt` for the other chart teams. Otherwise it routes to `sendMultiTurnPrediction`. The dispatcher decision is logged to the browser console as `[widgetChartService] requestPredictionFromWidget dispatch { path: 'single-turn'|'multi-turn', singleTurnMessageLength, projectedChunkCount, ... }` so DevTools shows immediately which branch was taken for any given prediction.

Reasons to keep the fast path:

- Most dashboard predictions are 7-30 daily points and fit easily inside one message.
- Single-turn is N times less latent (one round-trip vs N+2 round-trips for an N-chunk payload).
- Single-turn burns less LLM context — the chunk acks all live in the context window of the trigger turn.

Reasons to leave the threshold low and route more flows through multi-turn:

- The AI Service per-message cap is enforced upstream and is a hard failure (the whole call is rejected before the agent runs).
- A flow that *just* fits today can be tipped over by tighter scenario context, additional commentary blocks, or a more verbose JSON serialisation in future.
- 1500 chars is conservative against a ~300-token cap; the multi-turn path adds latency but never hits the cap.

## Honest costs of the approach

- **Latency.** N turns means N+2 round-trips to the AI Service. A multi-chunk prediction takes noticeably longer than a single-turn chat — the user-perceived wait grows roughly with the number of chunks, and we surface progress in the UI via the `onProgress` callback to keep that visible.
- **Partial failure recovery.** If turn 4 of 6 fails, we have no clean rollback - the conversation has the first three chunks but is now in an inconsistent state. We surface the error and ask the user to retry; a fresh retry creates a new conversation so there is no carry-over to corrupt.
- **Agent compliance.** The agent occasionally tries to respond to a data chunk as if it were the trigger, calling RunForecast or emitting a chart early. The "Generate the prediction chart now" wording is deliberately distinct from the chunk-acknowledgement language to reduce this, and the chats-walk fallback recovers a chart from an earlier turn when the trigger reply is unusable.
- **Context window pressure.** All chunks live in the conversation context for the trigger turn. Large enough payloads will eventually push the context past the model's window even if no individual message does. Per-chunk size (`CHUNK_CHAR_LIMIT = 800`) plus per-chunk envelope (~80 tokens) plus chunk count is roughly the context cost; an extreme payload should be down-sampled at the frontend before being passed to the dispatcher rather than relying on chunking alone.

The chunking pattern stretches what is possible with the current AI Service. It does not change the fundamental fact that the LLM is a transport layer in this flow, not a forecasting engine. See [Chapter 11b](./11b-predictive-case-study.md) for the full discussion of why the forecast itself moved to deterministic JS.

---

## Source files referenced

- [`app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js`](../app/ipaCore/pageComponents/AiaDashboard/widgetChartService.js) - `requestPredictionFromWidget` dispatcher, `sendMultiTurnPrediction`, `splitIntoChunks`, `buildPredictionPayloadChunks`, `fetchLatestChatOutput`, `extractLatestChartDataFromOutput`, `SINGLE_TURN_CHAR_LIMIT`, `CHUNK_CHAR_LIMIT`.
- [`app/ipaCore/pageComponents/AiaDashboard/chartDataValidation.js`](../app/ipaCore/pageComponents/AiaDashboard/chartDataValidation.js) - `normalizeChartData`, `validateChartData`; these remain part of the current frontend safety net.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - `createPredictiveAgent` carries the dual-mode prompt.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/05-testAITeams.mjs) - `testPredictiveAgentSingleTurn` exercises the fast path, `testPredictiveAgentMultiTurn` exercises the chunked path against an oversized synthetic series.

## See also

- [Chapter 11b - Predictive case study](./11b-predictive-case-study.md)
- [Chapter 12 - MCP tool design](./12-mcp-tool-design.md)
- [Chapter 14 - MCP Tools v2 migration reference](./14-v2-migration-reference.md)
