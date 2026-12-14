import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
} from 'axios'
import { useAuthStore } from '../store/auth.store'
import {
  unwrapApiResponse,
  type ApiEnvelope,
  type AuthTokens,
} from '../types/api.types'

export const apiBaseUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

export const api = axios.create({
  baseURL: apiBaseUrl,
})

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean
}

let refreshPromise: Promise<AuthTokens> | null = null

function refreshTokens(refreshToken: string): Promise<AuthTokens> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<ApiEnvelope<AuthTokens>>(`${apiBaseUrl}/auth/refresh`, { refreshToken })
      .then((response) => {
        const tokens = unwrapApiResponse(response.data)
        useAuthStore.getState().setTokens(tokens)
        return tokens
      })
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

export async function refreshAccessToken(
  previousAccessToken?: string | null,
): Promise<string> {
  const auth = useAuthStore.getState()
  if (
    previousAccessToken !== undefined &&
    auth.accessToken &&
    auth.accessToken !== previousAccessToken
  ) {
    return auth.accessToken
  }

  const refreshToken = auth.refreshToken
  if (!refreshToken) {
    useAuthStore.getState().clear()
    throw new Error('Your session has expired. Please sign in again.')
  }

  try {
    const tokens = await refreshTokens(refreshToken)
    return tokens.accessToken
  } catch (error) {
    useAuthStore.getState().clear()
    throw error
  }
}

api.interceptors.request.use((config) => {
  const accessToken = useAuthStore.getState().accessToken
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableRequestConfig | undefined
    const isAuthRequest =
      config?.url?.includes('/auth/refresh') ||
      config?.url?.includes('/auth/login')

    if (error.response?.status !== 401 || !config || isAuthRequest) {
      return Promise.reject(error)
    }

    if (config._retry) {
      useAuthStore.getState().clear()
      return Promise.reject(error)
    }

    const auth = useAuthStore.getState()
    if (
      auth.accessToken &&
      config.headers.get('Authorization') !== `Bearer ${auth.accessToken}`
    ) {
      config._retry = true
      config.headers.Authorization = `Bearer ${auth.accessToken}`
      return api(config)
    }

    const refreshToken = auth.refreshToken
    if (!refreshToken) {
      useAuthStore.getState().clear()
      return Promise.reject(error)
    }

    config._retry = true

    try {
      const tokens = await refreshTokens(refreshToken)
      useAuthStore.getState().setTokens(tokens)
      config.headers.Authorization = `Bearer ${tokens.accessToken}`
      return api(config)
    } catch (refreshError) {
      useAuthStore.getState().clear()
      return Promise.reject(refreshError)
    }
  },
)

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const payload: unknown = error.response?.data
    if (isRecord(payload) && typeof payload.message === 'string') {
      if (isRecord(payload.data) || Array.isArray(payload.data)) {
        const details = JSON.stringify(payload.data)
        if (details) return `${payload.message} ${details}`
      }
      return payload.message
    }
  }

  if (error instanceof Error && error.message) return error.message
  return fallback
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
