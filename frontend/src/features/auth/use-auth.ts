import { useCallback } from 'react'
import { login, register } from './auth.api'
import { useAuthStore } from '../../store/auth.store'

export function useAuth() {
  const user = useAuthStore((state) => state.user)
  const accessToken = useAuthStore((state) => state.accessToken)
  const setSession = useAuthStore((state) => state.setSession)
  const clear = useAuthStore((state) => state.clear)

  const signIn = useCallback(
    async (email: string, password: string) => {
      setSession(await login(email, password))
    },
    [setSession],
  )

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      await register(name, email, password)
    },
    [],
  )

  const signOut = useCallback(() => clear(), [clear])

  return {
    user,
    isAuthenticated: Boolean(accessToken),
    signIn,
    signUp,
    signOut,
  }
}
