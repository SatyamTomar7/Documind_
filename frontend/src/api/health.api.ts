import { api } from '../lib/api'

export type HealthResponse = {
  success: boolean
  message?: string
}

export async function getHealth(): Promise<HealthResponse> {
  const response = await api.get<HealthResponse>('/health')
  return response.data
}
