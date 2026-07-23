import { useEffect } from 'react'
import { useDispatch } from 'react-redux'

import { setAppDispatch } from './dispatchBridge'

/** Mount once in a long-lived shell component (HeaderBar) so services can dispatch ticket/notification sync actions. */
export function useRegisterAppDispatch() {
  const dispatch = useDispatch()
  useEffect(() => {
    setAppDispatch(dispatch)
    return () => setAppDispatch(null)
  }, [dispatch])
}
