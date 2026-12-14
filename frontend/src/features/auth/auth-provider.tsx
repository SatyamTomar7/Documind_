import { useEffect, type ReactNode } from 'react'
import { toast } from 'sonner'
import { getApiErrorMessage } from '../../lib/api'
import { getCurrentUser } from './auth.api'
import { useAuthStore } from '../../store/auth.store'

export function AuthProvider({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((state) => state.accessToken)
  const setUser = useAuthStore((state) => state.setUser)

  useEffect(() => {
    if (!accessToken) return

    let active = true
    const requestToken = accessToken

    void getCurrentUser()
      .then((user) => {
        if (active) setUser(user)
      })
      .catch((error: unknown) => {
        if (active && useAuthStore.getState().accessToken === requestToken) {
          toast.error(
            getApiErrorMessage(error, 'Unable to verify the current account.'),
          )
        }
      })

    return () => {
      active = false
    }
  }, [accessToken, setUser])

  return children
}
