import { IafAISvc, IafProj, IafSession } from '@dtplatform/platform-api'
import { validateChartData, getChartNumericPointCount, normalizeChartData } from './chartDataValidation'

// TEMPLATE NOTE: These team names must match exactly the _name values
// created by 04-setupAITeams.mjs. The frontend uses these to route
// widget prompts to the correct specialized chart agent.
export const CHART_TEAM_TELEMETRY = 'Chart Widget Team (Telemetry)'
export const CHART_TEAM_GENERAL = 'Chart Widget Team (General)'
export const CHART_TEAM_SKYSPARK = 'Chart Widget Team (SkySpark)'
export const CHART_TEAM_PREDICTIVE = 'Chart Widget Team (Predictive)'
const CHART_TEAM_DEFAULT = CHART_TEAM_GENERAL

const TELEMETRY_TEAM_ALIASES = [CHART_TEAM_TELEMETRY, 'Chart Widget Team (Telemetry)']
const GENERAL_TEAM_ALIASES = [CHART_TEAM_GENERAL, 'Chart Widget Team (General)', 'Chart Widget Team']
const SKYSPARK_TEAM_ALIASES = [CHART_TEAM_SKYSPARK, 'Chart Widget Team (SkySpark)']

/** True if a saved widget teamName should use the telemetry data source in the chart dialog. */
export const isTelemetryChartTeamName = (name) =>
  name === CHART_TEAM_TELEMETRY || name === 'Chart Widget Team (Telemetry)'

/** True if a saved widget teamName should use the live SkySpark data source. */
export const isSkySparkChartTeamName = (name) =>
  name === CHART_TEAM_SKYSPARK || name === 'Chart Widget Team (SkySpark)'

const POLL_INTERVAL_MS = 1500
const POLL_MAX_ATTEMPTS = 120 // ~3 minutes

/**
 * Builds context with _namespaces and authToken for API calls.
 * @returns {Promise<{ _namespaces: string[], authToken?: string }>}
 */
export const getChatContext = async () => {
  const project = await IafProj.getCurrent()
  const ctx = { _namespaces: project?._namespaces ?? [] }
  try {
    const authToken = await IafSession.getAuthToken?.(ctx)
    return { ...ctx, authToken }
  } catch {
    return ctx
  }
}

/**
 * Gets namespace query string for API URLs.
 * @param {string[]} namespaces
 * @returns {string}
 */
export const namespaceQuery = (namespaces) => {
  if (!namespaces?.length) return ''
  return namespaces.map((n) => `_namespaces=${encodeURIComponent(n)}`).join('&')
}

/**
 * Parses response as JSON. If the body is HTML (e.g. 404/SPA fallback), throws a clear error.
 * @param {Response} res
 * @returns {Promise<any>}
 */
const parseJsonResponse = async (res) => {
  const text = await res.text()
  const trimmed = text.trim()
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Server returned HTML instead of JSON (e.g. 404 or wrong URL). Check that the API base URL and routes are correct. Status: ${res.status}`
    )
  }
  try {
    return trimmed ? JSON.parse(text) : null
  } catch (e) {
    throw new Error(`Invalid JSON from server: ${e.message}. Response: ${trimmed.slice(0, 100)}`)
  }
}

/**
 * Gets list of teams. Uses IafAISvc.getTeams when available, otherwise fetches /teams.
 * @param {{ _namespaces: string[], authToken?: string }} ctx - Optional; built from getChatContext() if not provided
 * @param {string} [baseUrl] - API base URL for fetch fallback (e.g. '' for same-origin)
 * @returns {Promise<Array<{ _id: string, _name: string }>>}
 */
export const getTeams = async (ctx, baseUrl = '') => {
  const context = ctx || (await getChatContext())
  try {
    const result = await IafAISvc.getTeams({}, context)
    const list = result?._list ?? result
    return Array.isArray(list) ? list : []
  } catch {
    // const nsQs = namespaceQuery(context._namespaces)
    const nsQs = context._namespaces.map((n) => `_namespaces=${encodeURIComponent(n)}`).join('&')
    const url = `${baseUrl}/teams?${nsQs}`
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${context.authToken || ''}`,
        'Content-Type': 'application/json'
      }
    })
    const data = await parseJsonResponse(res)
    const list = data?._list ?? data
    return Array.isArray(list) ? list : []
  }
}

/**
 * Polls the conversation result URL until the reply is ready.
 * @param {string} pollUrl - Full URL from Location header (may be relative)
 * @param {string} authToken
 * @returns {Promise<{ _id: string, _output?: string }>}
 */
export const pollConversationReply = async (pollUrl, authToken) => {
  for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
    const res = await fetch(pollUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      }
    })
    const text = await res.text()
    if (text.trim().startsWith('<')) {
      throw new Error(
        'Server returned HTML when polling for reply. Check that the conversation poll URL is correct.'
      )
    }
    let parsed = null
    try {
      parsed = text.trim() ? JSON.parse(text) : null
    } catch {
      // might be empty or "pending" response; continue polling
    }
    if (parsed && (parsed._output !== undefined || parsed._id)) {
      return parsed
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
  }
  throw new Error('Conversation reply timed out')
}

/**
 * Polls `IafAISvc.getConversation(..., { getChats: true })` until the last chat
 * has a completed `_llmResponse` / `_summary`, then returns it as a string so
 * downstream text-based extractors (`extractLatestChartDataFromOutput`,
 * `parseStrictJsonReply`) can parse it uniformly.
 *
 * Used as a fallback in the multi-turn prediction flow when the trigger-turn
 * `createConversation` resolves with only an `_id` and no populated `_output`
 * — this happens when the LLM is still generating the final reply at the time
 * the POST returns (more likely on long agent outputs like a full prediction
 * chart with all four datasets).
 *
 * @param {string} convId - Conversation ID to load
 * @param {{ _namespaces: string[], authToken?: string }} ctx
 * @returns {Promise<string>} String form of the latest chat response
 */
export const fetchLatestChatOutput = async (convId, ctx) => {
  for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
    let conv
    try {
      conv = await IafAISvc.getConversation(convId, ctx, { getChats: true })
    } catch (err) {
      if (attempt === POLL_MAX_ATTEMPTS - 1) throw err
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
      continue
    }
    const chats = conv?._chats || []
    const lastChat = chats.length ? chats[chats.length - 1] : null
    const raw = lastChat?._llmResponse ?? lastChat?._summary ?? null
    if (raw !== null && raw !== undefined && raw !== '') {
      if (typeof raw === 'string') return raw
      if (typeof raw === 'object') {
        try {
          return JSON.stringify(raw)
        } catch {
          return ''
        }
      }
      return String(raw)
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
  }
  throw new Error('Conversation reply timed out')
}

/**
 * Returns a user-friendly message for 403 / expired token errors.
 * @param {Error} err
 * @returns {string | null} Message to show, or null to use default
 */
const messageForAuthError = (err) => {
  const status = err?.errorResult?.status
  const msg = (err?.message || err?.errorResult?.error_description || '').toLowerCase()
  if (status === 403 || msg.includes('expired') || msg.includes('403')) {
    return 'Your session has expired. Please sign in again.'
  }
  return null
}

/**
 * Finds a Chart Widget Team by name.
 * @param {{ _namespaces: string[], authToken?: string }} [ctx] - Optional context
 * @param {string} [teamName] - Team name to look up (defaults to CHART_TEAM_DEFAULT)
 * @returns {Promise<{ _id: string, _name: string } | null>}
 */
export const getChartWidgetTeam = async (ctx, teamName) => {
  const context = ctx || (await getChatContext())
  const requested = teamName || CHART_TEAM_DEFAULT
  const teams = await getTeams(context)
  const aliasList =
    requested === CHART_TEAM_TELEMETRY || requested === 'Chart Widget Team (Telemetry)'
      ? TELEMETRY_TEAM_ALIASES
      : requested === CHART_TEAM_SKYSPARK || requested === 'Chart Widget Team (SkySpark)'
        ? SKYSPARK_TEAM_ALIASES
        : requested === CHART_TEAM_GENERAL ||
            requested === 'Chart Widget Team (General)' ||
            requested === 'Chart Widget Team'
          ? GENERAL_TEAM_ALIASES
          : [requested]
  for (const n of aliasList) {
    const hit = teams.find((t) => t._name === n)
    if (hit) return hit
  }
  return null
}


/**
 * Extracts SVG from agent reply (legacy — kept for backward compatibility).
 * @param {string} text - Full _output text
 * @returns {string | null} - SVG string or null
 */
