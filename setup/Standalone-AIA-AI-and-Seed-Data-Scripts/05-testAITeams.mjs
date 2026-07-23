/*
 * 05-testAITeams.mjs
 *
 * Test scripts for verifying AI agents and teams are working correctly.
 * Run individual functions via the Twinit IDE to test each team.
 *
 * Includes tests for AI Chat teams (Telemetry, General, Raw Data)
 * and the AI Dashboard Chart Widget Team.
 *
 * Prerequisites:
 *   - 01-seedBMSData, 02-seedGeneralData, 03-schemaDefinitions already run
 *   - 04-setupAITeams already run (creates all agents, teams, and knowledge base)
 *   - OpenAI API key uploaded to the project
 *
 */

async function getTeamByName(libraries, ctx, teamName) {
  const { IafAISvc } = libraries.PlatformApi
  const teams = await IafAISvc.getTeams({}, ctx)
  return (teams._list || []).find(function (t) { return t._name === teamName })
}

function getConversationOutput(result) {
  return (result && (result._output || result.output)) || ''
}

function parseStrictJsonOutput(output) {
  if (!output || typeof output !== 'string') {
    return { passed: false, error: 'No string output returned from agent.', rawOutput: output }
  }

  var trimmed = output.trim()
  if (!trimmed) {
    return { passed: false, error: 'Agent output was empty.', rawOutput: output }
  }

  try {
    var parsed = JSON.parse(trimmed)
    if (!parsed || typeof parsed !== 'object' || !('_chartData' in parsed)) {
      return { passed: false, error: 'Strict JSON parsed, but _chartData was missing.', parsed: parsed, rawOutput: output }
    }
    if (typeof parsed.explanation !== 'string') {
      return { passed: false, error: 'Strict JSON parsed, but explanation was not a string.', parsed: parsed, rawOutput: output }
    }
    return { passed: true, parsed: parsed, rawOutput: output }
  } catch (err) {
    return { passed: false, error: 'Agent output was not valid strict JSON: ' + (err.message || err), rawOutput: output }
  }
}

function summarizeChartAssertions(parsed, expectedType) {
  var chart = parsed && parsed._chartData
  var labels = chart && Array.isArray(chart.labels) ? chart.labels : []
  var datasets = chart && Array.isArray(chart.datasets) ? chart.datasets : []
  var labelsAlignToData = datasets.every(function (ds) {
    return Array.isArray(ds.data) && ds.data.length === labels.length
  })
  var dataHasOnlyNumbersOrNull = datasets.every(function (ds) {
    return Array.isArray(ds.data) && ds.data.every(function (v) {
      return v === null || (typeof v === 'number' && isFinite(v))
    })
  })

  return {
    hasChartData: !!chart,
    chartType: chart && chart.type,
    expectedType: expectedType,
    typeMatches: expectedType ? chart && chart.type === expectedType : true,
    labelCount: labels.length,
    datasetCount: datasets.length,
    labelsAlignToData: labelsAlignToData,
    dataHasOnlyNumbersOrNull: dataHasOnlyNumbersOrNull,
  }
}

async function runStrictJsonAgentTest(libraries, ctx, teamName, message, expectedType) {
  const { IafAISvc } = libraries.PlatformApi
  var team = await getTeamByName(libraries, ctx, teamName)
  if (!team) {
    return { passed: false, error: teamName + ' team not found. Run setupAITeams setupAll first.' }
  }

  var result = await IafAISvc.createConversation({
    _input: { message: message },
    _teamId: team._id,
  }, ctx)

  var output = getConversationOutput(result)
  var strict = parseStrictJsonOutput(output)
  var chartAssertions = strict.passed ? summarizeChartAssertions(strict.parsed, expectedType) : {}
  var passed = strict.passed &&
    chartAssertions.hasChartData &&
    chartAssertions.typeMatches &&
    chartAssertions.labelsAlignToData &&
    chartAssertions.dataHasOnlyNumbersOrNull

  return {
    passed: passed,
    teamName: team._name,
    conversationId: result._id,
    strictJson: strict.passed,
    strictJsonError: strict.error || null,
    explanation: strict.parsed && strict.parsed.explanation,
    assertions: chartAssertions,
    output: output,
  }
}

async function loadLocalChartToolsScripts(libraries) {
  if (libraries && libraries.chartToolsScripts) return libraries.chartToolsScripts
  if (libraries && libraries.ChartToolsScripts) return libraries.ChartToolsScripts
  var mod = await import('./07-chartToolsScripts.mjs')
  return mod.default || mod.chartToolsScripts || mod
}

