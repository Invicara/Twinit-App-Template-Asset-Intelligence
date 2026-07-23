# Chapter 05 - Knowledge bases

*An optional knowledge-base example, with the workflow we used and the fail-soft choice that keeps the system running without it.*

---

## Contents

- [Why this chapter is optional](#why-this-chapter-is-optional)
- [When a KB beats inline prompt context](#when-a-kb-beats-inline-prompt-context)
- [Workflow: file upload then KB creation](#workflow-file-upload-then-kb-creation)
- [Why `_userType` must be namespace-prefixed](#why-_usertype-must-be-namespace-prefixed)
- [Equipping an agent with a KB](#equipping-an-agent-with-a-kb)
- [Fail-soft pattern in `setupAll`](#fail-soft-pattern-in-setupall)

---

A knowledge base in the AI Service is a vectorised file made discoverable to one or more agents through `_knowledgebases`. We use exactly one in this template — the Telemetry Reference Guide — and only the Telemetry agent gets to see it.

This chapter exists as an example of how to wire one up. It is not required for the rest of the template to work. All eight teams function with no knowledge base attached; the Telemetry agent simply has no reference material to lean on for interpreting readings. Treat the whole chapter as "here is one way to do it" rather than "here is what you must do".

## Why this chapter is optional

The KB pattern is worth knowing because it is the only way to give an agent durable context that is too large for the `_background` field. But it is not load-bearing here. If the file isn't uploaded or the KB creation fails, the Telemetry agent is still created with an empty `_knowledgebases` array and the chat keeps working — see [Fail-soft pattern in `setupAll`](#fail-soft-pattern-in-setupall) below.

## When a KB beats inline prompt context

KB beats inline context when the reference material is large (more than a few hundred lines), authoritative (industry standards, internal SOPs), or expected to be reused across many prompts. Inline context wins when the material is short, prompt-specific, or changes per request.

The Telemetry Reference Guide is the canonical example: ASHRAE thresholds, comfort ranges, and cross-sensor analysis patterns that the agent applies to *interpret* readings rather than to *retrieve* them.

## Workflow: file upload then KB creation

The steps from `_createTelemetryKnowledgeBase` in [`../setup/scripts/Project Maker.mjs`](../setup/scripts/Project%20Maker.mjs) (or the equivalent `createTelemetryKnowledgeBase` in [`../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs)):

1. Upload the file to the project's File Service via the Twinit IDE (or `IafFileSvc.addFileResumable` programmatically).
2. Look up the file by name with `IafFileSvc.getFiles({ _name: kbFileName })`.
3. Read its versions with `IafFileSvc.getFileVersions(uploadedFile._id)` and pick the one to vectorise.
4. Call `IafAISvc.createKnowledgeBases` with `{ _name, _fileId, _fileVersionId, _userType, _namespaces }`.

## Why `_userType` must be namespace-prefixed

KB `_userType` values must be unique across the entire application, not just within a namespace. Without prefixing, two projects deploying the same template would collide. Our KB uses `${ctx._namespaces[0]}_telemetry_reference_guide` to guarantee uniqueness while still being discoverable by convention.

## Equipping an agent with a KB

The agent definition includes `_knowledgebases: [kbUserType]`. The Telemetry agent in `04-setupAITeams.mjs` does this conditionally — if the KB creation succeeded, `kbUserType` is passed in; if not, an empty array is passed. The agent itself is created either way.

## Fail-soft pattern in both flows

Both the automated and manual paths implement the same fail-soft pattern. The KB file name is held in the `_AIA_KB_FILE_NAME` module constant (currently `'telemetry-reference-guide.md'`); the helper looks the file up by `_name`, and if it is not in the project's File Service the function returns `{ kbUserType: null, status: 'skipped (file not uploaded)' }` and logs a callback message rather than throwing.

- In the automated path, `_runAiaSetup` calls `_createTelemetryKnowledgeBase` before `_setupAiTeams`. When the KB is skipped, `_setupAiTeams` receives `kbUserType: null` and creates the Telemetry agent with an empty `_knowledgebases` array.
- In the manual path, `setupAll` wraps `createTelemetryKnowledgeBase` in a try/catch and records `kbStatus` as `'created'`, `'skipped'`, or a specific error message. Same outcome: agents still get created.

A missing or unreadable file does not block agent creation — the chat still works, the agent just answers without the reference guide. The status is returned (and logged via the progress callback) so the operator can see what was skipped.

---

## Source files referenced

- [`setup/scripts/Project Maker.mjs`](../setup/scripts/Project%20Maker.mjs) (and the mirror [`setup/template packages/managerSrc/scripts/Project Maker.mjs`](../setup/template%20packages/managerSrc/scripts/Project%20Maker.mjs)) - **production source** for newly-created projects: the `_AIA_KB_FILE_NAME` constant and the `_createTelemetryKnowledgeBase` helper.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs) - standalone equivalents (`createTelemetryKnowledgeBase` and `setupAll`) for manual re-runs.
- [`setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md`](../setup/scripts/AIA-AI-and-Seed-Data-Scripts/telemetry-reference-guide.md) - the file we vectorise. Upload to the project's File Service to enable the KB; both flows skip gracefully when it is absent.
- Twinit Knowledge Base API documentation at [twinit.dev](https://twinit.dev)

## See also

- [Chapter 02 - Project bootstrap](./02-project-bootstrap.md)
- [Chapter 04 - Tools and schemas](./04-tools-and-schemas.md)