export const extractSvgFromOutput = (text) => {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/```svg\s*([\s\S]*?)```/i)
  if (match && match[1]) {
    return match[1].trim()
  }
  const svgMatch = text.match(/<svg[\s\S]*?<\/svg>/i)
  return svgMatch ? svgMatch[0] : null
}

/**
 * Extracts _chartData JSON from the agent reply. Looks for a fenced json block
 * containing "_chartData", or falls back to finding an inline JSON object.
 * @param {string} text - Full _output text
 * @returns {Object | null} - Parsed _chartData object or null
 */
export const extractChartDataFromOutput = (text) => {
  if (!text || typeof text !== 'string') return null

  const fenceMatch = text.match(/```json\s*([\s\S]*?)```/i)
  if (fenceMatch && fenceMatch[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim())
      if (parsed._chartData && typeof parsed._chartData === 'object') {
        return parsed._chartData
      }
      if (parsed.type && parsed.labels) {
        return parsed
      }
    } catch { /* not valid JSON */ }
  }

  const chartDataIdx = text.indexOf('"_chartData"')
  if (chartDataIdx === -1) return null

  let braceStart = -1
  for (let i = chartDataIdx - 1; i >= 0; i--) {
    if (text[i] === '{') { braceStart = i; break }
  }
  if (braceStart === -1) return null

  let depth = 0
  for (let i = braceStart; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') {
      depth--
      if (depth === 0) {
        try {
          const parsed = JSON.parse(text.substring(braceStart, i + 1))
          if (parsed._chartData) return parsed._chartData
        } catch { /* continue */ }
        break
      }
    }
  }
  return null
}

/**
 * Scans the text for a matching closing brace starting at `start` (which must
 * point to an opening '{'). Returns the index of the matching '}' or -1.
 * Respects strings and escape sequences so braces inside JSON string values
 * are not counted.
 */
const findMatchingBrace = (str, start) => {
  let depth = 0
  let inString = false
  let escape = false
  for (let i = start; i < str.length; i++) {
    const ch = str[i]
    if (escape) { escape = false; continue }
    if (ch === '\\' && inString) { escape = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (inString) continue
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) return i }
  }
  return -1
}

/**
 * Extracts the LAST valid _chartData JSON from the agent reply.
 *
 * Multi-turn prediction replies can contain several _chartData blocks if the
 * agent regresses against its prompt and echoes a chart during a chunk-ack
 * turn before producing the real prediction on the trigger turn.
 * `extractChartDataFromOutput` returns the first match, which for those
 * flows is the wrong version. This helper walks every fenced ```json``` block
 * and every inline `"_chartData"` marker, and returns the last one that
 * parses successfully.
 *
 * Single-turn replies typically contain a single block, in which case this
 * behaves identically to `extractChartDataFromOutput`.
 *
 * @param {string} text - Full _output text
 * @returns {Object | null} - Parsed _chartData object or null
 */
export const extractLatestChartDataFromOutput = (text) => {
  if (!text || typeof text !== 'string') return null

  let latest = null

  const fenceRegex = /```json\s*([\s\S]*?)```/gi
  let fenceMatch
  while ((fenceMatch = fenceRegex.exec(text)) !== null) {
    const body = fenceMatch[1]?.trim()
    if (!body) continue
    try {
      const parsed = JSON.parse(body)
      if (parsed && typeof parsed === 'object') {
        if (parsed._chartData && typeof parsed._chartData === 'object') {
          latest = parsed._chartData
        } else if (parsed.type && parsed.labels) {
          latest = parsed
        }
      }
    } catch { /* not valid JSON, keep scanning */ }
  }

  const marker = '"_chartData"'
  let searchFrom = 0
  while (true) {
    const markerIdx = text.indexOf(marker, searchFrom)
    if (markerIdx === -1) break
    searchFrom = markerIdx + marker.length

    let outerStart = -1
    for (let i = markerIdx - 1; i >= 0; i--) {
      if (text[i] === '{') { outerStart = i; break }
    }
    if (outerStart === -1) continue

    const outerEnd = findMatchingBrace(text, outerStart)
    if (outerEnd === -1) continue

    try {
      const parsed = JSON.parse(text.substring(outerStart, outerEnd + 1))
      if (parsed && parsed._chartData && typeof parsed._chartData === 'object') {
        latest = parsed._chartData
      }
    } catch { /* try next occurrence */ }
  }

  return latest
}

/**
 * Extracts the "data" block from chart agent reply (```data ... ```).
 * @param {string} text - Full _output text
 * @returns {string | null} - Raw data string or null
 */
export const extractDataFromOutput = (text) => {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/```data\s*([\s\S]*?)```/i)
  return match && match[1] ? match[1].trim() : null
}

/**
 * Extracts the "rawReadings" block from chart agent reply (```rawReadings ... ```).
 * These are the raw sensor point readings from ItemService (_ts, val, unit per reading).
 * @param {string} text - Full _output text
 * @returns {string | null} - Raw readings string (JSON array) or null
 */
export const extractRawReadingsFromOutput = (text) => {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/```rawReadings\s*([\s\S]*?)```/i)
  return match && match[1] ? match[1].trim() : null
}

/**
 * Strips all fenced code blocks (svg, data, rawReadings, and generic) from the agent
 * reply and returns the remaining natural-language text, trimmed.
 * @param {string} text - Full _output text from the agent
 * @returns {string} Plain text answer with fenced blocks removed
 */