function syntheticSourceChartData(values, startDate) {
  var base = new Date(startDate || '2026-03-01T00:00:00Z')
  var labels = values.map(function (_, idx) {
    var d = new Date(base.getTime() + idx * 86400000)
    return d.toISOString().slice(0, 10)
  })
  return {
    type: 'line',
    title: 'Synthetic Historical Series',
    xLabel: 'Date',
    yLabel: 'Value',
    labels: labels,
    datasets: [{ label: 'Historical', data: values }],
  }
}

function assertToolResult(name, result, expectedOk) {
  var ok = !!(result && result.ok)
  return {
    name: name,
    passed: ok === expectedOk,
    expectedOk: expectedOk,
    ok: ok,
    error: result && result.error,
    result: result,
  }
}

let testAITeams = {

  async testTelemetryTeam(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const telTeam = (teams._list || []).find(
      t => t._name === 'Telemetry Assistant'
    )

    if (!telTeam) {
      return { error: 'Telemetry Assistant team not found. Run setupAITeams first.' }
    }

    const result = await IafAISvc.createConversation({
      _input: { message: 'How many sensors are tracking CO2 in Meeting Room 1?' },
      _teamId: telTeam._id,
    }, ctx)

    return {
      teamId: telTeam._id,
      teamName: telTeam._name,
      conversationId: result._id,
      output: result.output,
    }
  },

  async testTelemetryReadings(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const telTeam = (teams._list || []).find(
      t => t._name === 'Telemetry Assistant'
    )

    if (!telTeam) {
      return { error: 'Telemetry Assistant team not found. Run setupAITeams first.' }
    }

    const result = await IafAISvc.createConversation({
      _input: { message: 'Show me the temperature readings for Meeting Room 1 over the last 7 days' },
      _teamId: telTeam._id,
    }, ctx)

    return {
      teamId: telTeam._id,
      teamName: telTeam._name,
      conversationId: result._id,
      output: result.output,
    }
  },

  async testTelemetryStructure(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const telTeam = (teams._list || []).find(
      t => t._name === 'Telemetry Assistant'
    )

    if (!telTeam) {
      return { error: 'Telemetry Assistant team not found. Run setupAITeams first.' }
    }

    const result = await IafAISvc.createConversation({
      _input: { message: 'Describe the structure of the BMS system. How many systems, components, and sensors are there?' },
      _teamId: telTeam._id,
    }, ctx)

    return {
      teamId: telTeam._id,
      teamName: telTeam._name,
      conversationId: result._id,
      output: result.output,
    }
  },

  async testGeneralTeam(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const genTeam = (teams._list || []).find(
      t => t._name === 'General Assistant'
    )

    if (!genTeam) {
      return { error: 'General Assistant team not found. Run setupAITeams first.' }
    }

    const result = await IafAISvc.createConversation({
      _input: { message: 'Show me all assets with a Warning status' },
      _teamId: genTeam._id,
    }, ctx)

    return {
      teamId: genTeam._id,
      teamName: genTeam._name,
      conversationId: result._id,
      output: result.output,
    }
  },

  async testGeneralMaintenance(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const genTeam = (teams._list || []).find(
      t => t._name === 'General Assistant'
    )

    if (!genTeam) {
      return { error: 'General Assistant team not found. Run setupAITeams first.' }
    }

    const result = await IafAISvc.createConversation({
      _input: { message: 'What maintenance tasks are overdue? List them with their priority and assignee.' },
      _teamId: genTeam._id,
    }, ctx)

    return {
      teamId: genTeam._id,
      teamName: genTeam._name,
      conversationId: result._id,
      output: result.output,
    }
  },

  async testFollowUp(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    const teams = await IafAISvc.getTeams({}, ctx)
    const genTeam = (teams._list || []).find(
      t => t._name === 'General Assistant'
    )

    if (!genTeam) {
      return { error: 'General Assistant team not found. Run setupAITeams first.' }
    }

    const first = await IafAISvc.createConversation({
      _input: { message: 'How many assets are on Floor 1?' },
      _teamId: genTeam._id,
    }, ctx)

    const followUp = await IafAISvc.createConversation({
      _id: first._id,
      _input: { message: 'Which of those have a Warning status?' },
      _teamId: genTeam._id,
    }, ctx)

    return {
      teamName: genTeam._name,
      conversationId: first._id,
      firstResponse: first.output,
      followUpResponse: followUp.output,
    }
  },

  async listConversations(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    const conversations = await IafAISvc.getConversations({}, ctx, { _pageSize: 20 })
    return conversations
  },

  async getConversationDetail(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var convId = input.conversationId || 'd5899158-53e8-4932-a123-2737019652e8'
    var conversation = await IafAISvc.getConversation(convId, ctx)
    return conversation
  },

  async testTelemetryTeamFull(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    var teams = await IafAISvc.getTeams({}, ctx)
    var telTeam = (teams._list || []).find(
      function (t) { return t._name === 'Telemetry Assistant' }
    )

    if (!telTeam) {
      return { error: 'Telemetry Assistant team not found.' }
    }

    var result = await IafAISvc.createConversation({
      _input: { message: 'How many sensors are tracking CO2 in Meeting Room 1?' },
      _teamId: telTeam._id,
    }, ctx)

    return {
      teamName: telTeam._name,
      conversationId: result._id,
      fullResult: JSON.stringify(result),
    }
  },

  async testTelemetryChart(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    var teams = await IafAISvc.getTeams({}, ctx)
    var telTeam = (teams._list || []).find(
      function (t) { return t._name === 'Telemetry Assistant' }
    )

    if (!telTeam) {
      return { error: 'Telemetry Assistant team not found.' }
    }

    var result = await IafAISvc.createConversation({
      _input: { message: 'Show me the temperature readings for Meeting Room 1 over the last 7 days as a chart' },
      _teamId: telTeam._id,
    }, ctx)

    return {
      teamName: telTeam._name,
      conversationId: result._id,
      output: result._output || result.output,
      hasChartData: JSON.stringify(result).indexOf('_chartData') > -1,
    }
  },

  async testRawDataTeam(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi

    var teams = await IafAISvc.getTeams({}, ctx)
    var rawTeam = (teams._list || []).find(
      function (t) { return t._name === 'Raw Data Assistant' }
    )

    if (!rawTeam) {
      return { error: 'Raw Data Assistant team not found. Run setupAITeams first.' }
    }

    var result = await IafAISvc.createConversation({
      _input: { message: 'Show me all CCTV cameras' },
      _teamId: rawTeam._id,
    }, ctx)

    return {
      teamName: rawTeam._name,
      conversationId: result._id,
      output: result._output || result.output,
    }
  },

  // ── MCP Tools v2 dashboard chart tests ───────────────────────────────

  async testChartTelemetryAgentStrictJson(input, libraries, ctx) {
    return await runStrictJsonAgentTest(
      libraries,
      ctx,
      'Chart Widget Team (Telemetry)',
      '[Context: Chart] Show CO2 levels for Meeting Room 1 over the last 7 days as a line chart.',
      'line'
    )
  },

  async testChartGeneralAgentStrictJson(input, libraries, ctx) {
    var result = await runStrictJsonAgentTest(
      libraries,
      ctx,
      'Chart Widget Team (General)',
      '[Context: Chart] Show me a bar chart of assets grouped by status.',
      'bar'
    )
    if (result.passed && result.assertions) {
      var values = result.assertions.hasChartData && result.strictJson
        ? JSON.parse(result.output.trim())._chartData.datasets[0].data
        : []
      result.assertions.singleDataset = result.assertions.datasetCount === 1
      result.assertions.noNegativeValues = values.every(function (v) { return v === null || v >= 0 })
      result.passed = result.passed && result.assertions.singleDataset && result.assertions.noNegativeValues
    }
    return result
  },

  async testChartSkySparkAgentStrictJson(input, libraries, ctx) {
    return await runStrictJsonAgentTest(
      libraries,
      ctx,
      'Chart Widget Team (SkySpark)',
      '[Context: Chart] Show a SkySpark temperature trend for the last 14 days as a line chart.',
      'line'
    )
  },

  async testPredictiveAgentSingleTurn(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var team = await getTeamByName(libraries, ctx, 'Chart Widget Team (Predictive)')
    if (!team) {
      return { passed: false, error: 'Predictive team not found. Run setupAITeams setupAll first.' }
    }

    var sourceChartData = syntheticSourceChartData([100, 103, 106, 109, 112, 115, 118, 121, 124, 127], '2026-03-01T00:00:00Z')
    var payload = {
      sourceChartData: sourceChartData,
      horizon: 7,
      scenario: { netMultiplier: 1.0 },
      algorithm: 'linear',
    }
    var result = await IafAISvc.createConversation({
      _input: { message: '[Context: Prediction] Forecast the next 7 days.\n\n' + JSON.stringify(payload) },
      _teamId: team._id,
    }, ctx)

    var output = getConversationOutput(result)
    var strict = parseStrictJsonOutput(output)
    var chart = strict.passed ? strict.parsed._chartData : null
    var datasets = chart && Array.isArray(chart.datasets) ? chart.datasets : []
    var labels = chart && Array.isArray(chart.labels) ? chart.labels : []
    var datasetLabels = datasets.map(function (ds) { return ds.label })
    var labelsAlignToData = datasets.every(function (ds) { return Array.isArray(ds.data) && ds.data.length === labels.length })
    var passed = strict.passed &&
      chart &&
      chart.isPrediction === true &&
      typeof chart.predictionStartIndex === 'number' &&
      datasets.length === 4 &&
      labelsAlignToData &&
      datasetLabels.indexOf('Historical') > -1 &&
      datasetLabels.indexOf('Predicted') > -1 &&
      datasetLabels.indexOf('Upper Bound') > -1 &&
      datasetLabels.indexOf('Lower Bound') > -1

    return {
      passed: passed,
      teamName: team._name,
      conversationId: result._id,
      strictJson: strict.passed,
      strictJsonError: strict.error || null,
      explanation: strict.parsed && strict.parsed.explanation,
      assertions: {
        isPrediction: chart && chart.isPrediction === true,
        predictionStartIndex: chart && chart.predictionStartIndex,
        datasetCount: datasets.length,
        datasetLabels: datasetLabels,
        labelCount: labels.length,
        labelsAlignToData: labelsAlignToData,
      },
      output: output,
    }
  },

  // Exercises the multi-turn chunked-delivery path of the predictive agent.
  // The dashboard frontend routes large source charts through this same
  // contract: turn 1 carries instruction + delivery contract, turns 2..N
  // carry payload-JSON fragments, the trigger turn fires the RunForecast
  // call. We replicate that flow here against a deliberately oversized
  // source chart (180 daily points with float values) so the test fails
  // loudly if the agent ever regresses on chunk acknowledgement, payload
  // reconstruction, or strict-JSON output on the trigger turn.
  async testPredictiveAgentMultiTurn(input, libraries, ctx) {
    const { IafAISvc } = libraries.PlatformApi
    var team = await getTeamByName(libraries, ctx, 'Chart Widget Team (Predictive)')
    if (!team) {
      return { passed: false, error: 'Predictive team not found. Run setupAITeams setupAll first.' }
    }

    // 180 daily points of float values forces a multi-chunk payload. The
    // pseudo-seasonal shape (sine + linear trend) gives Holt-Winters a
    // signal to lock onto, so a successful end-to-end run also exercises
    // the auto-selection branch of RunForecast.
    var values = []
    for (var i = 0; i < 180; i++) {
      var trend = 100 + i * 0.5
      var seasonal = 15 * Math.sin((2 * Math.PI * i) / 7)
      values.push(Number((trend + seasonal).toFixed(2)))
    }
    var sourceChartData = syntheticSourceChartData(values, '2026-01-01T00:00:00Z')

    var payload = {
      sourceChartData: sourceChartData,
      horizon: 30,
      scenario: { netMultiplier: 1.0 },
      algorithm: 'auto',
    }

    var payloadJson = JSON.stringify(payload)
    var instruction = '[Context: Prediction] Forecast the next 30 days.'

    // Mirror the frontend's splitIntoChunks: prefer `},` then `],` then
    // bare `,` then whitespace, with a per-chunk budget of 800 chars.
    function splitChunks(text, maxChars) {
      if (text.length <= maxChars) return [text]
      var chunks = []
      var start = 0
      while (start < text.length) {
        var end = Math.min(start + maxChars, text.length)
        if (end < text.length) {
          var window = text.slice(start, end)
          var closeObj = window.lastIndexOf('},')
          var closeArr = window.lastIndexOf('],')
          var closePair = Math.max(closeObj, closeArr)
          if (closePair > 0) {
            end = start + closePair + 2
          } else {
            var breakAt = text.lastIndexOf(',', end)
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

    var dataChunks = splitChunks(payloadJson, 800)
    var totalChunks = dataChunks.length

    if (totalChunks < 2) {
      return {
        passed: false,
        error: 'Synthetic payload did not produce multiple chunks; the test is no longer exercising the multi-turn path. Increase point count or value precision.',
        payloadLength: payloadJson.length,
        totalChunks: totalChunks,
      }
    }

    var turnLog = []
    var firstMsg = instruction + '\n\nThe prediction payload JSON will follow in the next ' + totalChunks + ' message(s) as fragments. Each fragment is tagged "[Data chunk i/N — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]". Concatenate every chunk\'s body verbatim — do NOT parse individual chunks as JSON. Do NOT call RunForecast yet and do NOT emit _chartData. While chunks are arriving, acknowledge each one briefly (e.g. "Received chunk i/N"). After the final trigger "Generate the prediction chart now", reconstruct the full JSON object of shape { sourceChartData, horizon, scenario? }, call RunForecast with sourceChartData, horizon, and scenario as arguments, and return the strict-JSON envelope { "_chartData": <RunForecast.chartData>, "explanation": "<2-4 sentences>" }.'

    var firstResp = await IafAISvc.createConversation({
      _input: { message: firstMsg },
      _teamId: team._id,
    }, ctx)

    var convId = firstResp && firstResp._id
    if (!convId) {
      return { passed: false, error: 'No conversation ID returned from instruction turn.', firstResp: firstResp }
    }
    turnLog.push({ turn: 0, role: 'assistant', _id: firstResp._id, outputType: typeof firstResp._output, hasOutput: !!firstResp._output })

    // Per-chunk POST with stable-convId assertion. A chunk that lands in
    // a new conversation means the agent or platform dropped the original
    // context — abort and surface that clearly.
    var convIdDrift = null
    var chunkAckEmpty = []
    for (var c = 0; c < totalChunks; c++) {
      var chunkMsg = '[Data chunk ' + (c + 1) + '/' + totalChunks + ' — prediction payload JSON fragment, concatenate all chunks verbatim to reconstruct]\n' + dataChunks[c]
      var chunkResp = await IafAISvc.createConversation({
        _input: { message: chunkMsg },
        _teamId: team._id,
        _id: convId,
      }, ctx)
      if (chunkResp && chunkResp._id && chunkResp._id !== convId) {
        convIdDrift = { atChunk: c + 1, newId: chunkResp._id }
        break
      }
      if (!chunkResp || chunkResp._output === undefined || chunkResp._output === null || chunkResp._output === '') {
        chunkAckEmpty.push(c + 1)
      }
      turnLog.push({ turn: c + 1, role: 'assistant', _id: chunkResp && chunkResp._id, outputType: typeof (chunkResp && chunkResp._output), hasOutput: !!(chunkResp && chunkResp._output) })
    }

    if (convIdDrift) {
      return {
        passed: false,
        error: 'Conversation id drift at chunk ' + convIdDrift.atChunk + '; new id ' + convIdDrift.newId + ' (expected ' + convId + ').',
        convId: convId,
        drift: convIdDrift,
        turnLog: turnLog,
      }
    }

    // Trigger turn: this is the one whose reply MUST be strict JSON.
    var triggerResp = await IafAISvc.createConversation({
      _input: { message: 'All historical data sent. Generate the prediction chart now.' },
      _teamId: team._id,
      _id: convId,
    }, ctx)
    turnLog.push({ turn: totalChunks + 1, role: 'assistant', _id: triggerResp && triggerResp._id, outputType: typeof (triggerResp && triggerResp._output), hasOutput: !!(triggerResp && triggerResp._output), trigger: true })

    // Dual-shape output handling: the AI Service may return either a JSON
    // string or a pre-parsed object on strict-JSON agents.
    var rawOutput = triggerResp && triggerResp._output
    var output = ''
    var parsed = null
    if (rawOutput && typeof rawOutput === 'object') {
      parsed = rawOutput
      try { output = JSON.stringify(rawOutput) } catch (_e) { output = '' }
    } else if (typeof rawOutput === 'string') {
      output = rawOutput
    }

    var strict
    if (parsed && '_chartData' in parsed) {
      strict = { passed: true, parsed: parsed, rawOutput: output }
    } else {
      strict = parseStrictJsonOutput(output)
    }
    var chart = strict.passed ? strict.parsed._chartData : null
    var datasets = chart && Array.isArray(chart.datasets) ? chart.datasets : []
    var labels = chart && Array.isArray(chart.labels) ? chart.labels : []
    var datasetLabels = datasets.map(function (ds) { return ds.label })
    var labelsAlignToData = datasets.every(function (ds) { return Array.isArray(ds.data) && ds.data.length === labels.length })

    var passed = strict.passed &&
      chart &&
      chart.isPrediction === true &&
      typeof chart.predictionStartIndex === 'number' &&
      datasets.length === 4 &&
      labelsAlignToData &&
      datasetLabels.indexOf('Historical') > -1 &&
      datasetLabels.indexOf('Predicted') > -1 &&
      datasetLabels.indexOf('Upper Bound') > -1 &&
      datasetLabels.indexOf('Lower Bound') > -1

    return {
      passed: passed,
      teamName: team._name,
      conversationId: convId,
      payloadLength: payloadJson.length,
      totalChunks: totalChunks,
      chunkAckEmpty: chunkAckEmpty,
      strictJson: strict.passed,
      strictJsonError: strict.error || null,
      explanation: strict.parsed && strict.parsed.explanation,
      assertions: {
        isPrediction: chart && chart.isPrediction === true,
        predictionStartIndex: chart && chart.predictionStartIndex,
        datasetCount: datasets.length,
        datasetLabels: datasetLabels,
        labelCount: labels.length,
        labelsAlignToData: labelsAlignToData,
      },
      turnLog: turnLog,
      triggerOutput: output,
    }
  },

  async testBuildChartSpecValidation(input, libraries, ctx) {
    var tools = await loadLocalChartToolsScripts(libraries)
    var cases = []
    cases.push(assertToolResult('valid line chart', await tools.buildChartSpec({
      type: 'line',
      title: 'Valid Chart',
      labels: ['A', 'B', 'C'],
      datasets: [{ label: 'Series', data: [1, 2, 3] }],
    }, libraries, ctx), true))
    cases.push(assertToolResult('length mismatch', await tools.buildChartSpec({
      type: 'line',
      title: 'Bad Lengths',
      labels: ['A', 'B', 'C', 'D', 'E'],
      datasets: [{ label: 'Series', data: [1, 2, 3, 4] }],
    }, libraries, ctx), false))
    cases.push(assertToolResult('non numeric value', await tools.buildChartSpec({
      type: 'line',
      title: 'Bad Value',
      labels: ['A', 'B'],
      datasets: [{ label: 'Series', data: [1, '2'] }],
    }, libraries, ctx), false))
    cases.push(assertToolResult('unknown chart type', await tools.buildChartSpec({
      type: 'bubble',
      title: 'Unknown Type',
      labels: ['A'],
      datasets: [{ label: 'Series', data: [1] }],
    }, libraries, ctx), false))
    cases.push(assertToolResult('empty labels', await tools.buildChartSpec({
      type: 'bar',
      title: 'Empty Labels',
      labels: [],
      datasets: [{ label: 'Series', data: [] }],
    }, libraries, ctx), false))

    return {
      passed: cases.every(function (c) { return c.passed }),
      cases: cases,
    }
  },

  // testSeedDataInvariants
  //
  // Minimal post-seed integrity check for the deterministic generator in
  // 01-seedBMSData.mjs plus the windowed read query / Date.now() clamp
  // in 07-chartToolsScripts.mjs. Two fetches cover five invariants:
  //
  //   1. Physical bounds — every hourly reading falls inside PHYS_BOUNDS
  //      for its measurement type (temperature 16-30, co2 400-1500,
  //      humidity 25-75, pressure 12-18, electricity 0-160).
  //   2. Freshness — every known sensor has at least one non-null hourly
  //      reading in the last 2 days (so "last 7 days" / "last 30 days"
  //      charts will not come back empty as the seed ages).
  //   3. Read clamp — no row with `_ts` strictly greater than `now()`
  //      surfaces through the chart tool (the forward runway must be
  //      revealed only as real time reaches it).
  //   4. Known sensor coverage — every sourceId the seed registers comes
  //      back when we don't pass a sensorIds filter.
  //   5. Electricity invariant — for each day in the last 14 days,
  //      EM-MAIN-01 (daily_sum) is greater than or equal to
  //      EM-NW-01 + EM-SW-01 (daily_sum). This is guaranteed by the
  //      sub-meter-first / main = subs + central derivation in the
  //      generator, so any failure here points at a regression in 01.
  //
  // Run AFTER `seedBMSData.runAll` (and `seedSchemas.runAll`) in a dev
  // workspace. Pass input.daysForInvariant to widen the invariant window.
  async testSeedDataInvariants(input, libraries, ctx) {
    var tools = await loadLocalChartToolsScripts(libraries)
    var errors = []
    var daysForInvariant = (input && input.daysForInvariant) || 14

    var SENSOR_TYPES = {
      'TS-NW-MR1':  'temperature', 'TS-SW-MR2':  'temperature',
      'TS-C-LOBBY': 'temperature', 'TS-C-SERVER': 'temperature',
      'CO2-NW-MR1': 'co2',         'CO2-SW-MR2':  'co2',
      'HUM-SW-OF1': 'humidity',
      'PS-C-01':    'pressure',
      'EM-MAIN-01': 'electricity', 'EM-NW-01':    'electricity', 'EM-SW-01': 'electricity',
    }
    var PHYS_BOUNDS = {
      temperature: { min: 16,  max: 30 },
      co2:         { min: 400, max: 1500 },
      humidity:    { min: 25,  max: 75 },
      pressure:    { min: 12,  max: 18 },
      electricity: { min: 0,   max: 160 },
    }

    // Fetch 1 — hourly readings across all sensors for the last 2 days.
    // Hourly aggregation reveals each individual reading so the bounds
    // check sees actual values (not aggregates that could hide an
    // outlier). 2 days x 24 hours x 11 sensors = ~530 rows; tiny.
    var hourlyResp = await tools.getTelemetrySeriesForChart({
      days: 2,
      aggregation: 'hourly',
    }, libraries, ctx)

    var hourlySummary = { boundsBreaks: 0, emptySensors: [], futureLabels: [], missingKnownIds: [] }
    if (!hourlyResp || !hourlyResp.ok) {
      errors.push('Hourly series fetch failed: ' + (hourlyResp && hourlyResp.error))
    } else {
      var series = hourlyResp.data.series || []
      var labels = hourlyResp.data.labels || []
      var presentIds = {}

      // 1. Bounds + 2. freshness per sensor.
      for (var s = 0; s < series.length; s++) {
        var sr = series[s]
        presentIds[sr.id] = true
        var type = SENSOR_TYPES[sr.id]
        var b = type && PHYS_BOUNDS[type]
        var nonNull = 0
        for (var i = 0; i < sr.data.length; i++) {
          var v = sr.data[i]
          if (v == null) continue
          nonNull += 1
          if (b && (v < b.min || v > b.max)) {
            hourlySummary.boundsBreaks += 1
            if (hourlySummary.boundsBreaks <= 5) {
              errors.push('Bounds break: ' + sr.id + ' (' + type + ') = ' + v + ' at ' + labels[i] + ' (expected ' + b.min + '..' + b.max + ')')
            }
          }
        }
        if (nonNull === 0) hourlySummary.emptySensors.push(sr.id)
      }
      if (hourlySummary.emptySensors.length > 0) {
        errors.push('Empty last-2-days hourly series for: ' + hourlySummary.emptySensors.join(', '))
      }
      if (hourlySummary.boundsBreaks > 5) {
        errors.push('... and ' + (hourlySummary.boundsBreaks - 5) + ' more bounds breaks (truncated)')
      }

      // 3. Read clamp — no future hour labels.
      var nowIso = new Date().toISOString().slice(0, 13) // "YYYY-MM-DDTHH"
      for (var li = 0; li < labels.length; li++) {
        var lbl = String(labels[li] || '')
        // Bucket keys are "YYYY-MM-DDTHH:00:00Z"; strip the suffix and compare.
        if (lbl.slice(0, 13) > nowIso) hourlySummary.futureLabels.push(lbl)
      }
      if (hourlySummary.futureLabels.length > 0) {
        errors.push('Future-dated labels surfaced (read clamp failure): ' + hourlySummary.futureLabels.slice(0, 3).join(', ') + (hourlySummary.futureLabels.length > 3 ? ' ...' : ''))
      }

      // 4. Known sensor coverage.
      var knownIds = Object.keys(SENSOR_TYPES)
      for (var k = 0; k < knownIds.length; k++) {
        if (!presentIds[knownIds[k]]) hourlySummary.missingKnownIds.push(knownIds[k])
      }
      if (hourlySummary.missingKnownIds.length > 0) {
        errors.push('Known sensor IDs missing from all-sensor response: ' + hourlySummary.missingKnownIds.join(', '))
      }
    }

    // Fetch 2 — daily_sum for the three electricity meters across the
    // invariant window. main_sum_d >= nw_sum_d + sw_sum_d must hold for
    // every day because the per-hour inequality is preserved by summing
    // hourly values. Any violation here means the generator regressed.
    var elecResp = await tools.getTelemetrySeriesForChart({
      sensorIds: ['EM-MAIN-01', 'EM-NW-01', 'EM-SW-01'],
      days: daysForInvariant,
      aggregation: 'daily_sum',
    }, libraries, ctx)

    var invariantSummary = { violations: [], daysChecked: 0 }
    if (!elecResp || !elecResp.ok) {
      errors.push('Electricity series fetch failed: ' + (elecResp && elecResp.error))
    } else {
      var byId = {}
      var elecSeries = elecResp.data.series || []
      for (var es = 0; es < elecSeries.length; es++) byId[elecSeries[es].id] = elecSeries[es]
      var main = byId['EM-MAIN-01']
      var nw   = byId['EM-NW-01']
      var sw   = byId['EM-SW-01']
      if (!main || !nw || !sw) {
        errors.push('One or more electricity meters missing from response: present=' + Object.keys(byId).join(','))
      } else {
        var elecLabels = elecResp.data.labels || []
        invariantSummary.daysChecked = elecLabels.length
        for (var d = 0; d < elecLabels.length; d++) {
          var m = main.data[d], n = nw.data[d], w = sw.data[d]
          if (m == null) continue
          var subs = (n || 0) + (w || 0)
          if (subs > 0 && m < subs) {
            invariantSummary.violations.push({ date: elecLabels[d], main: m, subs: Math.round(subs * 100) / 100 })
          }
        }
        if (invariantSummary.violations.length > 0) {
          errors.push('Electricity invariant violated on ' + invariantSummary.violations.length + ' day(s): ' + JSON.stringify(invariantSummary.violations.slice(0, 5)))
        }
      }
    }

    return {
      passed: errors.length === 0,
      errors: errors,
      hourly: {
        seriesCount: hourlyResp && hourlyResp.ok ? (hourlyResp.data.series || []).length : 0,
        labelCount:  hourlyResp && hourlyResp.ok ? (hourlyResp.data.labels  || []).length : 0,
        boundsBreaks: hourlySummary.boundsBreaks,
        emptySensors: hourlySummary.emptySensors,
        futureLabels: hourlySummary.futureLabels,
        missingKnownIds: hourlySummary.missingKnownIds,
      },
      invariant: {
        daysChecked: invariantSummary.daysChecked,
        violations: invariantSummary.violations,
      },
    }
  },

  async testRunForecastBranches(input, libraries, ctx) {
    var tools = await loadLocalChartToolsScripts(libraries)
    var cases = []

    var linear = await tools.runForecast({
      sourceChartData: syntheticSourceChartData([10, 12, 14, 16, 18, 20, 22, 24, 26, 28], '2026-03-01T00:00:00Z'),
      horizon: 7,
      algorithm: 'linear',
    }, libraries, ctx)
    var linearChart = linear && linear.ok && linear.data && linear.data.chartData
    var linearPredicted = linearChart && linearChart.datasets[1].data.slice(linearChart.predictionStartIndex)
    cases.push({
      name: 'linear branch',
      passed: !!(linear && linear.ok && linearPredicted && linearPredicted[linearPredicted.length - 1] > linearPredicted[0]),
      result: linear,
    })

    var smooth = await tools.runForecast({
      sourceChartData: syntheticSourceChartData([50, 52, 51, 54, 53, 56, 55, 57, 58, 57, 60, 59], '2026-04-01T00:00:00Z'),
      horizon: 14,
      algorithm: 'exponential_smoothing',
    }, libraries, ctx)
    var smoothChart = smooth && smooth.ok && smooth.data && smooth.data.chartData
    cases.push({
      name: 'exponential_smoothing branch',
      passed: !!(smooth && smooth.ok && smoothChart && smoothChart.datasets.length === 4 && smooth.data.meta.residualStd > 0),
      result: smooth,
    })

    var seasonalValues = []
    for (var i = 0; i < 28; i++) {
      seasonalValues.push(Number((100 + Math.sin((2 * Math.PI * i) / 7) * 12 + i * 0.2).toFixed(2)))
    }
    var seasonal = await tools.runForecast({
      sourceChartData: syntheticSourceChartData(seasonalValues, '2026-05-01T00:00:00Z'),
      horizon: 14,
      algorithm: 'holt_winters',
    }, libraries, ctx)
    var seasonalChart = seasonal && seasonal.ok && seasonal.data && seasonal.data.chartData
    var seasonalPredicted = seasonalChart && seasonalChart.datasets[1].data.slice(seasonalChart.predictionStartIndex)
    var preservesWeek = seasonalPredicted && Math.abs(seasonalPredicted[0] - seasonalPredicted[7]) < 8
    cases.push({
      name: 'holt_winters branch',
      passed: !!(seasonal && seasonal.ok && seasonal.data.meta.algorithm === 'holt_winters' && preservesWeek),
      result: seasonal,
    })

    var allBoundsOrdered = cases.every(function (c) {
      var chart = c.result && c.result.ok && c.result.data && c.result.data.chartData
      if (!chart) return false
      var predicted = chart.datasets[1].data
      var upper = chart.datasets[2].data
      var lower = chart.datasets[3].data
      return predicted.every(function (v, idx) {
        return v === null || (lower[idx] <= v && v <= upper[idx])
      })
    })

    return {
      passed: cases.every(function (c) { return c.passed }) && allBoundsOrdered,
      allBoundsOrdered: allBoundsOrdered,
      cases: cases,
    }
  },
}

export default testAITeams
