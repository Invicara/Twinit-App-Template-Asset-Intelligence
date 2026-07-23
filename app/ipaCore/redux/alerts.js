import { createSlice, createSelector } from '@reduxjs/toolkit'

export const ALERTS_KEY = 'alerts'

/** Keep Redux state serializable (no Date instances on acknowledged.readAt). */
function serializeAcknowledged(ack) {
    if (ack == null || typeof ack !== 'object') return ack
    const readAt = ack.readAt
    const readAtOut =
        readAt instanceof Date ? readAt.toISOString() : readAt
    return { ...ack, readAt: readAtOut }
}

function updateAlertAckInList(list, alertId, acknowledged) {
    const idx = list.findIndex((a) => a._id === alertId)
    if (idx === -1) return
    list[idx] = {
        ...list[idx],
        acknowledged: serializeAcknowledged(acknowledged),
    }
}

function updateAlertNotificationReadInList(list, alertId, notificationRead) {
    const idx = list.findIndex((a) => a._id === alertId)
    if (idx === -1) return
    list[idx] = {
        ...list[idx],
        notificationRead: Boolean(notificationRead),
    }
}

const initialState = {
   alertsData: [],
   todaysAlertsData: [],
   todaysAlertsLoading: true,
   ackUpdatingAlertId: null,
}

export const alertsSlice = createSlice({
  name: ALERTS_KEY,
  initialState,
  reducers: {
    setAlertsData: (state, action) => {
        state.alertsData = Array.isArray(action.payload) ? action.payload : []
    },
    setTodaysAlertsData: (state, action) => {
        state.todaysAlertsData = Array.isArray(action.payload) ? action.payload : []
    },
    setTodaysAlertsLoading: (state, action) => {
        state.todaysAlertsLoading = Boolean(action.payload)
    },
    updateTodaysAlertAck: (state, action) => {
        const { alertId, acknowledged } = action.payload
        updateAlertAckInList(state.todaysAlertsData, alertId, acknowledged)
    },
    updateAlertAck: (state, action) => {
        const { alertId, acknowledged } = action.payload
        updateAlertAckInList(state.alertsData, alertId, acknowledged)
        updateAlertAckInList(state.todaysAlertsData, alertId, acknowledged)
    },
    updateAlertNotificationRead: (state, action) => {
        const { alertId, notificationRead } = action.payload
        updateAlertNotificationReadInList(state.alertsData, alertId, notificationRead)
        updateAlertNotificationReadInList(state.todaysAlertsData, alertId, notificationRead)
    },
    setAckUpdatingAlertId: (state, action) => {
        state.ackUpdatingAlertId =
            action.payload === undefined || action.payload === null ? null : action.payload
    },
  },
})

export const {
    setAlertsData,
    setTodaysAlertsData,
    setTodaysAlertsLoading,
    updateTodaysAlertAck,
    updateAlertAck,
    updateAlertNotificationRead,
    setAckUpdatingAlertId,
} = alertsSlice.actions

export default alertsSlice.reducer

export const getSlice = (rootState) => rootState[ALERTS_KEY]

export const getAllAlerts = createSelector(
    getSlice,
    (slice) => slice?.alertsData ?? []
)
export const getAllTodaysAlerts = createSelector(
    getSlice,
    (slice) => slice?.todaysAlertsData ?? []
)

export const getTodaysAlertsLoading = createSelector(
    getSlice,
    (slice) => slice?.todaysAlertsLoading ?? true
)

export const getAckUpdatingAlertId = createSelector(
    getSlice,
    (slice) => slice?.ackUpdatingAlertId ?? null
)

export const selectAcknowledgedAlerts = createSelector(
    getSlice,
    (slice) => slice?.alertsData?.filter(alert => alert.acknowledged.read)
  );