export const extractTextAnswer = (text) => {
  if (!text || typeof text !== 'string') return ''
  return text
    .replace(/```(?:svg|data|rawReadings|json)[\s\S]*?```/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Normalises the AI Service `_output` value which may arrive as either:
 *   - a STRING (legacy / chat-agent path): the agent's prose, fenced JSON,
 *     or raw strict-JSON text, requiring downstream parsing.
 *   - an OBJECT (strict-JSON agents on v5.1+): the AI Service parsed the
 *     agent's `{ "_chartData": ..., "explanation": ... }` reply server-side
 *     and hands back the typed object directly. In that case downstream
 *     calls to `parseStrictJsonReply(text)` would fail because they expect
 *     a string, and the dialog would silently fall through to the generic
 *     "No chart was generated" message even though the agent had a perfectly
 *     valid explanation we could surface.
 *
 * Returns { outputString, prefParsed }:
 *   - outputString: always a string. For object inputs we serialise so
 *     downstream legacy extractors (SVG / `data` / `rawReadings` fence
 *     scrapers) still have something to operate on without crashing.
 *   - prefParsed: the strict-JSON shape `{ chartData, explanation }` when
 *     the raw was already an object; null otherwise so the caller falls
 *     back to `parseStrictJsonReply` on the string.
 *
 * @param {string|object|null|undefined} raw
 * @returns {{ outputString: string, prefParsed: { chartData: Object|null, explanation: string }|null }}
 */
const normalizeAgentOutput = (raw) => {
  if (raw && typeof raw === 'object') {
    // Phase 3 additive fields: chart agents optionally echo `_toolsCalled`
    // (ordered list of MCP tool names invoked this turn) and the predictive
    // agent additionally echoes `_runMeta` (verbatim copy of the meta object
    // RunForecast returned — algorithm, period, residualStd, etc.). Both
    // are surfaced into runTrace so the Widget History "Execution details"
    // panel can render them. Missing fields are tolerated silently — the
    // bullets just don't show for agents that have not yet been refreshed
    // with the new prompt.
    const prefParsed = {
      chartData: raw._chartData ?? null,
      explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
      runMeta: raw._runMeta && typeof raw._runMeta === 'object' ? raw._runMeta : null,
      toolsCalled: Array.isArray(raw._toolsCalled)
        ? raw._toolsCalled.filter((t) => typeof t === 'string' && t.length > 0)
        : null,
    }
    let outputString = ''
    try { outputString = JSON.stringify(raw) } catch { /* leave empty — non-serialisable */ }
    return { outputString, prefParsed }
  }
  return {
    outputString: typeof raw === 'string' ? raw : (raw ?? ''),
    prefParsed: null,
  }
}

/**
 * Strict-JSON reply parser for hidden chart agents (chart_telemetry,
 * chart_general, chart_skyspark, predictive_analytics). The MCP-tools v2
 * agent contract requires the entire reply to be a single JSON object of
 * shape `{ "_chartData": {...}, "explanation": "..." }`.
 *
 * Phase 3 additive fields: chart agents may also echo `_toolsCalled`
 * (array of MCP tool names invoked this turn, in call order) and the
 * predictive agent may additionally echo `_runMeta` (verbatim copy of
 * RunForecast's meta object). Both are returned when present and ignored
 * when absent — older agents (pre-Phase-3) that don't echo these fields
 * keep working unchanged.
 *
 * Returns { chartData, explanation, runMeta, toolsCalled } when the parse
 * succeeds, or null on parse failure so the caller can retry / fall back
 * to legacy extractors.
 *
 * Tolerant of optional whitespace and a single accidental ```json fence
 * since LLMs occasionally regress to fenced output even when instructed not
 * to. If a fence is detected, its contents are tried as JSON.
 *
 * Note: this function only handles STRING input. If the AI Service already
 * parsed the agent reply into an object, use `normalizeAgentOutput` first
 * and skip this function — its `prefParsed` field has the same shape.
 *
 * @param {string} text - Full _output text from the agent
 * @returns {{ chartData: Object|null, explanation: string, runMeta: Object|null, toolsCalled: string[]|null }|null}
 */
export const parseStrictJsonReply = (text) => {
  if (!text || typeof text !== 'string') return null
  let candidate = text.trim()
  if (!candidate) return null

  // Tolerate a single ```json ... ``` fence wrapping the JSON.
  const fencedMatch = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fencedMatch && fencedMatch[1]) candidate = fencedMatch[1].trim()

  if (candidate[0] !== '{' || candidate[candidate.length - 1] !== '}') return null

  let parsed
  try {
    parsed = JSON.parse(candidate)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null
  if (!('_chartData' in parsed)) return null
  return {
    chartData: parsed._chartData ?? null,
    explanation: typeof parsed.explanation === 'string' ? parsed.explanation : '',
    runMeta: parsed._runMeta && typeof parsed._runMeta === 'object' ? parsed._runMeta : null,
    toolsCalled: Array.isArray(parsed._toolsCalled)
      ? parsed._toolsCalled.filter((t) => typeof t === 'string' && t.length > 0)
      : null,
  }
}

/**
 * Sends one auto-retry turn to a chart agent that returned a malformed
 * reply, asking it to re-emit the strict JSON object. Returns the parsed
 * strict-JSON reply or null if the retry also fails.
 *
 * @param {string} convId - Existing conversation ID to continue
 * @param {string} teamId - Team ID to address the message at
 * @param {{ _namespaces: string[], authToken?: string }} ctx
 * @returns {Promise<{ chartData: Object|null, explanation: string, retryOutput: string }|null>}
 */
const requestStrictJsonRetry = async (convId, teamId, ctx) => {
  if (!convId || !teamId) return null
  try {
    const retryResp = await IafAISvc.createConversation({
      _input: { message: 'Your previous response was not valid JSON. Respond with ONLY a single JSON object of shape {"_chartData": <object or null>, "explanation": "<string>"} and absolutely nothing else \u2014 no markdown, no code fence, no prose before or after.' },
      _teamId: teamId,
      _id: convId,
    }, ctx)
    // Same dual-shape handling as the initial reply — the AI Service may
    // hand back either a JSON string or a pre-parsed object on retry too.
    const { outputString, prefParsed } = normalizeAgentOutput(retryResp?._output)
    const parsed = prefParsed || parseStrictJsonReply(outputString)
    if (parsed) return { ...parsed, retryOutput: outputString }
  } catch {
    /* fall through */
  }
  return null
}

/**
 * Sends the prompt to a specialized Chart Widget Team and returns structured chart data.
 * @param {string} prompt - User prompt (e.g. "Bar chart of sensor readings by name")
 * @param {string} [conversationId] - Optional conversation ID for multi-turn follow-ups
 * @param {string} [teamName] - Which chart team to use (defaults to General)
 * @returns {Promise<{ chartData: Object|null, svg: string|null, rawData: string|null, rawReadings: string|null, rawOutput: string, textAnswer: string, conversationId: string|null, error?: string }>}
 */
export const requestChartFromPrompt = async (prompt, conversationId, teamName) => {
  // Phase 2 runTrace: record the request-time deterministic mechanics so the
  // Widget History "Execution details" panel can surface what actually
  // happened — team, transport path, message size, validation, retry, time.
  // Built additively and attached to the returned result; never persisted by
  // this layer (saveWidget owns persistence).
  const startedAt = Date.now()
  const emptyResult = { chartData: null, svg: null, rawData: null, rawReadings: null, rawOutput: '', textAnswer: '', conversationId: conversationId || null, chartValidation: null, runTrace: null }
  const ctx = await getChatContext()

  const team = await getChartWidgetTeam(ctx, teamName)
  if (!team) {
    const label = teamName || CHART_TEAM_DEFAULT
    return { ...emptyResult, error: `Chart team "${label}" not found. Run the setupAITeams script first.` }
  }

  // Prefix new-conversation prompts with [Context: Chart] so the resulting
  // conversation title is caught by the chat sidebar's title-based fallback
  // filter (see AIAssistantChat.jsx > visibleConversations). On refresh the
  // conversationId is already set, so the title is locked in from turn 1 —
  // continue without the prefix to keep subsequent agent input clean.
  const trimmedPrompt = prompt.trim()
  const messageToSend = conversationId
    ? trimmedPrompt
    : `[Context: Chart] ${trimmedPrompt}`

  const conversationInput = {
    _input: { message: messageToSend },
    _teamId: team._id,
    ...(conversationId ? { _id: conversationId } : {})
  }

  let conversationResponse
  try {
    conversationResponse = await IafAISvc.createConversation(conversationInput, ctx)
  } catch (err) {
    const authMsg = messageForAuthError(err)
    return { ...emptyResult, error: authMsg || err?.message || err?.errorResult?.message || 'Failed to start chart conversation' }
  }

  const resolvedConvId = conversationResponse?._id || conversationId || null

  // The AI Service `_output` field can arrive as either a string (legacy /
  // chat agents) or an already-parsed object (strict-JSON chart agents on
  // v5.1+ — the platform parses the `{ "_chartData": ..., "explanation": ... }`
  // reply server-side). `normalizeAgentOutput` handles both shapes so the
  // downstream string-based extractors keep working AND we can short-circuit
  // straight to the typed fields when the platform already did the parsing.
  let output = ''
  let prefParsed = null
  if (conversationResponse && (conversationResponse._output !== undefined || conversationResponse._id)) {
    const norm = normalizeAgentOutput(conversationResponse._output)
    output = norm.outputString
    prefParsed = norm.prefParsed
  } else {
    const location =
      conversationResponse?.location ??
      conversationResponse?._location ??
      (typeof conversationResponse === 'string' ? conversationResponse : null)
    if (location) {
      const base = ''
      const pollUrl = location.startsWith('http')
        ? location
        : `${base}${location.startsWith('/') ? '' : '/'}${location}`
      try {
        const polled = await pollConversationReply(pollUrl, ctx?.authToken ?? '')
        const norm = normalizeAgentOutput(polled?._output)
        output = norm.outputString
        prefParsed = norm.prefParsed
      } catch (pollErr) {
        const authMsg = messageForAuthError(pollErr)
        return { ...emptyResult, conversationId: resolvedConvId, error: authMsg || pollErr?.message || 'Chart response timed out' }
      }
    } else {
      return { ...emptyResult, conversationId: resolvedConvId, error: conversationResponse?.message ?? conversationResponse?.error ?? 'No reply from chart team' }
    }
  }

  // Strict-JSON path (MCP tools v2 agent contract): the entire reply is a
  // single JSON object with { _chartData, explanation } plus the optional
  // Phase 3 echo fields { _runMeta, _toolsCalled }. Prefer prefParsed
  // (platform already did the parsing) over re-parsing the stringified form.
  let rawChart = null
  let strictExplanation = ''
  let toolMeta = null
  let toolsCalled = null
  let retryOutput = ''
  const strict = prefParsed || parseStrictJsonReply(output)
  if (strict) {
    rawChart = strict.chartData
    strictExplanation = strict.explanation
    toolMeta = strict.runMeta ?? null
    toolsCalled = strict.toolsCalled ?? null
  } else if (resolvedConvId && team?._id) {
    // One-shot retry asking the agent to re-emit strict JSON.
    const retried = await requestStrictJsonRetry(resolvedConvId, team._id, ctx)
    if (retried) {
      rawChart = retried.chartData
      strictExplanation = retried.explanation
      toolMeta = retried.runMeta ?? null
      toolsCalled = retried.toolsCalled ?? null
      retryOutput = retried.retryOutput
    }
  }

  // Diagnostic: surface what the agent actually returned. When the dialog
  // shows "No chart was generated" but no explanation, this log tells you
  // immediately whether the agent reply was missing, malformed, or simply
  // a `_chartData: null` envelope from a failed tool call (in which case
  // the `explanation` field has the real error to act on).
  try {
    console.log('[widgetChartService] agent reply summary', {
      teamName: team?._name,
      outputShape: prefParsed ? 'object (pre-parsed)' : (typeof output === 'string' && output.length ? 'string' : 'empty'),
      hasChartData: !!rawChart,
      explanationLength: strictExplanation?.length ?? 0,
      explanationPreview: (strictExplanation || '').slice(0, 300),
      outputPreview: (output || '').slice(0, 500),
    })
  } catch { /* never let logging break the user flow */ }

  // Legacy fallback: agent regressed to prose + fenced JSON. Kept as a
  // safety net during rollout; can be deleted once agent compliance is
  // proven in production. console.warn lets ops monitor frequency.
  if (!rawChart) {
    rawChart = extractChartDataFromOutput(output)
    if (rawChart && typeof console !== 'undefined') {
      console.warn('[widgetChartService] strict-JSON parse failed; fell back to legacy fenced-JSON extractor')
    }
  }

  // Normalize before returning so callers (dialog preview, widgetService
  // refresh) persist coerced numeric values. validateChartData supplies the
  // reasons the dialog renders next to the broken preview.
  const validation = rawChart ? validateChartData(rawChart, { minPoints: 3 }) : null
  const chartData = validation ? validation.normalized : rawChart
  const combinedOutput = retryOutput ? `${output}\n\n--- retry ---\n\n${retryOutput}` : output
  const svg = chartData ? null : extractSvgFromOutput(combinedOutput)
  const rawData = extractDataFromOutput(combinedOutput)
  const rawReadings = extractRawReadingsFromOutput(combinedOutput)
  const textAnswer = strictExplanation || extractTextAnswer(combinedOutput)
  const finishedAt = Date.now()
  const chartValidation = validation
    ? { valid: validation.valid, errors: validation.errors }
    : { valid: false, errors: ['Agent did not return a _chartData block.'] }
  const runTrace = {
    teamId: team?._id || null,
    teamName: team?._name || null,
    path: 'single-turn',
    messageLength: messageToSend.length,
    outputShape: prefParsed ? 'object (pre-parsed)' : (typeof output === 'string' && output.length ? 'string' : 'empty'),
    usedStrictJsonRetry: !!retryOutput,
    validation: { valid: chartValidation.valid, errors: chartValidation.errors || [] },
    // Phase 3 echo fields — present when the agent prompt has been refreshed
    // with the Phase 3 setup, null otherwise. Both are safely ignored by the
    // bullet renderer when missing.
    toolsCalled: toolsCalled,
    toolMeta: toolMeta,
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    elapsedMs: finishedAt - startedAt,
  }
  return {
    chartData,
    svg,
    rawData,
    rawReadings,
    rawOutput: combinedOutput,
    textAnswer,
    conversationId: resolvedConvId,
    chartValidation,
    runTrace,
  }
}

/**
 * Checks whether a chart's data is eligible for predictive analysis.
 * Only line charts with at least 3 finite numeric points and that are not
 * already predictions qualify. The point count is sourced from the shared
 * helper in chartDataValidation so the dialog's Save guard and the
 * AI Predictive Analysis button enable/disable use the exact same rule.
 * @param {Object|null} chartData
 * @returns {boolean}
 */
export const isPredictable = (chartData) => {
  if (!chartData || typeof chartData !== 'object') return false
  if ((chartData.type || '').toLowerCase() !== 'line') return false
  if (chartData.isPrediction === true) return false
  return getChartNumericPointCount(chartData) >= 3
}

/**
 * Classifies a chart into a domain category based on keyword matching
 * against the title, yLabel, and dataset labels.
 * @param {Object|null} chartData
 * @returns {'electricity'|'temperature'|'co2'|'general'}
 */
export const detectChartCategory = (chartData) => {
  if (!chartData || typeof chartData !== 'object') return 'general'
  const fields = [
    chartData.title,
    chartData.yLabel,
    ...(chartData.datasets || []).map(ds => ds.label),
  ].filter(Boolean).join(' ')

  if (/electricit|energy|kwh|power\s*consumption|watt/i.test(fields)) return 'electricity'
  if (/temperature|temp\b|degrees|celsius|fahrenheit|heating|cooling/i.test(fields)) return 'temperature'
  if (/co2|carbon\s*dioxide|ppm|air\s*quality/i.test(fields)) return 'co2'
  return 'general'
}

/**
 * Convenience wrapper -- returns true when the chart is electricity/energy.
 * Delegates to detectChartCategory so both stay in sync.
 * @param {Object|null} chartData
 * @returns {boolean}
 */
export const isElectricityChart = (chartData) =>
  detectChartCategory(chartData) === 'electricity'

/**
 * Infers the season that the prediction window will fall in by reading the
 * last date label from the chart, advancing by half the horizon, and mapping
 * the resulting month to a season. Returns null when labels are not parseable.
 * @param {Object|null} chartData
 * @param {number} horizon - Prediction horizon in days
 * @returns {string|null}
 */
export const detectSeason = (chartData, horizon = 30) => {
  const labels = chartData?.labels
  if (!Array.isArray(labels) || labels.length === 0) return null
  const last = new Date(labels[labels.length - 1])
  if (isNaN(last.getTime())) return null
  const mid = new Date(last.getTime() + (horizon / 2) * 86400000)
  const m = mid.getMonth()
  if (m >= 2 && m <= 4) return 'Spring'
  if (m >= 5 && m <= 7) return 'Summer'
  if (m >= 8 && m <= 10) return 'Autumn'
  return 'Winter'
}

/**
 * Reduces a (possibly multi-line) source chart to the single series the user
 * picked so the forecast runs on exactly that line.
 *
 * RunForecast only ever reads `datasets[0]` (see 07-chartToolsScripts.mjs), so
 * for a chart with more than one line the chosen series must be moved into
 * position 0 and the others dropped — otherwise the tool silently forecasts
 * the wrong line and the second series vanishes from the output. The chosen
 * series label is folded into the title so the resulting forecast widget is
 * identifiable (e.g. "North vs South (North Wing) — Forecast (30 days)").
 *
 * Single-dataset charts are returned unchanged. An out-of-range or missing
 * index falls back to the first series, which preserves the previous behaviour
 * for older saved widgets that have no seriesIndex in their predictionConfig.
 *
 * @param {Object|null} chartData
 * @param {number} [seriesIndex=0]
 * @returns {Object|null}
 */
export const isolateForecastSeries = (chartData, seriesIndex = 0) => {
  const datasets = chartData?.datasets
  if (!Array.isArray(datasets) || datasets.length <= 1) return chartData
  const i = Number.isInteger(seriesIndex) && seriesIndex >= 0 && seriesIndex < datasets.length
    ? seriesIndex
    : 0
  const chosen = datasets[i]
  if (!chosen) return chartData
  const baseTitle = chartData.title || ''
  const label = chosen.label || `Series ${i + 1}`
  const title = baseTitle ? `${baseTitle} (${label})` : label
  return { ...chartData, title, datasets: [chosen] }
}

/**
 * Computes structured scenario adjustment fields from the dialog's free-form
 * scenario inputs and a human-readable narrative for the agent's explanation.
 *
 * Returns:
 *   - structured: deterministic fields the Predictive agent forwards to the
 *                 RunForecast MCP tool (netMultiplier, closurePeriods text).
 *   - narrative:  prose summary the agent uses to explain the forecast.
 *   - clause:     a `\n\nScenario context: ...` string suitable for appending
 *                 directly to a prompt (back-compat with any caller that
 *                 expects the legacy string shape).
 *
 * Closure periods are passed as raw text — the agent decides how to translate
 * "August 1-15" or "Easter weekend" into specific dates and forwards
 * closureOverrides to RunForecast.
 */
export const buildContextClause = (ctx) => {
  const structured = { netMultiplier: 1.0 }
  if (!ctx || typeof ctx !== 'object') {
    return { structured, narrative: '', clause: '' }
  }

  let netMultiplier = 1.0
  const factors = []

  if (ctx.tempDelta != null && ctx.tempDelta !== 0) {
    const pct = ctx.tempDelta * 4
    netMultiplier *= (1 + pct / 100)
    const dir = pct > 0 ? '+' : ''
    factors.push(`temperature ${ctx.tempDelta > 0 ? '+' : ''}${ctx.tempDelta}°C vs avg (${dir}${pct.toFixed(0)}% HVAC impact)`)
  }

  if (ctx.occupancy != null && ctx.baselineOccupancy != null
      && !(ctx.occupancy === 100 && ctx.baselineOccupancy === 100)
      && ctx.baselineOccupancy > 0) {
    const ratio = ctx.occupancy / ctx.baselineOccupancy
    netMultiplier *= ratio
    const pct = ((ratio - 1) * 100).toFixed(0)
    factors.push(`occupancy ${ctx.occupancy}% vs baseline ${ctx.baselineOccupancy}% (${pct >= 0 ? '+' : ''}${pct}%)`)
  }

  if (ctx.plannedChanges && typeof ctx.plannedChanges === 'object') {
    for (const [label, detail] of Object.entries(ctx.plannedChanges)) {
      const share = parseFloat(detail.currentShare) || 0
      if (!share) continue
      let changePct = 0
      const cf = detail.changeFactor
      if (cf === 'Custom' && detail.customDelta) {
        changePct = parseFloat(detail.customDelta) || 0
      } else if (cf && cf !== 'No change') {
        const m = cf.match(/([+-]?\d+)/)
        if (m) changePct = parseInt(m[1], 10)
      }
      if (changePct === 0) continue
      const delta = (share * changePct) / 100
      netMultiplier *= (1 + delta / 100)
      const timing = detail.timing ? ` from ${detail.timing}` : ''
      factors.push(`${label}: ${share}% of load, ${changePct > 0 ? '+' : ''}${changePct}% change (${delta > 0 ? '+' : ''}${delta.toFixed(1)}% net)${timing}`)
    }
  }

  structured.netMultiplier = Number(netMultiplier.toFixed(4))
  if (ctx.closurePeriods?.trim()) structured.closurePeriodsText = ctx.closurePeriods.trim()

  const netPct = ((netMultiplier - 1) * 100).toFixed(0)
  const hasAdjustment = factors.length > 0

  const parts = []
  if (hasAdjustment) {
    parts.push(`Net predicted load adjustment: ${netPct >= 0 ? '+' : ''}${netPct}% relative to historical data. Apply this as a single multiplier (${netMultiplier.toFixed(2)}x) to the predicted values.`)
    parts.push(`Breakdown: ${factors.join('; ')}.`)
  }

  if (ctx.closurePeriods?.trim()) {
    parts.push(`Closure override: during ${ctx.closurePeriods.trim()}, set consumption to standby levels (~10% of normal). This overrides the net adjustment for those dates only.`)
  }
  if (ctx.customNotes?.trim()) parts.push(`Additional notes: ${ctx.customNotes.trim()}.`)

  const narrative = parts.length ? parts.join(' ') : ''
  const clause = narrative ? `\n\nScenario context: ${narrative}` : ''
  return { structured, narrative, clause }
}

// ──────────────────────────────────────────────────────────────────
// MCP-tools v2 prediction flow — hybrid single-turn / multi-turn delivery
//
// v2 keeps the deterministic JS forecast: RunForecast does the math, the
// LLM only selects the tool and explains the result. What v2 cannot
// escape, however, is the AI Service's per-message input cap (~200 words
// / ~300 tokens on `_input.message`). Source charts up to ~7–14 daily
// points stringify well inside that budget and the single-turn path
// works. Larger source charts (hourly readings, multi-month horizons,
// dense seed data) exceed it and `createConversation` is rejected
// upstream with "The prompt should have around 200-words..." — before
// the agent has a chance to see the message at all.
//
// To stay under the cap, `requestPredictionFromWidget` is a thresholded
// dispatcher:
//   - Small payload (< SINGLE_TURN_CHAR_LIMIT chars when stringified)
//     → single-turn: one `_input.message` containing instruction + JSON,
//       agent parses it and calls RunForecast in one shot.
//   - Large payload → multi-turn via `sendMultiTurnPrediction`: turn 1
//     carries the instruction + the delivery contract, turns 2..N carry
//     payload-JSON fragments tagged with `[Data chunk i/N — …]`, and a
//     final trigger turn "Generate the prediction chart now" tells the
//     agent to concatenate the fragments, parse the reconstructed JSON,
//     and call RunForecast with `sourceChartData`, `horizon`, `scenario`.
//
// The agent prompt (createPredictiveAgent in 04-setupAITeams.mjs) is
// dual-mode and accepts either delivery shape. Both paths converge on
// the same strict-JSON envelope `{ "_chartData", "explanation" }` so
// the rest of the pipeline (`ensureConfidenceBounds`, `validateChartData`,
// the dialog) is unchanged.
//
// History: the chunking layer was removed in commit 1094e92 ("MCP
// Updates") on the assumption that RunForecast eliminated the need
// for multi-turn delivery. It eliminated the need for multi-turn
// *reconstruction by the LLM* — the AI Service's per-message cap is
// a separate, orthogonal constraint that still applies. The chunking
// layer is restored here, but pointed at the v2 RunForecast contract
// rather than the old LLM-authored chart contract.
// ──────────────────────────────────────────────────────────────────

/**
 * Single-turn message threshold (chars of the FULL `_input.message`,
 * including the instruction prefix). Messages under this length go straight
 * to the agent as one `_input.message`; anything larger routes through
 * `sendMultiTurnPrediction`.
 *
 * Empirical calibration (21 May 2026):
 *   - The AI Service rejects messages over "~200 words / ≤300 tokens" with
 *     `The prompt should have around 200-words* or less than or equal to
 *     300 tokens. Reduce the No. of words in the prompt.` This is enforced
 *     UPSTREAM of the agent — the conversation POST fails before the
 *     predictive_analytics_agent ever runs.
 *   - In testing, chunked message bodies of ~720-895 chars (per-chunk JSON
 *     fragment 627 chars + envelope marker ~95 chars) consistently pass.
 *   - A 700-char total message therefore leaves a small safety margin
 *     under the proven-good ceiling. Real-world dashboard widgets (14-30
 *     daily points) stringify to ~500-900 chars of payload, putting the
 *     typical case on either side of this threshold — exactly where we
 *     want the dispatcher to start chunking.
 *
 * This was previously set to 1500 chars based on guesswork from the v1
 * chapter-09 notes (which suggested "~250 words"); production showed that
 * was too lenient and predictions for typical dashboard widgets fell into
 * single-turn and got rejected. If a future AI Service release raises the
 * per-message cap, raise this in lockstep; lowering it forces more
 * predictions through the multi-turn path (slower but always under cap).
 */
const SINGLE_TURN_CHAR_LIMIT = 700

/**
 * Per-chunk character budget for multi-turn delivery. Each `[Data chunk i/N]`
 * envelope adds ~80 tokens of marker; with a 300-token cap that leaves us
 * ~220 tokens of payload per chunk. JSON content tokenises at roughly 1 token
 * per 3 chars (separators, numbers, and short keys each consume their own
 * token), so 800 chars ≈ 250-270 tokens — safely under the cap.
 *
 * Lower this only if a regression shows the AI Service rejecting chunks at
 * the current value.
 */
const CHUNK_CHAR_LIMIT = 800

/**
 * Splits a text string into chunks of approximately `maxChars` characters,
 * preferring JSON-safe boundaries (`},` then `],` then bare `,` then whitespace)
 * so each chunk slice ends after a record or array element instead of mid-token.
 * Individual chunks are NOT valid JSON on their own — the agent must concatenate
 * every chunk body verbatim before parsing.
 *
 * @param {string} text
 * @param {number} maxChars
 * @returns {string[]}
 */
export const splitIntoChunks = (text, maxChars = CHUNK_CHAR_LIMIT) => {
  if (typeof text !== 'string' || text.length <= maxChars) return [text]
  const chunks = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length)
    if (end < text.length) {
      const window = text.slice(start, end)
      const closeObj = window.lastIndexOf('},')
      const closeArr = window.lastIndexOf('],')
      const closePair = Math.max(closeObj, closeArr)
      if (closePair > 0) {
        end = start + closePair + 2
      } else {
        let breakAt = text.lastIndexOf(',', end)
        if (breakAt <= start) breakAt = text.lastIndexOf(' ', end)
        if (breakAt <= start) breakAt = end
        end = breakAt + 1
      }
    }
    chunks.push(text.slice(start, end))
    start = end
  }
  return chunks
}

