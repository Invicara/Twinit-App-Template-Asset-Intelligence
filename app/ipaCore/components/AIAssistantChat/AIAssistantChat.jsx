/*
 * AIAssistantChat.jsx
 *
 * Floating AI chat component rendered globally via index.jsx.
 * Provides a bubble launcher, expandable chat window, team selector,
 * conversation history sidebar, markdown-rendered responses, and
 * inline chart rendering via ChatChartRenderer.
 *
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import {
  Box, IconButton, Button, Typography, TextField, Drawer, List, ListItem,
  ListItemText, ListItemIcon, Divider, Menu, MenuItem, Radio,
  RadioGroup, FormControlLabel, InputAdornment, Fade, Slide, Tooltip,
  CircularProgress, Chip, Popover
} from '@mui/material'
import SmartToyIcon from '@mui/icons-material/SmartToy'
import CloseIcon from '@mui/icons-material/Close'
import MenuIcon from '@mui/icons-material/Menu'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import AddIcon from '@mui/icons-material/Add'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import ArrowForwardIosIcon from '@mui/icons-material/ArrowForwardIos'
import AddBoxOutlinedIcon from '@mui/icons-material/AddBoxOutlined'
import TuneIcon from '@mui/icons-material/Tune'
import SearchIcon from '@mui/icons-material/Search'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import CheckIcon from '@mui/icons-material/Check'
import StorageIcon from '@mui/icons-material/Storage'
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbOutlined'
import AutorenewIcon from '@mui/icons-material/Autorenew'
import ReactMarkdown from 'react-markdown'

import { IafProj } from '@dtplatform/platform-api'
import useAIService from './useAIService'
import ChatChartRenderer, { extractChartData, removeChartJson } from './ChatChartRenderer'
import { validateChartData } from '../../pageComponents/AiaDashboard/chartDataValidation'
import DataViewerModal from './DataViewerModal'
import './AIAssistantChat.scss'

// ── Suggested Prompts ─────────────────────────────────────────────────
// TEMPLATE NOTE: Each key maps to a team-name keyword matched in
// getPromptsForTeam(). Keep these in sync with whatever the seed scripts
// in setup/Standalone-AIA-AI-and-Seed-Data-Scripts/ actually produce.
//
// Telemetry Assistant  → bms_systems_coll, bms_components_coll,
//   bms_spaces_coll, bms_sensor_points_coll (seed BMS data, deterministic
//   generator with curated weekly/monthly anomalies and an always-true
//   "main meter exceeds sum of sub-meters" electricity invariant).
// General Assistant    → ai_demo_assets_coll, ai_demo_maintenance_coll
//   plus the BMS collections above.
// Raw Data Assistant   → any of the above, returned with every property.
// SkySpark Assistant   → bms_equip_coll, bms_points_coll (live SkySpark).
const SUGGESTED_PROMPTS = {
  telemetry: [
    'Show the CO2 trend in Meeting Room 2 over the last 30 days as a line chart',
    'Compare electricity usage on the main meter (EM-MAIN-01) and both sub-meters (EM-NW-01, EM-SW-01) over the last 14 days.',
    'Show the temperature pattern in the Server Room from sensor TS-C-SERVER over the last 21 days',
    "What's the average humidity in Open Office Floor 1 (HUM-SW-OF1) over the last 14 days, and when does it dip?",
  ],
  general: [
    'Show me all building assets grouped by status with counts',
    'Which maintenance work orders are overdue and who are they assigned to?',
    'How many assets are in the Plant Room and what categories do they belong to?',
  ],
  raw: [
    'Show me all CCTV cameras with every property listed',
    'List every BMS component in the North Wing HVAC system with full details',
    'Show all electricity meters with all their fields',
  ],
  skyspark: [
    'How many SkySpark sensor points are there and what types of equipment do they belong to?',
    'List sensor points related to chilled water equipment',
  ],
  default: [
    'How many sensors are tracking CO2 in Meeting Room 1?',
    'Show me overdue maintenance work orders sorted by priority',
    'Compare hourly electricity usage on EM-MAIN-01 against EM-NW-01 + EM-SW-01 over the last 7 days',
  ],
}

// ── Team Filtering ───────────────────────────────────────────────────
// HIDDEN_TEAM_NAMES: Teams listed here are internal / backend-only and
// will be hidden from the chat team selector AND their conversations
// will be excluded from the chat history sidebar.
// To hide additional teams, append their exact _name string to this array.
const HIDDEN_TEAM_NAMES = [
  'Chart Widget Team',                // legacy (pre-split)
  'Chart Widget Team (Telemetry)',     // specialized telemetry chart agent (BMS demo)
  'Chart Widget Team (General)',       // specialized general chart agent (assets / maintenance)
  'Chart Widget Team (SkySpark)',      // specialized SkySpark chart agent (live telemetry, dashboard widgets)
  'Chart Widget Team (Predictive)',    // prediction is triggered via "Predict" buttons, not direct chat
]

// VISIBLE_TEAM_ORDER: explicit display order for the team selector and the
// default-team pick on first open. Names must match the team `_name` strings
// created in setup/Standalone-AIA-AI-and-Seed-Data-Scripts/04-setupAITeams.mjs.
// Any visible team not listed here is appended after these in platform order.
// The first entry that exists in the project becomes the default.
const VISIBLE_TEAM_ORDER = [
  'Telemetry Assistant',
  'General Assistant',
  'Raw Data Assistant',
  'SkySpark Assistant',
]

// extractResponseText: Normalises AI _llmResponse / _summary into a display string, handling object/code/string variants
// Returns { text, chartData } — chartData is non-null when a structured _chartData object was found on the response
const extractResponseText = (output) => {
  if (!output) return { text: '', chartData: null }
  if (typeof output === 'string') return { text: output, chartData: null }

  let chartData = null
  if (output._chartData && typeof output._chartData === 'object') {
    chartData = output._chartData
  }

  if (output.explanation) {
    let text = output.explanation
    if (output.code) {
      text += '\n\n```javascript\n' + output.code + '\n```'
    }
    return { text, chartData }
  }

  if (output.message && typeof output.message === 'string') return { text: output.message, chartData }
  if (output.content && typeof output.content === 'string') return { text: output.content, chartData }

  const { _chartData, ...rest } = output
  const text = Object.keys(rest).length > 0 ? JSON.stringify(rest, null, 2) : ''
  return { text, chartData: chartData || _chartData || null }
}

// ── Chart retry harness ──────────────────────────────────────────────
// Chat agents return prose + an OPTIONAL fenced _chartData block (see
// AIA-ai-service-guide/08-structured-outputs-charts.md). The model
// occasionally drops the chart even when the user clearly asked for one;
// the same prompt sent moments later usually produces it. This mirrors
// the dashboard's prediction harness in AiaDialog.jsx: a transient-vs-
// permanent classifier guards a bounded retry loop, and validation is the
// success signal — not "the request returned 200". Everything is gated
// behind chart-intent detection so pure-prose answers still take exactly
// one round-trip.
const MAX_CHART_ATTEMPTS = 3
const CHART_RETRY_BACKOFF_MS = 600
const CHART_INTENT_RE = /\b(chart|graph|plot|trend|trends|compare|comparison|visuali[sz]e|breakdown|distribution|over the last|line chart|bar chart|pie chart)\b/i

// promptExpectsChart: Heuristic — does the user prompt request a visualisation?
// Only when true do we treat a missing chart as a failure worth retrying.
const promptExpectsChart = (t) => typeof t === 'string' && CHART_INTENT_RE.test(t)

// isTransientChartFailure: Mirror of isTransientPredictionError in AiaDialog.jsx.
// Permanent failures (no underlying data, expired session) cannot be fixed by
// re-asking, so we surface them on the first attempt instead of spinning.
const isTransientChartFailure = (text) => {
  const m = (text || '').toLowerCase()
  if (m.includes('no data') || m.includes('no results') || m.includes("couldn't find")) return false
  if (m.includes('session has expired')) return false
  return true
}

// CHART_NUDGE: Same-conversation re-ask sent on attempts 2+ when the chart is
// missing. Chat analogue of requestStrictJsonRetry in widgetChartService.js —
// reuses the existing conversation so the agent keeps context.
const CHART_NUDGE = 'Your previous answer was missing the chart. Re-send the same answer but include a single fenced ```json block containing {"_chartData": {type, title, labels, datasets}}. Keep the prose identical.'

// extractValidatedChart: Pulls a chart object from any shape the AI Service may
// return (parsed object, inline JSON in the output, or fenced JSON in the prose)
// and runs it through the shared validator. Returns the normalized chart on
// success or null when there is no valid chart — invalid charts are treated the
// same as missing ones so the retry loop covers both cases.
const extractValidatedChart = (result, extractedText) => {
  const { chartData } = extractResponseText(result.output)
  const raw = chartData || extractChartData(result.output) || extractChartData(extractedText)
  if (!raw) return null
  // minPoints: 2 matches WidgetChartRenderer's own fallback threshold so we
  // don't accept a chart the renderer will refuse to draw.
  const v = validateChartData(raw, { minPoints: 2 })
  return v.valid ? v.normalized : null
}

// getPromptsForTeam: Returns the appropriate SUGGESTED_PROMPTS array by matching the team name keyword
const getPromptsForTeam = (team) => {
  if (!team) return SUGGESTED_PROMPTS.default
  const name = (team.name || '').toLowerCase()
  if (name.includes('telemetry')) return SUGGESTED_PROMPTS.telemetry
  if (name.includes('general')) return SUGGESTED_PROMPTS.general
  if (name.includes('raw')) return SUGGESTED_PROMPTS.raw
  if (name.includes('skyspark')) return SUGGESTED_PROMPTS.skyspark
  return SUGGESTED_PROMPTS.default
}

// DAYS / MONTHS: Lookup arrays for date separator and timestamp formatting
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// isSameDay: Compares two Date objects by calendar day to decide whether to insert a date separator
const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

// formatDateSeparator: Returns "Today", "Yesterday", or "Day, Date Month" label for chat date dividers
const formatDateSeparator = (date) => {
  const now = new Date()
  if (isSameDay(date, now)) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (isSameDay(date, yesterday)) return 'Yesterday'
  return `${DAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}`
}

// formatTimestamp: Formats a Date into "h:mm am/pm" (today) or "Mon D, h:mm am/pm" for message footers
const formatTimestamp = (date) => {
  const now = new Date()
  const hours = date.getHours()
  const mins = String(date.getMinutes()).padStart(2, '0')
  const ampm = hours >= 12 ? 'pm' : 'am'
  const h = hours % 12 || 12
  const time = `${h}:${mins} ${ampm}`
  if (isSameDay(date, now)) return time
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${time}`
}

// AIAssistantChat: Root component — floating bubble + expandable chat window with history, team switching, and markdown responses
const AIAssistantChat = () => {
  // hasProject: Guards rendering — hides the chat entirely until IafProj.getCurrent() confirms an active project
  const [hasProject, setHasProject] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [teamMenuAnchor, setTeamMenuAnchor] = useState(null)
  const [historySearch, setHistorySearch] = useState('')

  const [selectedTeam, setSelectedTeam] = useState(null)
  const [conversationId, setConversationId] = useState(null)
  const [messages, setMessages] = useState([])
  const [inputValue, setInputValue] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  // chartRetry: { attempt, max } while a chart-bearing reply is being re-asked,
  // null otherwise. Drives the soft "Refining chart..." caption next to the
  // typing dots, modeled on predictionRetry in AiaDialog.jsx.
  const [chartRetry, setChartRetry] = useState(null)
  const [sendError, setSendError] = useState(null)
  const [copiedIndex, setCopiedIndex] = useState(null)
  const [dataViewerOpen, setDataViewerOpen] = useState(false)
  const [suggestionsAnchor, setSuggestionsAnchor] = useState(null)

  const messagesEndRef = useRef(null)
  const inputRef = useRef(null)
  const teamsLoadedRef = useRef(false)

  // Effect — Project guard: Polls IafProj.getCurrent() every 3s to show/hide chat on project picker vs app pages
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const proj = await IafProj.getCurrent()
        if (active && proj && proj._namespaces) setHasProject(true)
      } catch {
        if (active) setHasProject(false)
      }
    }
    check()
    const interval = setInterval(check, 3000)
    return () => { active = false; clearInterval(interval) }
  }, [])

  const {
    teams,
    conversations,
    isLoadingTeams,
    isLoadingConversations,
    error: serviceError,
    fetchTeams,
    fetchConversations,
    getConversation,
    sendMessage,
    groupConversationsByDate,
  } = useAIService()

  // ── Hidden-team filtering ──────────────────────────────────────────
  // Build a Set of team IDs whose names appear in HIDDEN_TEAM_NAMES.
  // These teams are excluded from the team selector and their
  // conversations are stripped from the history sidebar.
  const hiddenTeamIds = useMemo(() => {
    const hidden = new Set()
    for (const team of teams) {
      if (HIDDEN_TEAM_NAMES.includes(team.name)) hidden.add(team.id)
    }
    return hidden
  }, [teams])

  // Teams visible in the team-selector dropdown. Excludes hidden teams and
  // sorts the remainder by VISIBLE_TEAM_ORDER so the dropdown order is
  // deterministic regardless of the order IafAISvc.getTeams returns. Teams
  // not in VISIBLE_TEAM_ORDER are appended after the listed ones in
  // platform order (stable sort behaviour).
  const selectableTeams = useMemo(() => {
    const visible = teams.filter((t) => !hiddenTeamIds.has(t.id))
    const rank = (name) => {
      const i = VISIBLE_TEAM_ORDER.indexOf(name)
      return i === -1 ? VISIBLE_TEAM_ORDER.length : i
    }
    return visible.slice().sort((a, b) => rank(a.name) - rank(b.name))
  }, [teams, hiddenTeamIds])

  // Conversations visible in the history sidebar (excludes hidden teams).
  // Two filters are applied:
  //   1. teamId-based: hides conversations whose _teamId matches a hidden team
  //   2. Title-based fallback: hides conversations whose title starts with
  //      "[Context:" — the prefix widgetChartService.js prepends to new
  //      widget-originated conversations. Two prefixes are produced:
  //        • "[Context: Chart]"      — requestChartFromPrompt (Telemetry / General / SkySpark)
  //        • "[Context: Prediction]" — requestPredictionFromWidget (Predictive)
  //      The shared "[Context:" root catches both, and handles cases where the
  //      API list response does not return _teamId.
  // TEMPLATE NOTE: If you change either context prefix in widgetChartService.js,
  // update WIDGET_CONV_TITLE_PREFIX below to match.
  const visibleConversations = useMemo(() => {
    const WIDGET_CONV_TITLE_PREFIX = '[Context:'
    return conversations.filter((c) => {
      if (c.teamId && hiddenTeamIds.has(c.teamId)) return false
      if (c.title && c.title.startsWith(WIDGET_CONV_TITLE_PREFIX)) return false
      return true
    })
  }, [conversations, hiddenTeamIds])

  // Effect — Teams loader: Fetches AI teams from IafAISvc on first open and
  // auto-selects the default team. Default-team selection walks
  // VISIBLE_TEAM_ORDER and picks the first entry that exists (so Telemetry
  // Assistant is default whenever it's present, then General → Raw Data →
  // SkySpark). Falls back to "first non-hidden by platform order" if none
  // of the listed names exist (e.g. an older project with a different team
  // layout).
  useEffect(() => {
    if (isOpen && !teamsLoadedRef.current) {
      teamsLoadedRef.current = true
      fetchTeams().then(teamList => {
        if (teamList.length > 0 && !selectedTeam) {
          let defaultTeam = null
          for (const preferredName of VISIBLE_TEAM_ORDER) {
            defaultTeam = teamList.find((t) => t.name === preferredName)
            if (defaultTeam) break
          }
          if (!defaultTeam) {
            defaultTeam = teamList.find((t) => !HIDDEN_TEAM_NAMES.includes(t.name))
          }
          setSelectedTeam(defaultTeam || teamList[0])
        }
      })
    }
  }, [isOpen, fetchTeams, selectedTeam])

  // Effect — Auto-scroll: Scrolls the message list to the bottom when new messages arrive or typing starts
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isTyping])

  // Effect — Focus management: Auto-focuses the input field when the chat opens or a conversation changes
  useEffect(() => {
    if (isOpen && !showHistory) {
      setTimeout(() => inputRef.current?.focus(), 300)
    }
  }, [isOpen, showHistory, conversationId])

  // ── Handlers ──────────────────────────────────────────────────────
  // handleOpen / handleClose: Toggle the chat window open/closed and reset expanded/history state on close
  const handleOpen = useCallback(() => setIsOpen(true), [])
  const handleClose = useCallback(() => {
    setIsOpen(false)
    setIsExpanded(false)
    setShowHistory(false)
  }, [])

  // handleToggleExpand: Switches the chat window between compact and full-screen modes
  const handleToggleExpand = useCallback(() => setIsExpanded(prev => !prev), [])

  // handleToggleHistory: Opens/closes the conversation history sidebar and fetches conversations on open
  const handleToggleHistory = useCallback(() => {
    setShowHistory(prev => {
      const opening = !prev
      if (opening) fetchConversations()
      return opening
    })
  }, [fetchConversations])

  // handleTeamMenu*: Manage the MUI Menu anchor for the team-selector dropdown
  const handleTeamMenuOpen = useCallback((e) => setTeamMenuAnchor(e.currentTarget), [])
  const handleTeamMenuClose = useCallback(() => setTeamMenuAnchor(null), [])
  // handleTeamSelect: Sets the active AI team and closes the dropdown menu
  const handleTeamSelect = useCallback((team) => {
    setSelectedTeam(team)
    setTeamMenuAnchor(null)
  }, [])

  // handleNewChat: Resets conversation state to start a fresh chat session
  const handleNewChat = useCallback(() => {
    setConversationId(null)
    setMessages([])
    setShowHistory(false)
    setInputValue('')
    setSendError(null)
  }, [])

  // handleOpenConversation: Loads a past conversation by fetching its _chats from IafAISvc and rebuilding the message list
  const handleOpenConversation = useCallback(async (conv) => {
    setShowHistory(false)
    setConversationId(conv.id)
    setSendError(null)

    const fullConv = await getConversation(conv.id)
    if (!fullConv) return

    const resolvedTeamId = conv.teamId || fullConv._teamId
    const convTeam = resolvedTeamId
      ? teams.find(t => t.id === resolvedTeamId)
      : null
    const teamName = convTeam?.name || selectedTeam?.name || 'AI Assistant'

    const rawCreatedAt = fullConv._metadata?._createdAt
    const convDate = rawCreatedAt
      ? new Date(parseInt(rawCreatedAt, 10))
      : (conv.date || new Date())

    if (fullConv._chats && fullConv._chats.length > 0) {
      const loadedMessages = []
      for (const chat of fullConv._chats) {
        const rawChatTime = chat._metadata?._createdAt
        const chatTime = rawChatTime
          ? new Date(parseInt(rawChatTime, 10))
          : convDate

        const promptText = chat._prompt?.message || chat._prompt
        if (promptText) {
          loadedMessages.push({
            role: 'user',
            content: typeof promptText === 'string' ? promptText : JSON.stringify(promptText),
            teamName,
            timestamp: chatTime,
          })
        }

        const response = chat._llmResponse || chat._summary
        if (response) {
          const { text: respText, chartData: respChart } = extractResponseText(response)
          loadedMessages.push({
            role: 'assistant',
            content: respText,
            chartData: respChart,
            teamName,
            timestamp: chatTime,
          })
        }
      }
      setMessages(loadedMessages)
    } else if (fullConv.output) {
      const { text: outText, chartData: outChart } = extractResponseText(fullConv.output)
      setMessages([
        { role: 'user', content: fullConv._input?.message || '', teamName, timestamp: convDate },
        { role: 'assistant', content: outText, chartData: outChart, teamName, timestamp: convDate },
      ])
    }
  }, [getConversation, teams])

  // handleSuggestedPrompt: Fills the input with a starter prompt and immediately sends it
  const handleSuggestedPrompt = useCallback((prompt) => {
    setInputValue(prompt)
    setTimeout(() => handleSendMessage(prompt), 100)
  }, [])

  // handleSendMessage: Sends user text to IafAISvc and appends the reply to
  // `messages`. When the prompt requested a chart, runs a bounded retry loop —
  // up to MAX_CHART_ATTEMPTS round-trips in the SAME conversation, with the
  // CHART_NUDGE re-ask on attempts 2+ — and only commits a single final
  // assistant message once a valid chart arrives or all attempts are spent.
  // Pure-prose prompts take exactly one round-trip, preserving the previous
  // behaviour.
  const handleSendMessage = useCallback(
    async (overrideText) => {
      const text = (typeof overrideText === 'string' ? overrideText : inputValue).trim()
      if (!text || isTyping || !selectedTeam) return

      const teamName = selectedTeam.name
      const now = new Date()

      setSendError(null)
      const userMsg = { role: 'user', content: text, teamName, timestamp: now }
      setMessages(prev => [...prev, userMsg])
      setInputValue('')
      setIsTyping(true)

      const wantChart = promptExpectsChart(text)
      const maxAttempts = wantChart ? MAX_CHART_ATTEMPTS : 1
      let convId = conversationId
      let displayText = ''
      let chart = null
      let attempts = 0

      try {
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          attempts = attempt
          // Attempt 1 sends the user's prompt verbatim; attempts 2+ send the
          // nudge so the agent re-emits the chart in the same conversation.
          const message = attempt === 1 ? text : CHART_NUDGE
          const result = await sendMessage(selectedTeam.id, message, convId)
          if (!convId && result.conversationId) convId = result.conversationId

          // Same fallback ladder as before (output → summary → last chat),
          // applied per-attempt so each round-trip is evaluated independently.
          let extracted = extractResponseText(result.output)
          if (!extracted.text && result.summary) {
            extracted = extractResponseText(result.summary)
          }
          if (!extracted.text && result.chats && result.chats.length > 0) {
            const lastChat = result.chats[result.chats.length - 1]
            extracted = extractResponseText(lastChat._llmResponse || lastChat._summary)
          }

          // Keep the first non-empty prose as the displayed answer so a terse
          // nudge reply ("Here you go") can't overwrite the original
          // explanation. The chart, by contrast, is taken from whichever
          // attempt produces a valid one.
          if (!displayText && extracted.text) displayText = extracted.text

          chart = extractValidatedChart(result, extracted.text)
          if (!wantChart || chart) break
          // Don't retry permanent failures — re-asking can't conjure data the
          // backend doesn't have or restore an expired session.
          if (!isTransientChartFailure(extracted.text)) break
          if (attempt < maxAttempts) {
            setChartRetry({ attempt: attempt + 1, max: maxAttempts })
            await new Promise((r) => setTimeout(r, CHART_RETRY_BACKOFF_MS))
          }
        }

        if (convId && !conversationId) setConversationId(convId)

        // Diagnostic breadcrumb — mirrors the [widgetChartService] agent reply
        // summary log in widgetChartService.js so the retry frequency is
        // observable in DevTools without a network-tab dive.
        try {
          console.log('[AIAssistantChat] reply summary', {
            wantChart,
            hasChart: !!chart,
            attempts,
            teamName,
          })
        } catch { /* never let logging break the user flow */ }

        let content = displayText || 'I received your message but got an empty response. Please try again.'
        if (wantChart && !chart) {
          content += '\n\n_(I could not generate a chart for this after a few tries — try rephrasing, or build it on the dashboard.)_'
        }

        setMessages(prev => [...prev, {
          role: 'assistant', content, chartData: chart, teamName, timestamp: new Date(),
        }])
      } catch (err) {
        setSendError(err.message || 'Failed to send message')
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: `Sorry, I encountered an error: ${err.message}. Please try again.`,
          isError: true,
          teamName,
          timestamp: new Date(),
        }])
      } finally {
        setChartRetry(null)
        setIsTyping(false)
      }
    },
    [inputValue, isTyping, selectedTeam, conversationId, sendMessage]
  )

  // handleKeyDown: Submits the message on Enter (without Shift) to allow multi-line input with Shift+Enter
  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSendMessage()
      }
    },
    [handleSendMessage]
  )

  // ── Filter history ────────────────────────────────────────────────
  // groupedConversations: Buckets visible (non-hidden-team) conversations into date groups
  const groupedConversations = useMemo(
    () => groupConversationsByDate(visibleConversations),
    [visibleConversations, groupConversationsByDate]
  )

  // filterConversations: Client-side title search filter applied to each history group
  const filterConversations = (convList) => {
    if (!historySearch.trim()) return convList
    const q = historySearch.toLowerCase()
    return convList.filter(c => c.title.toLowerCase().includes(q))
  }

  const suggestedPrompts = useMemo(() => getPromptsForTeam(selectedTeam), [selectedTeam])

  // ── Render helpers ────────────────────────────────────────────────
  // renderHistorySection: Renders a labelled group (e.g. "Today") of conversation list items in the history sidebar
  const renderHistorySection = (label, convList) => {
    const filtered = filterConversations(convList)
    if (filtered.length === 0) return null
    return (
      <Box key={label}>
        <Typography className="ai-chat__history-label">{label}</Typography>
        <List disablePadding>
          {filtered.map(conv => (
            <ListItem
              key={conv.id}
              button
              className={`ai-chat__history-item ${conversationId === conv.id ? 'ai-chat__history-item--active' : ''}`}
              onClick={() => handleOpenConversation(conv)}
            >
              <ListItemText
                primary={conv.title}
                primaryTypographyProps={{ noWrap: true, className: 'ai-chat__history-item-text' }}
              />
              <ArrowForwardIosIcon className="ai-chat__history-arrow" />
            </ListItem>
          ))}
        </List>
      </Box>
    )
  }

  // handleCopyMessage: Copies message text to clipboard and shows a brief "Copied!" tooltip via copiedIndex state
  const handleCopyMessage = useCallback((text, index) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 2000)
    })
  }, [])

  // renderMessage: Renders a single chat bubble with date separator, team label, markdown/chart content, timestamp, and copy button
  const renderMessage = (msg, index) => {
    const isUser = msg.role === 'user'
    const chartData = !isUser ? (msg.chartData || extractChartData(msg.content)) : null
    const textContent = !isUser && chartData ? removeChartJson(msg.content) : msg.content
    const isCopied = copiedIndex === index

    const prevAssistantTeam = !isUser
      ? messages.slice(0, index).reverse().find(m => m.role === 'assistant')?.teamName
      : null
    const showTeamLabel = !isUser && msg.teamName && msg.teamName !== prevAssistantTeam

    const msgDate = msg.timestamp ? new Date(msg.timestamp) : null
    const prevDate = index > 0 && messages[index - 1].timestamp
      ? new Date(messages[index - 1].timestamp)
      : null
    const showDateSeparator = msgDate && (!prevDate || !isSameDay(msgDate, prevDate))

    return (
      <React.Fragment key={index}>
        {showDateSeparator && (
          <Box className="ai-chat__date-separator">
            <Typography className="ai-chat__date-separator-text">
              {formatDateSeparator(msgDate)}
            </Typography>
          </Box>
        )}

        {showTeamLabel && (
          <Typography className="ai-chat__team-label">
            {msg.teamName}
          </Typography>
        )}

        <Box className={`ai-chat__message ${isUser ? 'ai-chat__message--user' : 'ai-chat__message--assistant'} ${msg.isError ? 'ai-chat__message--error' : ''}`}>
          {!isUser && (
            <Box className="ai-chat__message-avatar">
              {msg.isError
                ? <ErrorOutlineIcon fontSize="small" />
                : <SmartToyIcon fontSize="small" />
              }
            </Box>
          )}
          <Box className={`ai-chat__message-bubble ${isUser ? 'ai-chat__message-bubble--user' : 'ai-chat__message-bubble--assistant'}`}>
            {chartData && <ChatChartRenderer content={msg.chartData ? { _chartData: msg.chartData } : msg.content} />}
            {textContent && (
              isUser ? (
                <Typography component="div" className="ai-chat__message-text">
                  {textContent.split('\n').map((line, i) => (
                    <React.Fragment key={i}>
                      {line}
                      {i < textContent.split('\n').length - 1 && <br />}
                    </React.Fragment>
                  ))}
                </Typography>
              ) : (
                <Box className="ai-chat__message-text ai-chat__markdown">
                  <ReactMarkdown>{textContent}</ReactMarkdown>
                </Box>
              )
            )}
            <Box className="ai-chat__message-footer">
              {msgDate && (
                <Typography className="ai-chat__timestamp">
                  {formatTimestamp(msgDate)}
                </Typography>
              )}
              <Tooltip title={isCopied ? 'Copied!' : 'Copy'} placement={isUser ? 'left' : 'right'}>
                <IconButton
                  size="small"
                  className={`ai-chat__copy-btn ${isCopied ? 'ai-chat__copy-btn--copied' : ''}`}
                  onClick={() => handleCopyMessage(msg.content, index)}
                >
                  {isCopied
                    ? <CheckIcon sx={{ fontSize: 14 }} />
                    : <ContentCopyIcon sx={{ fontSize: 14 }} />
                  }
                </IconButton>
              </Tooltip>
            </Box>
          </Box>
        </Box>
      </React.Fragment>
    )
  }

  // ── Main render ───────────────────────────────────────────────────
  // Early exit: Returns null when no active Twinit project is detected (hides chat on project picker page)
  if (!hasProject) return null

  return (
    <>
      {/* Floating Bubble */}
      {!isOpen && (
        <Fade in>
          <IconButton className="ai-chat__fab" onClick={handleOpen} aria-label="Open AI Assistant">
            <SmartToyIcon />
          </IconButton>
        </Fade>
      )}

      {/* Chat Window */}
      {isOpen && (
        <Fade in>
          <Box className={`ai-chat__window ${isExpanded ? 'ai-chat__window--expanded' : ''}`}>
            {/* History Sidebar */}
            <Slide direction="right" in={showHistory} mountOnEnter unmountOnExit>
              <Box className="ai-chat__history-panel">
                <Box className="ai-chat__history-header">
                  <IconButton size="small" onClick={handleToggleHistory}>
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Box>

                <Box className="ai-chat__history-new-chat" onClick={handleNewChat}>
                  <AddBoxOutlinedIcon className="ai-chat__history-new-chat-icon" />
                  <Typography className="ai-chat__history-new-chat-text">New Chat</Typography>
                  <AddIcon className="ai-chat__history-new-chat-plus" />
                </Box>

                <Divider />

                <Box className="ai-chat__history-chats-header">
                  <ChatBubbleOutlineIcon className="ai-chat__history-chats-icon" />
                  <Typography className="ai-chat__history-chats-title">Your Chats</Typography>
                </Box>

                <Box className="ai-chat__history-search">
                  <TextField
                    size="small"
                    fullWidth
                    placeholder="Search conversations..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" sx={{ color: '#999' }} />
                        </InputAdornment>
                      ),
                    }}
                    className="ai-chat__history-search-input"
                  />
                </Box>

                <Box className="ai-chat__history-list">
                  {isLoadingConversations ? (
                    <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                      <CircularProgress size={24} sx={{ color: '#C71784' }} />
                    </Box>
                  ) : (
                    <>
                      {renderHistorySection('Today', groupedConversations.today)}
                      {renderHistorySection('Yesterday', groupedConversations.yesterday)}
                      {renderHistorySection('This Week', groupedConversations.thisWeek)}
                      {renderHistorySection('Last Week', groupedConversations.lastWeek)}
                      {renderHistorySection('This Month', groupedConversations.thisMonth)}
                      {renderHistorySection('Older', groupedConversations.older)}
                      {visibleConversations.length === 0 && (
                        <Typography sx={{ textAlign: 'center', color: '#999', fontSize: 13, py: 4 }}>
                          No conversations yet
                        </Typography>
                      )}
                    </>
                  )}
                </Box>
              </Box>
            </Slide>

            {/* Main Chat Area */}
            <Box className="ai-chat__main">
              {/* Header */}
              <Box className="ai-chat__header">
                <Box className="ai-chat__header-left">
                  <IconButton size="small" onClick={handleToggleHistory} className="ai-chat__header-btn">
                    <MenuIcon fontSize="small" />
                  </IconButton>

                  {/* Team Selector */}
                  <Box className="ai-chat__agent-selector" onClick={handleTeamMenuOpen}>
                    <Typography className="ai-chat__agent-name">
                      {isLoadingTeams ? 'Loading...' : (selectedTeam?.name || 'Select Team')}
                    </Typography>
                    <KeyboardArrowDownIcon fontSize="small" className="ai-chat__agent-arrow" />
                  </Box>

                  <Menu
                    anchorEl={teamMenuAnchor}
                    open={Boolean(teamMenuAnchor)}
                    onClose={handleTeamMenuClose}
                    className="ai-chat__agent-menu"
                    sx={{ zIndex: 10001 }}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                    transformOrigin={{ vertical: 'top', horizontal: 'left' }}
                    PaperProps={{ className: 'ai-chat__agent-menu-paper' }}
                  >
                    {selectableTeams.length === 0 && !isLoadingTeams && (
                      <MenuItem disabled>
                        <Typography sx={{ fontSize: 13, color: '#999' }}>
                          No teams available. Run setupAITeams script first.
                        </Typography>
                      </MenuItem>
                    )}
                    {selectableTeams.map(team => (
                      <MenuItem
                        key={team.id}
                        onClick={() => handleTeamSelect(team)}
                        className="ai-chat__agent-menu-item"
                      >
                        <Radio
                          checked={selectedTeam?.id === team.id}
                          size="small"
                          sx={{ color: '#ccc', '&.Mui-checked': { color: '#C71784' } }}
                        />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography className="ai-chat__agent-menu-item-text">{team.name}</Typography>
                          {team.description && (
                            <Typography className="ai-chat__agent-menu-item-desc">
                              {team.description}
                            </Typography>
                          )}
                        </Box>
                      </MenuItem>
                    ))}
                  </Menu>
                </Box>

                <Box className="ai-chat__header-right">
                  {teams.length > 0 && (
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<StorageIcon fontSize="small" />}
                      onClick={() => setDataViewerOpen(true)}
                      className="ai-chat__toolbar-btn"
                    >
                      View Data
                    </Button>
                  )}
                  <Tooltip title={isExpanded ? 'Minimize' : 'Expand'}>
                    <IconButton size="small" onClick={handleToggleExpand} className="ai-chat__header-btn">
                      {isExpanded ? <CloseFullscreenIcon fontSize="small" /> : <OpenInFullIcon fontSize="small" />}
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Close">
                    <IconButton size="small" onClick={handleClose} className="ai-chat__header-btn">
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
              </Box>

              {/* No Teams Overlay */}
              {!isLoadingTeams && teamsLoadedRef.current && teams.length === 0 && (
                <Box className="ai-chat__no-teams-overlay">
                  <Box className="ai-chat__no-teams-content">
                    <WarningAmberIcon className="ai-chat__no-teams-icon" />
                    <Typography className="ai-chat__no-teams-title">
                      No Teams or Agents Detected
                    </Typography>
                    <Typography className="ai-chat__no-teams-subtitle">
                      There are no AI teams or agents associated with this project.
                    </Typography>
                    <Box className="ai-chat__no-teams-instruction">
                      <Typography className="ai-chat__no-teams-instruction-text">
                        Please run the <code>setupAITeams</code> script file to configure your AI assistants.
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              )}

              {/* Chat Body */}
              <Box className="ai-chat__body">
                {messages.length === 0 && !conversationId ? (
                  <Box className="ai-chat__empty-state">
                    <Box className="ai-chat__empty-icon-container">
                      <SmartToyIcon className="ai-chat__empty-icon" />
                    </Box>
                    <Typography className="ai-chat__empty-title">
                      How can I help you today?
                    </Typography>
                    <Typography className="ai-chat__empty-subtitle">
                      {selectedTeam
                        ? `Chatting with ${selectedTeam.name}. Ask me anything.`
                        : 'Select a team above, then ask me anything about your building data.'}
                    </Typography>
                    <Box className="ai-chat__suggested-prompts">
                      {suggestedPrompts.map((prompt, i) => (
                        <Box
                          key={i}
                          className="ai-chat__suggested-prompt"
                          onClick={() => handleSuggestedPrompt(prompt)}
                        >
                          <ChatBubbleOutlineIcon className="ai-chat__suggested-prompt-icon" />
                          <Typography className="ai-chat__suggested-prompt-text">
                            {prompt}
                          </Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ) : (
                  <Box className="ai-chat__messages">
                    {messages.map(renderMessage)}
                    {isTyping && (
                      <Box className="ai-chat__message ai-chat__message--assistant">
                        <Box className="ai-chat__message-avatar">
                          <SmartToyIcon fontSize="small" />
                        </Box>
                        <Box className="ai-chat__message-bubble ai-chat__message-bubble--assistant">
                          <Box className="ai-chat__typing-indicator">
                            <span className="ai-chat__typing-dot" />
                            <span className="ai-chat__typing-dot" />
                            <span className="ai-chat__typing-dot" />
                          </Box>
                          {chartRetry && (
                            <Box className="ai-chat__retry-caption">
                              <AutorenewIcon className="ai-chat__retry-icon" />
                              <Typography className="ai-chat__retry-caption-text">
                                Refining chart… (attempt {chartRetry.attempt} of {chartRetry.max})
                              </Typography>
                            </Box>
                          )}
                        </Box>
                      </Box>
                    )}
                    <div ref={messagesEndRef} />
                  </Box>
                )}
              </Box>

              {/* Input Area */}
              <Box className="ai-chat__input-area">
                {!selectedTeam && teams.length > 0 && (
                  <Typography sx={{ fontSize: 12, color: '#C71784', textAlign: 'center', mb: 1 }}>
                    Select a team above to start chatting
                  </Typography>
                )}
                <Box className="ai-chat__input-container">
                  <TextField
                    inputRef={inputRef}
                    multiline
                    maxRows={4}
                    fullWidth
                    placeholder={selectedTeam ? 'Write your prompt...' : 'Select a team to start...'}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={!selectedTeam}
                    variant="outlined"
                    className="ai-chat__input-field"
                  />
                  <Box className="ai-chat__input-actions">
                    <Box className="ai-chat__input-actions-left">
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<AddIcon fontSize="small" />}
                        onClick={handleNewChat}
                        className="ai-chat__toolbar-btn"
                      >
                        New Chat
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={!selectedTeam}
                        startIcon={<LightbulbOutlinedIcon fontSize="small" />}
                        onClick={(e) => setSuggestionsAnchor(e.currentTarget)}
                        className="ai-chat__toolbar-btn"
                      >
                        Suggestions
                      </Button>
                    </Box>
                    <Tooltip title="Send message">
                      <span>
                        <IconButton
                          size="small"
                          onClick={handleSendMessage}
                          disabled={!inputValue.trim() || isTyping || !selectedTeam}
                          className={`ai-chat__send-btn ${inputValue.trim() && !isTyping && selectedTeam ? 'ai-chat__send-btn--active' : ''}`}
                        >
                          <ArrowUpwardIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>
        </Fade>
      )}

      <Popover
        open={Boolean(suggestionsAnchor)}
        anchorEl={suggestionsAnchor}
        onClose={() => setSuggestionsAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'left' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { width: 380, maxHeight: 420, borderRadius: '10px', zIndex: 10002 } } }}
        sx={{ zIndex: 10002 }}
      >
        <Box sx={{ px: 2, pt: 1.5, pb: 1 }}>
          <Typography sx={{ fontSize: '13px', fontWeight: 600, color: '#1D1D1D' }}>Suggested Prompts</Typography>
          <Typography sx={{ fontSize: '11px', color: '#999', mt: 0.25 }}>
            {selectedTeam ? `For ${selectedTeam.name}` : 'Select a team to see tailored suggestions'}
          </Typography>
        </Box>
        <Box sx={{ px: 2, pb: 1.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
          {suggestedPrompts.map((prompt) => (
            <Chip
              key={prompt}
              label={prompt}
              size="small"
              variant="outlined"
              onClick={() => {
                setInputValue(prompt)
                setSuggestionsAnchor(null)
                setTimeout(() => inputRef.current?.focus(), 0)
              }}
              sx={{
                height: 'auto',
                py: 0.5,
                maxWidth: '100%',
                justifyContent: 'flex-start',
                '& .MuiChip-label': { whiteSpace: 'normal', fontSize: '12px', lineHeight: 1.4, textAlign: 'left' },
                borderColor: '#E0E0E0',
                cursor: 'pointer',
                '&:hover': { borderColor: '#DF158C', backgroundColor: '#FDF2F8' },
              }}
            />
          ))}
        </Box>
      </Popover>

      <DataViewerModal open={dataViewerOpen} onClose={() => setDataViewerOpen(false)} />
    </>
  )
}

export default AIAssistantChat