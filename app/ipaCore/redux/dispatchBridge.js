/** Lets non-React modules (e.g. ticketService) dispatch Redux actions after a component registers the store dispatch. */
let appDispatch = null

export function setAppDispatch(dispatch) {
  appDispatch = typeof dispatch === 'function' ? dispatch : null
}

export function getAppDispatch() {
  return appDispatch
}
