export type StandardSuccessResponse<T> = {
  success: true
  statusCode: number
  message: string
  data: T
}

export type ConversationSuccessResponse<T> = {
  success: true
  message?: string
  data: T
}

export type ApiErrorPayload = {
  success: false
  statusCode: number
  message: string
  data: unknown | null
}

export type ApiEnvelope<T> =
  | StandardSuccessResponse<T>
  | ConversationSuccessResponse<T>

export type User = {
  id: number
  name: string
  email: string
  createdAt?: string
}

export type AuthTokens = {
  accessToken: string
  refreshToken: string
}

export type AuthResponse = AuthTokens & {
  user: User
}

export type DocumentStatus = 'pending' | 'processing' | 'completed' | 'failed'

export type DocumentItem = {
  id: number
  userId: number
  originalName: string
  storageKey: string
  mimeType: string
  size: number
  status: DocumentStatus
  createdAt: string
  updatedAt: string
}

export type DocumentStatusResponse = Pick<
  DocumentItem,
  'id' | 'originalName' | 'status' | 'updatedAt'
>

export type DocumentListResponse = {
  documents: DocumentItem[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export type DocumentWorkflowDocument = {
  id: number
  originalName: string
  mimeType: string
  size: number
  status: DocumentStatus
  createdAt: string
}

export type FailedDocumentDetail = DocumentWorkflowDocument & {
  details?: unknown
  detailsError?: string | null
}

export type DocumentWorkflowResponse = {
  summary?: string
  totalDocuments?: number
  failedDocuments?: DocumentWorkflowDocument[]
  pendingDocuments?: DocumentWorkflowDocument[]
  processingDocuments?: DocumentWorkflowDocument[]
  completedDocuments?: DocumentWorkflowDocument[]
  failedDocumentDetails?: FailedDocumentDetail[]
}

export type DocumentInvestigationResponse = {
  summary?: string
  findings?: string[]
  recommendations?: string[]
  documentsInvestigated?: number
  toolsUsed?: string[]
}

export type Conversation = {
  id: number
  userId: number
  documentId: number
  title: string | null
  createdAt: string
  updatedAt: string
}

export type Message = {
  id: number
  conversationId: number
  role: 'user' | 'assistant'
  content: string
  status: 'pending' | 'completed' | 'failed'
  createdAt: string
}

export type ConversationDetail = {
  conversation: Conversation
  messages: Message[]
  pagination: {
    limit: number
    beforeId: number | null
    hasMore: boolean
    nextBeforeId: number | null
  }
}

export type Citation = {
  source: number
  chunkIndex: number
}

export type ConversationAnswer = {
  userMessage: Message
  assistantMessage: Message
  citations: Citation[]
  grounded: boolean
  sources?: unknown
}

export function unwrapApiResponse<T>(
  envelope: ApiEnvelope<T> | ApiErrorPayload,
): T {
  if (!envelope.success) {
    const details =
      typeof envelope.data === 'object' && envelope.data !== null
        ? JSON.stringify(envelope.data)
        : undefined
    throw new Error(
      details
        ? `${envelope.message} ${details}`
        : envelope.message || 'The API request failed.',
    )
  }

  if (!('data' in envelope) || envelope.data === null) {
    throw new Error('The API response did not include data.')
  }

  return envelope.data
}