/**
 * Wraps a v2 prediction payload `{ sourceChartData, horizon, scenario? }`
 * as a JSON string and splits it into chunks for multi-turn delivery.
 * Each returned chunk is a raw fragment of the larger JSON string (Shape B
 * per the chart-render plan) — the agent is instructed to concatenate every
 * chunk body verbatim before parsing.
 *
 * @param {{ sourceChartData: Object, horizon: number, scenario?: Object, algorithm?: string }} payload
 * @returns {string[]}
 */
export const buildPredictionPayloadChunks = (payload) => {
  const serialized = JSON.stringify(payload)
  return splitIntoChunks(serialized, CHUNK_CHAR_LIMIT)
}

/**
 * Sends a prediction request as multiple conversation turns when the payload
 * exceeds the AI Service's per-message word limit. Turn 1 carries the
 * instruction + delivery contract (no payload JSON), turns 2..N carry
 * payload-JSON fragments tagged `[Data chunk i/N — prediction payload JSON
 * fragment, concatenate all chunks verbatim to reconstruct]`, and the final
 * trigger turn fires the single RunForecast call.
 *
 * Only the final response is parsed for `_chartData`. Intermediate
 * acknowledgement turns are captured for the conversation log and the
 * `onProgress` callback but never read for chart output — by design, so a
 * mid-flow chart that escaped the agent's prompt can never overwrite the
 * real prediction.
 *
 * Returns the same shape as `requestChartFromPrompt` so downstream code
 * (the dialog preview, `widgetService.refreshWidget`) does not need to
 * distinguish between the single-turn and multi-turn paths.
 *
 * @param {string} instruction - Prediction instruction (no payload JSON)
 * @param {string[]} dataChunks - Payload JSON split into per-chunk fragments
 * @param {string} teamName - Chart team to address (typically CHART_TEAM_PREDICTIVE)
 * @param {(progress: { step: number, totalSteps: number, status: string, text?: string, turn?: Object }) => void} [onProgress]
 * @returns {Promise<{ chartData: Object|null, svg: string|null, rawData: string|null, rawReadings: string|null, rawOutput: string, textAnswer: string, conversationId: string|null, turns: Array<Object>, chartValidation: { valid: boolean, errors: string[] }|null, error?: string }>}
 */
