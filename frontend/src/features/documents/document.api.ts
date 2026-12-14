import { api } from '../../lib/api'
import {
  unwrapApiResponse,
  type ApiEnvelope,
  type DocumentItem,
  type DocumentInvestigationResponse,
  type DocumentListResponse,
  type DocumentStatusResponse,
  type DocumentWorkflowResponse,
} from '../../types/api.types'

export async function getDocuments(page = 1, limit = 20): Promise<DocumentListResponse> {
  const response = await api.get<ApiEnvelope<DocumentListResponse>>('/fetchdoc', {
    params: { page, limit },
  })
  return unwrapApiResponse(response.data)
}

export async function getDocument(documentId: number): Promise<DocumentItem> {
  const response = await api.get<ApiEnvelope<DocumentItem>>(`/documents/${documentId}`)
  return unwrapApiResponse(response.data)
}

export async function getDocumentStatus(
  documentId: number,
): Promise<DocumentStatusResponse> {
  const response = await api.get<ApiEnvelope<DocumentStatusResponse>>(
    `/documents/${documentId}/status`,
  )
  return unwrapApiResponse(response.data)
}

export async function uploadDocument(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<DocumentItem> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await api.post<ApiEnvelope<DocumentItem>>('/documents', formData, {
    onUploadProgress: (event) => {
      if (event.total) {
        onProgress?.(Math.round((event.loaded / event.total) * 100))
      }
    },
  })
  return unwrapApiResponse(response.data)
}

export async function processDocument(documentId: number): Promise<string> {
  const response = await api.post<ApiEnvelope<{ text: string }>>(
    `/documents/${documentId}/process`,
    undefined,
    { timeout: 310_000 },
  )
  return unwrapApiResponse(response.data).text
}

export async function retryDocument(documentId: number): Promise<string> {
  const response = await api.post<ApiEnvelope<{ text: string }>>(
    `/documents/${documentId}/retry`,
    undefined,
    { timeout: 310_000 },
  )
  return unwrapApiResponse(response.data).text
}

export async function deleteDocument(documentId: number): Promise<DocumentItem> {
  const response = await api.delete<ApiEnvelope<DocumentItem>>(
    `/documents/${documentId}`,
  )
  return unwrapApiResponse(response.data)
}

export async function runDocumentWorkflow(): Promise<DocumentWorkflowResponse> {
  const response = await api.get<ApiEnvelope<DocumentWorkflowResponse>>(
    '/documents/workflow',
  )
  return unwrapApiResponse(response.data)
}

export async function investigateDocuments(
  goal: string,
): Promise<DocumentInvestigationResponse> {
  const response = await api.post<ApiEnvelope<DocumentInvestigationResponse>>(
    '/documents/investigate',
    { goal },
  )
  return unwrapApiResponse(response.data)
}
