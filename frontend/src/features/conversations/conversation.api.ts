import { api, apiBaseUrl, refreshAccessToken } from '../../lib/api'
import { useAuthStore } from '../../store/auth.store'
import {
  unwrapApiResponse,
  type ApiEnvelope,
  type Conversation,
  type ConversationAnswer,
  type ConversationDetail,
} from '../../types/api.types'

export async function getConversations(): Promise<Conversation[]> {
  const response = await api.get<ApiEnvelope<Conversation[]>>('/conversations')
  return unwrapApiResponse(response.data)
}

export async function createConversation(
  documentId: number,
  title?: string,
): Promise<Conversation> {
  const response = await api.post<ApiEnvelope<Conversation>>('/conversations', {
    documentId,
    title,
  })
  return unwrapApiResponse(response.data)
}

export async function getConversation(
  conversationId: number,
  options: { limit?: number; beforeId?: number } = {},
): Promise<ConversationDetail> {
  const response = await api.get<ApiEnvelope<ConversationDetail>>(
    `/conversations/${conversationId}`,
    { params: options },
  )
  return unwrapApiResponse(response.data)
}

export async function askQuestion(
  conversationId: number,
  content: string,
): Promise<ConversationAnswer> {
  const response = await api.post<ApiEnvelope<ConversationAnswer>>(
    `/conversations/${conversationId}/messages/ask`,
    { content },
  )
  return unwrapApiResponse(response.data)
}

export async function deleteConversation(conversationId: number): Promise<void> {
  const response = await api.delete<{ success: boolean; message?: string }>(
    `/conversations/${conversationId}`,
  )

  if (!response.data.success) {
    throw new Error(response.data.message ?? 'Could not delete the conversation.')
  }
}

export type StreamHandlers = {
  onChunk: (chunk: string) => void
  onDone: (metadata?: Record<string, unknown>) => void
  onError: (error: Error) => void
}

export async function streamDocumentQuestion(
  documentId: number,
  question: string,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const normalizedQuestion = question.trim()
  if (normalizedQuestion.length === 0 || normalizedQuestion.length > 10_000) {
    handlers.onError(new Error('Question must contain 1 to 10,000 characters.'))
    return
  }
  if (signal?.aborted) return

  let terminalFrameReceived = false

  const sendRequest = (accessToken: string | null) => {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
    return fetch(`${apiBaseUrl}/documents/${documentId}/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ question: normalizedQuestion }),
      signal,
    })
  }

  const onError = (error: Error) => {
    if (terminalFrameReceived || signal?.aborted) return
    terminalFrameReceived = true
    handlers.onError(error)
  }

  const onDone = (metadata?: Record<string, unknown>) => {
    if (terminalFrameReceived || signal?.aborted) return
    terminalFrameReceived = true
    handlers.onDone(metadata)
  }

  try {
    const initialAccessToken = useAuthStore.getState().accessToken
    let response = await sendRequest(initialAccessToken)
    if (response.status === 401) {
      const accessToken = await refreshAccessToken(initialAccessToken)
      response = await sendRequest(accessToken)
    }

    if (!response.ok) {
      const message = await readErrorMessage(response)
      onError(new Error(message ?? `Streaming failed with status ${response.status}.`))
      return
    }
    if (!response.body) {
      onError(new Error('Streaming response has no body.'))
      return
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let eventName = ''
    let dataLines: string[] = []

    const dispatchFrame = () => {
      const frameEvent = eventName
      const frameData = dataLines.join('\n')
      eventName = ''
      dataLines = []
      if (terminalFrameReceived || (!frameEvent && !frameData)) return

      let payload: unknown
      try {
        payload = frameData ? JSON.parse(frameData) : null
      } catch {
        if (frameEvent === 'done') {
          onDone()
        } else if (frameEvent === 'error') {
          onError(new Error(frameData || 'The document stream failed.'))
        } else if (frameEvent === 'chunk') {
          handlers.onChunk(frameData)
        } else {
          onError(new Error('Received an invalid streaming response.'))
        }
        return
      }

      const metadata = isRecord(payload) ? payload : undefined
      if (frameEvent === 'error' || metadata?.type === 'error') {
        onError(
          new Error(
            typeof metadata?.message === 'string'
              ? metadata.message
              : frameData || 'The document stream failed.',
          ),
        )
      } else if (
        frameEvent === 'done' ||
        metadata?.type === 'done' ||
        Boolean(metadata?.done)
      ) {
        onDone(metadata)
      } else if (metadata && typeof metadata.chunk === 'string') {
        handlers.onChunk(metadata.chunk)
      } else if (frameEvent === 'chunk' && typeof payload === 'string') {
        handlers.onChunk(payload)
      } else if (frameData) {
        onError(new Error('Received an invalid streaming response.'))
      }
    }

    const processLine = (line: string) => {
      const normalizedLine = line.endsWith('\r') ? line.slice(0, -1) : line
      if (normalizedLine === '') {
        dispatchFrame()
        return
      }
      if (normalizedLine.startsWith(':')) return

      const separator = normalizedLine.indexOf(':')
      const field =
        separator === -1 ? normalizedLine : normalizedLine.slice(0, separator)
      let value = separator === -1 ? '' : normalizedLine.slice(separator + 1)
      if (value.startsWith(' ')) value = value.slice(1)
      if (field === 'event') eventName = value
      if (field === 'data') dataLines.push(value)
    }

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) processLine(line)
    }

    buffer += decoder.decode()
    if (buffer) processLine(buffer)
    if (eventName || dataLines.length > 0) dispatchFrame()

    if (!terminalFrameReceived && !signal?.aborted) {
      onError(new Error('The document stream ended without a completion event.'))
    }
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) return
    onError(error instanceof Error ? error : new Error('The document stream failed.'))
  }
}

async function readErrorMessage(response: Response): Promise<string | null> {
  try {
    const payload: unknown = await response.json()
    if (isRecord(payload) && typeof payload.message === 'string') {
      return payload.message
    }
  } catch {
    return null
  }

  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}