const sendMultiTurnPrediction = async (instruction, dataChunks, teamName, onProgress) => {
  // Phase 2 runTrace: mirror the single-turn capture so the Widget History
  // "Execution details" panel can show transport path, chunk count, time,
  // and validation outcome for multi-turn predictions. Built additively;
  // emptyResult carries `runTrace: null` so error-only returns are safe to
  // spread without leaking stale trace state from a previous call.
  const startedAt = Date.now()
  const emptyResult = {
    chartData: null,
    svg: null,
    rawData: null,
    rawReadings: null,
    rawOutput: '',
    textAnswer: '',
    conversationId: null,
    turns: [],
    chartValidation: null,
    runTrace: null,
  }
  const ctx = await getChatContext()
  const totalChunks = dataChunks.length
  const totalSteps = totalChunks + 2

  const team = await getChartWidgetTeam(ctx, teamName)
  if (!team) {
    return { ...emptyResult, error: `Chart team "${teamName}" not found. Run the setupAITeams script first.` }
  }

  const turns = []
  const allOutputs = []
  // Delivery gate counter: incremented only after each chunk POST succeeds.
  // The "Generate the prediction chart now" trigger is only fired when this
  // equals totalChunks, so the agent never sees a partial payload.
  let chunksDelivered = 0

  const notify = (step, status, text, turn) => {
    if (typeof onProgress === 'function') {
      onProgress({ step, totalSteps, status, text, turn })
    }
  }

  notify(1, 'Sending instructions...', '', null)

  // Turn 1: instruction + explicit delivery contract. The agent is told NOT
  // to call RunForecast or emit _chartData yet; intermediate compliance
  // failures (a tool call or chart emission before the trigger) are caught
  // by the chat walk in the trigger-reply parse below.
  const firstMsg = `${instruction}\n\nThe prediction payload JSON will follow in the next ${totalChunks} message(s) as fragments. Each fragment is tagged "[Data chunk i/N — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]". Concatenate every chunk's body verbatim — do NOT parse individual chunks as JSON. Do NOT call RunForecast yet and do NOT emit _chartData. While chunks are arriving, acknowledge each one briefly (e.g. "Received chunk i/N"). After the final trigger "Generate the prediction chart now", reconstruct the full JSON object of shape { sourceChartData, horizon, scenario? }, call RunForecast with sourceChartData, horizon, and scenario as arguments, and return the strict-JSON envelope { "_chartData": <RunForecast.chartData>, "explanation": "<2-4 sentences>" }.`
  turns.push({ role: 'user', content: instruction })

  let convResponse
  try {
    convResponse = await IafAISvc.createConversation(
      { _input: { message: firstMsg }, _teamId: team._id },
      ctx
    )
  } catch (err) {
    const authMsg = messageForAuthError(err)
    return { ...emptyResult, turns, error: authMsg || err?.message || 'Failed to start prediction conversation' }
  }

  const convId = convResponse?._id
  if (!convId) {
    return { ...emptyResult, turns, error: 'No conversation ID returned from first message' }
  }
  if (convResponse?._output !== undefined && convResponse?._output !== null) {
    const norm = normalizeAgentOutput(convResponse._output)
    allOutputs.push(norm.outputString)
    const assistantText = extractTextAnswer(norm.outputString)
    turns.push({ role: 'assistant', content: assistantText })
    notify(1, 'Instructions received', assistantText, turns[turns.length - 1])
  }

  for (let i = 0; i < totalChunks; i++) {
    const step = i + 2
    notify(step, `Sending data (${i + 1}/${totalChunks})...`, null, null)
    const chunkMsg = `[Data chunk ${i + 1}/${totalChunks} — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]\n${dataChunks[i]}`
    turns.push({ role: 'user', content: `Sending payload data (part ${i + 1}/${totalChunks})...` })
    try {
      const chunkResp = await IafAISvc.createConversation(
        { _input: { message: chunkMsg }, _teamId: team._id, _id: convId },
        ctx
      )
      // Stable-convId assertion. If a chunk accidentally starts a new
      // conversation, the trigger turn would only see the final chunk's
      // worth of context — abort so we surface the real problem instead
      // of letting a malformed prediction pass through.
      if (chunkResp?._id && chunkResp._id !== convId) {
        return { ...emptyResult, conversationId: convId, turns, error: `Chunk ${i + 1} created a new conversation (${chunkResp._id}) instead of reusing ${convId}; aborting.` }
      }
      chunksDelivered++
      if (chunkResp?._output !== undefined && chunkResp?._output !== null) {
        const norm = normalizeAgentOutput(chunkResp._output)
        allOutputs.push(norm.outputString)
        const assistantText = extractTextAnswer(norm.outputString)
        turns.push({ role: 'assistant', content: assistantText })
        notify(step, `Data received (${i + 1}/${totalChunks})`, assistantText, turns[turns.length - 1])
      }
    } catch (err) {
      const authMsg = messageForAuthError(err)
      return { ...emptyResult, conversationId: convId, turns, error: authMsg || err?.message || `Failed sending data chunk ${i + 1}` }
    }
  }

  // Delivery gate: defence-in-depth. A short chunksDelivered means an
  // earlier turn already returned early; this guard is here so a future
  // refactor that loses the early-return cannot accidentally fire the
  // trigger with missing chunks.
  if (chunksDelivered !== totalChunks) {
    return { ...emptyResult, conversationId: convId, turns, error: `Only ${chunksDelivered} of ${totalChunks} payload chunks were delivered; aborting prediction.` }
  }

  notify(totalSteps, 'Generating prediction chart...', null, null)
  turns.push({ role: 'user', content: 'Generate the prediction chart.' })

  let finalResponse
  try {
    finalResponse = await IafAISvc.createConversation(
      { _input: { message: 'All historical data sent. Generate the prediction chart now.' }, _teamId: team._id, _id: convId },
      ctx
    )
  } catch (err) {
    const authMsg = messageForAuthError(err)
    return { ...emptyResult, conversationId: convId, turns, error: authMsg || err?.message || 'Failed to trigger prediction generation' }
  }

  // Read the trigger reply with the same dual-shape handling as the
  // single-turn path (string OR pre-parsed object on v5.1+). If the
  // direct _output is empty/streaming, fall back to fetchLatestChatOutput
  // which polls the conversation chats until the last reply lands.
  let finalOutputString = ''
  let prefParsed = null
  const direct = finalResponse?._output
  const directHasContent = direct !== undefined && direct !== null && (typeof direct !== 'string' || direct.length > 0)
  if (directHasContent) {
    const norm = normalizeAgentOutput(direct)
    finalOutputString = norm.outputString
    prefParsed = norm.prefParsed
  } else {
    try {
      const polled = await fetchLatestChatOutput(convId, ctx)
      const norm = normalizeAgentOutput(polled)
      finalOutputString = norm.outputString
      prefParsed = norm.prefParsed
    } catch (convErr) {
      const authMsg = messageForAuthError(convErr)
      return { ...emptyResult, conversationId: convId, turns, error: authMsg || convErr?.message || 'Prediction response timed out' }
    }
  }

  if (finalOutputString) allOutputs.push(finalOutputString)

  // Strict-JSON path (matches the v2 contract). Try prefParsed first
  // (the platform already parsed the agent's reply server-side), then
  // parseStrictJsonReply on the string, then one auto-retry asking the
  // agent to re-emit the strict envelope. Phase 3 also reads the optional
  // _runMeta / _toolsCalled echo fields when the agent included them.
  let rawChart = null
  let strictExplanation = ''
  let toolMeta = null
  let toolsCalled = null
  let retryOutput = ''
  const strict = prefParsed || parseStrictJsonReply(finalOutputString)
  if (strict) {
    rawChart = strict.chartData
    strictExplanation = strict.explanation
    toolMeta = strict.runMeta ?? null
    toolsCalled = strict.toolsCalled ?? null
  } else if (convId && team?._id) {
    const retried = await requestStrictJsonRetry(convId, team._id, ctx)
    if (retried) {
      rawChart = retried.chartData
      strictExplanation = retried.explanation
      toolMeta = retried.runMeta ?? null
      toolsCalled = retried.toolsCalled ?? null
      retryOutput = retried.retryOutput
      if (retryOutput) allOutputs.push(retryOutput)
    }
  }

  // Diagnostic: surface what the agent actually returned across the
  // multi-turn flow. Same low-cost dev breadcrumb pattern the single-turn
  // path uses — saves a DevTools network-tab dive when a prediction fails.
  try {
    console.log('[widgetChartService] multi-turn prediction reply summary', {
      teamName: team?._name,
      totalChunks,
      chunksDelivered,
      conversationId: convId,
      outputShape: prefParsed ? 'object (pre-parsed)' : (finalOutputString?.length ? 'string' : 'empty'),
      hasChartData: !!rawChart,
      explanationLength: strictExplanation?.length ?? 0,
      explanationPreview: (strictExplanation || '').slice(0, 300),
      outputPreview: (finalOutputString || '').slice(0, 500),
    })
  } catch { /* never let logging break the user flow */ }

  // Fallback ladder for non-compliant agents: walk the conversation
  // chats newest → oldest, try strict-JSON parse first on each, then
  // the legacy latest-block extractor. Defends against an agent that
  // emitted a fenced/inline chart block during a chunk-ack turn even
  // though it was told not to — in that case the trigger turn might
  // have nothing parseable and the older block is the only signal.
  if (!rawChart) {
    try {
      const conv = await IafAISvc.getConversation(convId, ctx, { getChats: true })
      const chats = conv?._chats || []
      for (let i = chats.length - 1; i >= 0; i--) {
        const raw = chats[i]?._llmResponse ?? chats[i]?._summary ?? null
        if (raw == null || raw === '') continue
        const text = typeof raw === 'string' ? raw : (() => {
          try { return JSON.stringify(raw) } catch { return '' }
        })()
        const strictFromChat = parseStrictJsonReply(text)
        if (strictFromChat && strictFromChat.chartData) {
          rawChart = strictFromChat.chartData
          if (!strictExplanation) strictExplanation = strictFromChat.explanation
          if (console && console.warn) console.warn('[widgetChartService] multi-turn fallback: recovered _chartData from earlier chat (newest=' + i + ')')
          break
        }
        const candidate = extractLatestChartDataFromOutput(text)
        if (candidate) {
          rawChart = candidate
          if (console && console.warn) console.warn('[widgetChartService] multi-turn fallback: recovered legacy _chartData block from earlier chat (newest=' + i + ')')
          break
        }
      }
    } catch {
      /* best-effort; fall through to the final no-chart error */
    }
  }

  if (!rawChart) {
    rawChart = extractLatestChartDataFromOutput(finalOutputString) || extractChartDataFromOutput(finalOutputString)
    if (rawChart && console && console.warn) {
      console.warn('[widgetChartService] multi-turn fallback: recovered _chartData from final output text scan')
    }
  }

  const combinedOutput = retryOutput
    ? `${allOutputs.slice(0, -1).join('\n\n')}\n\n--- retry ---\n\n${retryOutput}`
    : allOutputs.join('\n\n')
  const svg = rawChart ? null : extractSvgFromOutput(finalOutputString)
  const rawData = extractDataFromOutput(combinedOutput)
  const rawReadings = extractRawReadingsFromOutput(combinedOutput)
  const finalAssistantText = strictExplanation || extractTextAnswer(finalOutputString)

  if (!rawChart) {
    turns.push({ role: 'assistant', content: finalAssistantText })
    return {
      ...emptyResult,
      conversationId: convId,
      rawOutput: combinedOutput,
      textAnswer: finalAssistantText,
      turns,
      chartValidation: { valid: false, errors: ['Agent did not return a _chartData block after the trigger.'] },
      error: `Historical data was sent in ${totalChunks} chunks but the prediction agent did not return a chart. Please retry.`,
    }
  }

  turns.push({ role: 'assistant', content: finalAssistantText })

  // Match the single-turn path: validate with { minPoints: 3 } only here.
  // The dispatcher (requestPredictionFromWidget) then re-validates with
  // { requireLine: true, minPoints: 3 } to enforce the line-chart rule.
  const validation = validateChartData(rawChart, { minPoints: 3 })
  const finishedAt = Date.now()
  const runTrace = {
    teamId: team?._id || null,
    teamName: team?._name || null,
    path: 'multi-turn',
    chunkCount: totalChunks,
    chunksDelivered,
    chunkCharLimit: CHUNK_CHAR_LIMIT,
    outputShape: prefParsed ? 'object (pre-parsed)' : (finalOutputString?.length ? 'string' : 'empty'),
    usedStrictJsonRetry: !!retryOutput,
    validation: { valid: validation.valid, errors: validation.errors || [] },
    // Phase 3 echo fields. For predictions, toolMeta carries the RunForecast
    // meta object (algorithm, period, residualStd, scenarioApplied,
    // netMultiplier, closureCount). toolsCalled is normally ["RunForecast"].
    toolsCalled: toolsCalled,
    toolMeta: toolMeta,
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    elapsedMs: finishedAt - startedAt,
  }
  return {
    chartData: validation.normalized,
    svg,
    rawData,
    rawReadings,
    rawOutput: combinedOutput,
    textAnswer: finalAssistantText,
    conversationId: convId,
    turns,
    chartValidation: { valid: validation.valid, errors: validation.errors },
    runTrace,
  }
}


