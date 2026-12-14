import { useEffect, useRef, useState, type FormEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { useDocument } from '../features/documents/document.hooks'
import { streamDocumentQuestion } from '../features/conversations/conversation.api'
import { getApiErrorMessage } from '../lib/api'

const quickAskSchema = z.object({
  question: z.string().trim().min(1, 'Enter a question').max(10_000),
})

export function DocumentDetailPage() {
  const { id } = useParams()
  const documentId = Number(id)
  const isValidId = Number.isSafeInteger(documentId) && documentId > 0
  const documentQuery = useDocument(documentId, isValidId)
  const controllerRef = useRef<AbortController | null>(null)
  const previousDocumentIdRef = useRef(documentId)
  const [isStreaming, setIsStreaming] = useState(false)
  const [answer, setAnswer] = useState('')
  const [metadata, setMetadata] = useState<Record<string, unknown> | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [questionError, setQuestionError] = useState<string | null>(null)

  useEffect(() => {
    if (previousDocumentIdRef.current !== documentId) {
      previousDocumentIdRef.current = documentId
      setIsStreaming(false)
      setAnswer('')
      setMetadata(null)
      setErrorMessage(null)
      setQuestion('')
      setQuestionError(null)
    }

    return () => {
      const controller = controllerRef.current
      controllerRef.current = null
      controller?.abort()
    }
  }, [documentId])

  const onAsk = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isValidId || !documentQuery.data) return
    const validation = quickAskSchema.safeParse({ question })
    if (!validation.success) {
      setQuestionError(validation.error.issues[0]?.message ?? 'Enter a question.')
      return
    }

    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setIsStreaming(true)
    setErrorMessage(null)
    setQuestionError(null)
    setAnswer('')
    setMetadata(null)

    try {
      await streamDocumentQuestion(
        documentId,
        validation.data.question,
        {
          onChunk: (chunk) => setAnswer((current) => current + chunk),
          onDone: (result) => {
            setMetadata(result ?? null)
            setQuestion('')
          },
          onError: (error) => {
            setErrorMessage(error.message)
            toast.error(error.message)
          },
        },
        controller.signal,
      )
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = getApiErrorMessage(error, 'Could not stream an answer.')
        setErrorMessage(message)
        toast.error(message)
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setIsStreaming(false)
      }
    }
  }

  const stopStreaming = () => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setIsStreaming(false)
  }

  if (!isValidId) {
    return <p className="text-rose-300">Invalid document ID.</p>
  }

  return (
    <section className="mx-auto max-w-4xl">
      <Link
        className="text-sm text-cyan-300 hover:text-cyan-200"
        to="/app/documents"
      >
        Back to documents
      </Link>

      {documentQuery.isLoading ? (
        <div className="mt-8 h-24 animate-pulse rounded-2xl bg-slate-900/60" />
      ) : documentQuery.isError ? (
        <p className="mt-8 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          {getApiErrorMessage(documentQuery.error, 'Unable to load this document.')}
        </p>
      ) : documentQuery.data ? (
        <>
          <div className="mt-8">
            <p className="font-mono text-xs text-slate-500">Document {documentId}</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              {documentQuery.data.originalName}
            </h1>
          </div>

          <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
            <h2 className="text-xl font-semibold">Quick Ask</h2>
            <p className="mt-2 text-sm text-slate-400">History is not saved.</p>

            <form className="mt-5" onSubmit={(event) => void onAsk(event)}>
              <textarea
                className="auth-input min-h-32 resize-y"
                disabled={isStreaming}
                maxLength={10_000}
                placeholder="Ask a question about this document…"
                value={question}
                onChange={(event) => {
                  setQuestion(event.target.value)
                  setQuestionError(null)
                }}
              />
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span aria-live="polite">{question.length.toLocaleString()} / 10,000</span>
                {questionError && (
                  <span className="text-rose-300">
                    {questionError}
                  </span>
                )}
              </div>

              <div className="mt-4 flex justify-end">
                {isStreaming ? (
                  <button
                    className="rounded-xl border border-rose-400/40 px-4 py-2 text-sm font-medium text-rose-300 hover:bg-rose-400/10"
                    onClick={stopStreaming}
                    type="button"
                  >
                    Stop
                  </button>
                ) : (
                  <button className="auth-button max-w-40" type="submit">
                    Ask
                  </button>
                )}
              </div>
            </form>

            {errorMessage && (
              <p className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
                {errorMessage}
              </p>
            )}

            {(answer || isStreaming) && (
              <div className="mt-6 rounded-xl bg-slate-950 p-5 text-slate-200">
                {answer ? (
                  <ReactMarkdown>{answer}</ReactMarkdown>
                ) : (
                  <p className="text-sm text-slate-400">Generating answer…</p>
                )}
              </div>
            )}

            {metadata && <SourcesDetails metadata={metadata} />}
          </section>
        </>
      ) : null}
    </section>
  )
}

function SourcesDetails({ metadata }: { metadata: Record<string, unknown> }) {
  const sourcesValue = metadata.sources
  const sources = Array.isArray(sourcesValue)
    ? sourcesValue
    : sourcesValue === undefined || sourcesValue === null
      ? []
      : [sourcesValue]

  return (
    <details className="mt-5 rounded-xl border border-slate-800 p-4">
      <summary className="cursor-pointer text-sm font-medium text-slate-300">
        Sources ({sources.length})
      </summary>
      {sources.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No source details were returned.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {sources.map((source, index) => (
            <li
              className="rounded-lg bg-slate-950 p-3"
              key={`source-${index}`}
            >
              <pre className="whitespace-pre-wrap break-words text-xs leading-5 text-slate-400">
                {formatUnknown(source)}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function formatUnknown(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return 'Source details could not be displayed.'
  }
}
