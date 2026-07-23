/*
 * useAIService.js
 *
 * Custom React hook wrapping the Twinit AI Service (IafAISvc).
 * Provides methods to fetch teams, manage conversations, send messages,
 * and group conversation history by date — used by AIAssistantChat.
 *
 */

import { useState, useCallback, useRef } from 'react'
import { IafProj, IafAISvc } from '@dtplatform/platform-api'

// getCtx: Builds the { _namespaces } context object from the current Twinit project, required by all IafAISvc calls
const getCtx = async () => {
  const project = await IafProj.getCurrent()
  return { _namespaces: project._namespaces }
}

// useAIService: Exposes teams, conversations, sendMessage, and grouping helpers to the chat UI
const useAIService = () => {
  const [teams, setTeams] = useState([])
  const [conversations, setConversations] = useState([])
  const [isLoadingTeams, setIsLoadingTeams] = useState(false)
  const [isLoadingConversations, setIsLoadingConversations] = useState(false)
  const [error, setError] = useState(null)
  const ctxRef = useRef(null)

  // ensureCtx: Lazy-initialises and caches the project context so repeated calls avoid redundant IafProj lookups
  const ensureCtx = useCallback(async () => {
    if (!ctxRef.current) {
      ctxRef.current = await getCtx()
    }
    return ctxRef.current
  }, [])

  // fetchTeams: Calls IafAISvc.getTeams and normalises the response into a flat { id, name, description, agents } list
  const fetchTeams = useCallback(async () => {
    setIsLoadingTeams(true)
    setError(null)
    try {
      const ctx = await ensureCtx()
      const result = await IafAISvc.getTeams({}, ctx)
      const teamList = (result._list || []).map(t => ({
        id: t._id,
        name: t._name,
        description: t._description || '',
        _userType: t._userType,
        agents: t._agents || [],
      }))
      setTeams(teamList)
      return teamList
    } catch (err) {
      console.error('useAIService.fetchTeams error:', err)
      setError(err.message)
      return []
    } finally {
      setIsLoadingTeams(false)
    }
  }, [ensureCtx])

  // fetchConversations: Retrieves up to 100 conversations from IafAISvc, sorted newest-first, with parsed timestamps
  const fetchConversations = useCallback(async () => {
    setIsLoadingConversations(true)
    setError(null)
    try {
      const ctx = await ensureCtx()
      const result = await IafAISvc.getConversations({}, ctx, { _pageSize: 100 })
      const convList = (result._list || []).map(c => ({
        id: c._id,
        title: c._title || c._input?.message?.slice(0, 60) || 'Untitled',
        date: new Date(parseInt(c._metadata?._createdAt, 10) || Date.now()),
        teamId: c._teamId,
        _raw: c,
      }))
      convList.sort((a, b) => b.date - a.date)
      setConversations(convList)
      return convList
    } catch (err) {
      console.error('useAIService.fetchConversations error:', err)
      setError(err.message)
      return []
    } finally {
      setIsLoadingConversations(false)
    }
  }, [ensureCtx])

  // getConversation: Fetches a single conversation by ID with full _chats history (getChats: true) for replay in the UI
  const getConversation = useCallback(async (conversationId) => {
    try {
      const ctx = await ensureCtx()
      const result = await IafAISvc.getConversation(conversationId, ctx, { getChats: true })
      console.log('useAIService.getConversation raw:', JSON.stringify(result, null, 2))
      return result
    } catch (err) {
      console.error('useAIService.getConversation error:', err)
      setError(err.message)
      return null
    }
  }, [ensureCtx])

  // sendMessage: Creates or continues a conversation by posting { _input, _teamId, _id } to IafAISvc.createConversation
  const sendMessage = useCallback(async (teamId, message, conversationId) => {
    setError(null)
    try {
      const ctx = await ensureCtx()

      const body = {
        _input: { message },
        _teamId: teamId,
        ...(conversationId ? { _id: conversationId } : {}),
      }

      const result = await IafAISvc.createConversation(body, ctx)
      console.log('useAIService.sendMessage raw:', JSON.stringify(result, null, 2))
      return {
        conversationId: result._id,
        output: result._output || result.output,
        summary: result._summary,
        chats: result._chats,
        raw: result,
      }
    } catch (err) {
      console.error('useAIService.sendMessage error:', err)
      setError(err.message)
      throw err
    }
  }, [ensureCtx])

  // groupConversationsByDate: Buckets conversations into Today / Yesterday / This Week / Last Week / This Month / Older
  const groupConversationsByDate = useCallback((convList) => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    const dayOfWeek = today.getDay()
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1
    const thisWeekStart = new Date(today)
    thisWeekStart.setDate(today.getDate() - mondayOffset)
    const lastWeekStart = new Date(thisWeekStart)
    lastWeekStart.setDate(thisWeekStart.getDate() - 7)
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)

    const groups = {
      today: [], yesterday: [], thisWeek: [], lastWeek: [], thisMonth: [], older: [],
    }
    for (const conv of convList) {
      const d = new Date(conv.date)
      if (d >= today) groups.today.push(conv)
      else if (d >= yesterday) groups.yesterday.push(conv)
      else if (d >= thisWeekStart) groups.thisWeek.push(conv)
      else if (d >= lastWeekStart) groups.lastWeek.push(conv)
      else if (d >= thisMonthStart) groups.thisMonth.push(conv)
      else groups.older.push(conv)
    }
    return groups
  }, [])

  return {
    teams,
    conversations,
    isLoadingTeams,
    isLoadingConversations,
    error,
    fetchTeams,
    fetchConversations,
    getConversation,
    sendMessage,
    groupConversationsByDate,
  }
}

export default useAIService