/**
 * Ensures the prediction chartData has "Upper Bound" and "Lower Bound" datasets.
 * If either is missing, synthesises it from the "Predicted" dataset using the
 * ±`pct` factor (matches the agent contract in setup/04-setupAITeams.mjs which
 * specifies predicted * 1.15 / predicted * 0.85).
 *
 * No-op when both bound datasets are already present or when there is no
 * Predicted dataset to derive from. Returns a new chartData object; the input
 * is not mutated.
 *
 * @param {Object|null|undefined} chartData
 * @param {number} [pct=0.15]
 * @returns {Object|null|undefined}
 */
export const ensureConfidenceBounds = (chartData, pct = 0.15) => {
  const datasets = chartData?.datasets
  if (!Array.isArray(datasets)) return chartData
  const hasUpper = datasets.some(d => /upper\s*bound/i.test(d?.label || ''))
  const hasLower = datasets.some(d => /lower\s*bound/i.test(d?.label || ''))
  if (hasUpper && hasLower) return chartData
  const predicted = datasets.find(d => /predicted/i.test(d?.label || ''))
  if (!predicted || !Array.isArray(predicted.data)) return chartData
  const scale = (factor) => predicted.data.map(v =>
    typeof v === 'number' ? Number((v * factor).toFixed(2)) : null
  )
  const extras = []
  if (!hasUpper) extras.push({ label: 'Upper Bound', data: scale(1 + pct) })
  if (!hasLower) extras.push({ label: 'Lower Bound', data: scale(1 - pct) })
  return { ...chartData, datasets: [...datasets, ...extras] }
}

