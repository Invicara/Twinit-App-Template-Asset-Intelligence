import { createSlice, createSelector, createAsyncThunk } from '@reduxjs/toolkit'

import {
  applyDrawerNotificationReadState,
  applySessionUserReadToNotificationRow,
  getAllDrawerNotificationsForUser,
  persistAllDrawerNotificationsAcknowledged,
  persistDrawerNotificationAcknowledged,
  reconcilePendingDrawerAckOverrides,
} from '../../services/notificationService'

export const NOTIFICATIONS_KEY = 'notifications'

function pendingAckMapFromRecord(record) {
  if (!record || typeof record !== 'object') return new Map()
  return new Map(Object.entries(record).map(([id, read]) => [id, Boolean(read)]))
}

function mergeNotificationItems(items, pendingAckById, user) {
  const pending = pendingAckMapFromRecord(pendingAckById)
  return applyDrawerNotificationReadState(items, user, pending)
}

export const fetchDrawerNotifications = createAsyncThunk(
  `${NOTIFICATIONS_KEY}/fetchDrawer`,
  async (user) => getAllDrawerNotificationsForUser(user)
)

export const acknowledgeNotification = createAsyncThunk(
  `${NOTIFICATIONS_KEY}/acknowledgeOne`,
  async ({ notification, acknowledged, user }, { rejectWithValue }) => {
    try {
      await persistDrawerNotificationAcknowledged(notification, Boolean(acknowledged), user)
      return { notificationId: notification._id, acknowledged: Boolean(acknowledged), user }
    } catch (error) {
      return rejectWithValue(error)
    }
  }
)

export const acknowledgeAllNotifications = createAsyncThunk(
  `${NOTIFICATIONS_KEY}/acknowledgeAll`,
  async ({ notifications, acknowledged, user }, { rejectWithValue }) => {
    try {
      await persistAllDrawerNotificationsAcknowledged(notifications, Boolean(acknowledged), user)
      return { acknowledged: Boolean(acknowledged), user }
    } catch (error) {
      return rejectWithValue(error)
    }
  }
)

const initialState = {
  items: [],
  loading: false,
  ackUpdateInFlight: false,
  /** @type {Record<string, boolean>} */
  pendingAckById: {},
}

export const notificationsSlice = createSlice({
  name: NOTIFICATIONS_KEY,
  initialState,
  reducers: {
    setPendingAck: (state, action) => {
      const { notificationId, acknowledged } = action.payload
      if (notificationId == null) return
      state.pendingAckById[String(notificationId)] = Boolean(acknowledged)
    },
    clearPendingAck: (state, action) => {
      const id = action.payload?.notificationId
      if (id == null) return
      delete state.pendingAckById[String(id)]
    },
    clearAllPendingAck: (state) => {
      state.pendingAckById = {}
    },
    patchNotificationAck: (state, action) => {
      const { notificationId, acknowledged, user } = action.payload
      const read = Boolean(acknowledged)
      state.items = state.items.map((row) =>
        row?._id === notificationId
          ? applySessionUserReadToNotificationRow(row, user, read)
          : row
      )
    },
    patchAllNotificationsAck: (state, action) => {
      const read = Boolean(action.payload?.acknowledged)
      const user = action.payload?.user
      state.items = state.items.map((row) =>
        row && typeof row === 'object' ? applySessionUserReadToNotificationRow(row, user, read) : row
      )
    },
    setAckUpdateInFlight: (state, action) => {
      state.ackUpdateInFlight = Boolean(action.payload)
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDrawerNotifications.pending, (state) => {
        state.loading = true
      })
      .addCase(fetchDrawerNotifications.fulfilled, (state, action) => {
        state.loading = false
        if (state.ackUpdateInFlight) return
        const user = action.meta?.arg
        const pendingMap = pendingAckMapFromRecord(state.pendingAckById)
        reconcilePendingDrawerAckOverrides(action.payload, pendingMap, user)
        state.pendingAckById = Object.fromEntries(pendingMap)
        state.items = mergeNotificationItems(action.payload, state.pendingAckById, user)
      })
      .addCase(fetchDrawerNotifications.rejected, (state) => {
        state.loading = false
      })
      .addCase(acknowledgeNotification.pending, (state, action) => {
        const { notification, acknowledged, user } = action.meta.arg
        const id = notification?._id
        if (id == null) return
        state.ackUpdateInFlight = true
        state.pendingAckById[String(id)] = Boolean(acknowledged)
        state.items = state.items.map((row) =>
          row?._id === id
            ? applySessionUserReadToNotificationRow(row, user, Boolean(acknowledged))
            : row
        )
      })
      .addCase(acknowledgeNotification.fulfilled, (state, action) => {
        state.ackUpdateInFlight = false
        const id = action.payload?.notificationId
        if (id != null) delete state.pendingAckById[String(id)]
      })
      .addCase(acknowledgeNotification.rejected, (state, action) => {
        state.ackUpdateInFlight = false
        const { notification, acknowledged, user } = action.meta.arg
        const id = notification?._id
        if (id == null) return
        delete state.pendingAckById[String(id)]
        const reverted = !Boolean(acknowledged)
        state.items = state.items.map((row) =>
          row?._id === id ? applySessionUserReadToNotificationRow(row, user, reverted) : row
        )
      })
      .addCase(acknowledgeAllNotifications.pending, (state, action) => {
        const { notifications, acknowledged, user } = action.meta.arg
        const read = Boolean(acknowledged)
        state.ackUpdateInFlight = true
        for (const n of Array.isArray(notifications) ? notifications : []) {
          if (n?._id != null) state.pendingAckById[String(n._id)] = read
        }
        state.items = state.items.map((row) =>
          row && typeof row === 'object'
            ? applySessionUserReadToNotificationRow(row, user, read)
            : row
        )
      })
      .addCase(acknowledgeAllNotifications.fulfilled, (state) => {
        state.ackUpdateInFlight = false
        state.pendingAckById = {}
      })
      .addCase(acknowledgeAllNotifications.rejected, (state, action) => {
        state.ackUpdateInFlight = false
        const { notifications } = action.meta.arg
        for (const n of Array.isArray(notifications) ? notifications : []) {
          if (n?._id != null) delete state.pendingAckById[String(n._id)]
        }
      })
  },
})

export const {
  setPendingAck,
  clearPendingAck,
  clearAllPendingAck,
  patchNotificationAck,
  patchAllNotificationsAck,
  setAckUpdateInFlight,
} = notificationsSlice.actions

export default notificationsSlice.reducer

const getSlice = (rootState) => rootState[NOTIFICATIONS_KEY]

export const getDrawerNotifications = createSelector(getSlice, (slice) => slice?.items ?? [])

export const getDrawerNotificationsLoading = createSelector(
  getSlice,
  (slice) => Boolean(slice?.loading)
)

export const getDrawerUnreadNotificationCount = createSelector(getDrawerNotifications, (items) =>
  items.filter((n) => !Boolean(n?.acknowledged)).length
)
