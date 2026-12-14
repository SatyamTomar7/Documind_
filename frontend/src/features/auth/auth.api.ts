import { api } from '../../lib/api'
import {
  unwrapApiResponse,
  type ApiEnvelope,
  type AuthResponse,
  type User,
} from '../../types/api.types'

export async function login(email: string, password: string): Promise<AuthResponse> {
  const response = await api.post<ApiEnvelope<AuthResponse>>('/auth/login', {
    email,
    password,
  })

  return unwrapApiResponse(response.data)
}

export async function register(
  name: string,
  email: string,
  password: string,
): Promise<User> {
  const response = await api.post<ApiEnvelope<User>>('/users', {
    name,
    email,
    password,
  })

  return unwrapApiResponse(response.data)
}

export async function getCurrentUser(): Promise<User> {
  const response = await api.get<ApiEnvelope<User>>('/users/me')
  return unwrapApiResponse(response.data)
}