/**
 * Sends an existing widget's chartData to the Predictive team for forecasting.
 *
 * Hybrid v2 (MCP tools) flow with thresholded delivery:
 *
 *   - **Single-turn** (payload stringifies to < SINGLE_TURN_CHAR_LIMIT chars):
 *     Wraps `{ sourceChartData, horizon, scenario }` into one user message.
 *     The agent parses it, calls the RunForecast MCP tool, and returns a
 *     strict-JSON reply. Lower latency, simpler path; works for charts up
 *     to ~7-14 daily points.
 *
 *   - **Multi-turn** (payload exceeds threshold): Routes through
 *     `sendMultiTurnPrediction`, which splits the payload JSON across
 *     `[Data chunk i/N]` envelopes and triggers a single RunForecast call
 *     on the final turn. Required for any source chart large enough to
 *     exceed the AI Service's per-message cap (~200 words / ~300 tokens).
 *
 * Both paths return the same shape; downstream callers do not need to
 * distinguish. The `ensureConfidenceBounds` safety net runs after either
 * path even though RunForecast always emits the four datasets (Historical
 * / Predicted / Upper Bound / Lower Bound).
 *
 * @param {Object} widget - Existing widget with `.chartData`
 * @param {{ horizon?: number, tariff?: number, context?: Object, onProgress?: Function }} config
 * @returns {Promise<{ chartData: Object|null, svg: string|null, rawData: string|null, rawReadings: string|null, rawOutput: string, textAnswer: string, conversationId: string|null, error?: string }>}
 */
