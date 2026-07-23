import { createSlice, createSelector, createAsyncThunk } from '@reduxjs/toolkit'

import { getTickets } from '../../services/ticketService'
import { getAppDispatch } from './dispatchBridge'

export const TICKETS_KEY = 'tickets'

export const fetchTickets = createAsyncThunk(`${TICKETS_KEY}/fetch`, async () => {
  const rows = await getTickets()
  return Array.isArray(rows) ? rows : []
})

const initialState = {
  rows: [],
  loading: false,
  /** Incremented when tickets_coll changes — listeners refetch tickets and/or notifications. */
  revision: 0,
}

export const ticketsSlice = createSlice({
  name: TICKETS_KEY,
  initialState,
  reducers: {
    bumpTicketsRevision: (state) => {
      state.revision += 1
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTickets.pending, (state) => {
        state.loading = true
      })
      .addCase(fetchTickets.fulfilled, (state, action) => {
        state.loading = false
        state.rows = action.payload
      })
      .addCase(fetchTickets.rejected, (state) => {
        state.loading = false
        state.rows = []
      })
  },
})

export const { bumpTicketsRevision } = ticketsSlice.actions

export default ticketsSlice.reducer

const getSlice = (rootState) => rootState[TICKETS_KEY]

export const getTicketsRows = createSelector(getSlice, (slice) => slice?.rows ?? [])

export const getTicketsLoading = createSelector(getSlice, (slice) => Boolean(slice?.loading))

export const getTicketsRevision = createSelector(getSlice, (slice) => slice?.revision ?? 0)

/** Replaces `notifyTicketsChanged()` / `TICKETS_CHANGED_EVENT` for ticket create/update/delete. */
export function notifyTicketsChanged() {
  const dispatch = getAppDispatch()
  if (!dispatch) return
  dispatch(bumpTicketsRevision())
  dispatch(fetchTickets())
}