export const requestPredictionFromWidget = async (widget, config = {}) => {
  // Phase 2 runTrace: dispatcher-level capture wraps the inner call's trace
  // with the threshold decision (single-turn vs multi-turn), payload size,
  // horizon, and scenario. The inner runTrace already carries team / output
  // shape / validation / retry / elapsed; we merge them at the end so the
  // Widget History panel sees a single flattened object.
  const dispatcherStartedAt = Date.now()
  const horizon = config.horizon ?? 30
  const tariff = config.tariff ?? null

  if (!widget?.chartData) {
    return { chartData: null, svg: null, rawData: null, rawReadings: null, rawOutput: '', textAnswer: '', conversationId: null, error: 'Widget has no chart data to predict from.' }
  }

  // Build the structured scenario object that the agent forwards to RunForecast.
  const ctx = buildContextClause(config.context)
  const scenario = { ...ctx.structured }
  if (tariff != null && isElectricityChart(widget.chartData)) scenario.tariff = tariff

  // Normalize the source chart so it always contains plain JS numbers
  // before we serialize it into the agent prompt. Persisted widgets carry
  // either stringified values (new save path) OR Decimal128 wrappers
  // (legacy save path) — the Predictive agent's RunForecast tool checks
  // `typeof v === 'number'` on the historical series, so neither shape
  // would pass through cleanly. Normalising here is the single chokepoint
  // that guarantees the agent ever sees plain numbers regardless of how
  // the source widget was persisted.
  // Reduce a multi-line source chart to the single series the user picked
  // (config.seriesIndex). Isolate BEFORE normalizing so the index lines up
  // with the dataset order the dialog showed the user. Single-series charts
  // pass through unchanged.
  const isolatedSourceChart = isolateForecastSeries(widget.chartData, config.seriesIndex)
  const normalizedSourceChart = normalizeChartData(isolatedSourceChart) || isolatedSourceChart

  const payload = {
    sourceChartData: normalizedSourceChart,
    horizon: horizon,
    scenario: scenario,
  }
  const narrativeBlock = ctx.narrative ? `\n\nScenario context (for explanation): ${ctx.narrative}` : ''

  // The instruction is the same for both paths and never carries the
  // payload JSON inline. Single-turn appends the JSON; multi-turn delivers
  // it as `[Data chunk i/N]` fragments after the instruction lands.
  const instruction = `[Context: Prediction] Forecast the next ${horizon} days.${narrativeBlock}`

  // Threshold dispatcher: stringify once, branch on size. The full
  // single-turn message would be `instruction + "\n\n" + payloadJson`, so
  // we measure that to decide. Anything within budget takes the fast
  // single-turn path; anything over routes to the chunked multi-turn path.
  const payloadJson = JSON.stringify(payload)
  const singleTurnMessageLength = instruction.length + 2 + payloadJson.length
  const useMultiTurn = singleTurnMessageLength > SINGLE_TURN_CHAR_LIMIT
  const projectedChunkCount = useMultiTurn
    ? Math.ceil(payloadJson.length / CHUNK_CHAR_LIMIT)
    : 1

  // Diagnostic: makes the dispatcher decision visible in DevTools. If the
  // "200-words / 300 tokens" rejection ever resurfaces, this log tells you
  // immediately whether the dispatcher chose single-turn for a payload it
  // should have chunked, or whether the multi-turn delivery itself failed
  // somewhere downstream.
  try {
    console.log('[widgetChartService] requestPredictionFromWidget dispatch', {
      horizon,
      sourceLabels: Array.isArray(widget?.chartData?.labels) ? widget.chartData.labels.length : null,
      payloadJsonLength: payloadJson.length,
      singleTurnMessageLength,
      singleTurnLimit: SINGLE_TURN_CHAR_LIMIT,
      chunkCharLimit: CHUNK_CHAR_LIMIT,
      path: useMultiTurn ? 'multi-turn' : 'single-turn',
      projectedChunkCount,
    })
  } catch { /* never let logging break the user flow */ }

  let result
  if (useMultiTurn) {
    const chunks = buildPredictionPayloadChunks(payload)
    result = await sendMultiTurnPrediction(instruction, chunks, CHART_TEAM_PREDICTIVE, config.onProgress)
  } else {
    if (typeof config.onProgress === 'function') {
      config.onProgress({ step: 1, totalSteps: 1, status: 'Calling RunForecast...', text: '', turn: null })
    }
    const message = `${instruction}\n\n${payloadJson}`
    result = await requestChartFromPrompt(message, undefined, CHART_TEAM_PREDICTIVE)
  }

  // Predictive widgets must be lines with at least 3 numeric points.
  // The inner path validates with minPoints=3 but does not enforce
  // type==='line', so we re-validate with the stricter rule here. Applied
  // uniformly across both single-turn and multi-turn results.
  if (result?.chartData && (!result.chartValidation || result.chartValidation.valid !== false)) {
    const predictionValidation = validateChartData(result.chartData, { requireLine: true, minPoints: 3 })
    result.chartData = predictionValidation.normalized
    result.chartValidation = { valid: predictionValidation.valid, errors: predictionValidation.errors }
  }

  // Safety net: RunForecast always emits Upper/Lower Bound datasets, but if
  // a future RunForecast variant or a fallback path returns a chart without
  // them, synthesise them from Predicted so the widget always renders bounds.
  if (result?.chartData && result?.chartValidation?.valid !== false) {
    result.chartData = ensureConfidenceBounds(result.chartData, 0.15)
  }

  // Merge dispatcher-level trace into whatever the inner call captured. We
  // keep team / output shape / validation / retry / elapsed from the inner
  // trace (they describe the actual AISvc round-trip) and overlay the
  // dispatcher decision and scenario inputs so the Widget History panel
  // can show a single flattened view. The dispatcher's own elapsedMs is
  // wall-clock from the moment the user hit Predict — it strictly
  // includes the inner elapsedMs plus the threshold logic and
  // payload-stringify work, so it is the right number to display.
  if (result) {
    const dispatcherFinishedAt = Date.now()
    const dispatcherScenario = {
      netMultiplier: scenario.netMultiplier,
      ...(scenario.closurePeriodsText ? { closurePeriodsText: scenario.closurePeriodsText } : {}),
      ...(scenario.tariff != null ? { tariff: scenario.tariff } : {}),
    }
    result.runTrace = {
      // Inner trace fields (team / output shape / validation / retry / chunk count) come first.
      ...(result.runTrace || {}),
      // Dispatcher decision and scenario.
      path: useMultiTurn ? 'multi-turn' : 'single-turn',
      payloadJsonLength: payloadJson.length,
      singleTurnLimit: SINGLE_TURN_CHAR_LIMIT,
      chunkCharLimit: CHUNK_CHAR_LIMIT,
      projectedChunkCount,
      horizon,
      scenario: dispatcherScenario,
      // Dispatcher wall-clock supersedes the inner timing for the visible
      // "Total time" so the user sees end-to-end from Predict-click to result.
      startedAt: new Date(dispatcherStartedAt).toISOString(),
      finishedAt: new Date(dispatcherFinishedAt).toISOString(),
      elapsedMs: dispatcherFinishedAt - dispatcherStartedAt,
    }
  }

  if (typeof config.onProgress === 'function') {
    // Multi-turn fires its own per-step onProgress callbacks; here we only
    // emit a final terminal status. Single-turn already received its
    // start-of-call notification above, so this is the matching done/error.
    if (useMultiTurn) {
      // Final notify already happens inside sendMultiTurnPrediction via
      // the totalSteps step; re-emit so callers that key off `status` see
      // a terminal "Done" or "Error" regardless of path.
      config.onProgress({ step: result?.turns?.length || 1, totalSteps: result?.turns?.length || 1, status: result?.error ? 'Error' : 'Done', text: result?.textAnswer || '', turn: null })
    } else {
      config.onProgress({ step: 1, totalSteps: 1, status: result?.error ? 'Error' : 'Done', text: result?.textAnswer || '', turn: null })
    }
  }
  return result
}
