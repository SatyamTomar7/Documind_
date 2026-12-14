import { zodResolver } from '@hookform/resolvers/zod'
import { MessageSquare, Plus, Send, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import ReactMarkdown from 'react-markdown'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  useConversation,
  useConversationMutations,
  useConversations,
} from '../features/conversations/conversation.hooks'
import type { Conversation } from '../features/conversations/conversation.types'
import { getApiErrorMessage } from '../lib/api'

const createSchema = z.object({
  documentId: z.coerce.number().int().positive('Enter a valid document ID'),
  title: z.string().trim().max(255).optional(),
})

const questionSchema = z.object({
  content: z.string().trim().min(1, 'Enter a question').max(10_000),
})

type CreateValues = z.infer<typeof createSchema>
type QuestionValues = z.infer<typeof questionSchema>

export function ConversationsPage() {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const { data: conversations, isLoading, isError } = useConversations()
  const detail = useConversation(selectedId)
  const { create, ask, remove } = useConversationMutations()
  const createForm = useForm<z.input<typeof createSchema>, unknown, CreateValues>({
    resolver: zodResolver(createSchema),
  })
  const questionForm = useForm<QuestionValues>({ resolver: zodResolver(questionSchema) })

  const selectedConversation = detail.data?.pages[0]?.conversation
  const messages = useMemo(
    () =>
      detail.data?.pages
        .flatMap((page) => page.messages)
        .sort((left, right) => left.id - right.id) ?? [],
    [detail.data],
  )

  const onCreate = async (values: CreateValues) => {
    setErrorMessage(null)
    try {
      const conversation = await create.mutateAsync(values)
      setSelectedId(conversation.id)
      questionForm.reset()
      createForm.reset()
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not create the conversation.')
      setErrorMessage(message)
      toast.error(message)
    }
  }

  const onAsk = async (values: QuestionValues) => {
    if (selectedId === null) return
    setErrorMessage(null)

    try {
      await ask.mutateAsync({ conversationId: selectedId, content: values.content })
      questionForm.reset()
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not generate an answer.')
      setErrorMessage(message)
      toast.error(message)
    }
  }

  const onDelete = async (conversation: Conversation) => {
    setErrorMessage(null)
    try {
      await remove.mutateAsync(conversation.id)
      if (selectedId === conversation.id) setSelectedId(null)
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not delete this conversation.')
      setErrorMessage(message)
      toast.error(message)
    }
  }

  return (
    <section className="mx-auto max-w-7xl">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
          Ask your knowledge base
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Conversations</h1>
      </div>

      {errorMessage && (
        <p className="mt-6 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
          {errorMessage}
        </p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[20rem_1fr]">
        <aside className="space-y-4">
          <form
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
            onSubmit={createForm.handleSubmit(onCreate)}
          >
            <div className="flex items-center gap-2 text-sm font-medium">
              <Plus size={17} />
              New conversation
            </div>
            <input
              className="auth-input mt-4 font-mono"
              placeholder="Document ID"
              type="number"
              {...createForm.register('documentId')}
            />
            {createForm.formState.errors.documentId && (
              <p className="mt-2 text-xs text-rose-300">
                {createForm.formState.errors.documentId.message}
              </p>
            )}
            <input
              className="auth-input mt-3"
              placeholder="Optional title"
              {...createForm.register('title')}
            />
            <button className="auth-button mt-4" disabled={create.isPending} type="submit">
              {create.isPending ? 'Creating…' : 'Create conversation'}
            </button>
          </form>

          <div className="space-y-2">
            {isLoading && <div className="h-20 animate-pulse rounded-2xl bg-slate-900/60" />}
            {isError && (
              <p className="px-2 text-sm text-rose-300">Unable to load conversations.</p>
            )}
            {conversations?.map((conversation) => (
              <ConversationRow
                conversation={conversation}
                key={conversation.id}
                onDelete={() => void onDelete(conversation)}
                onSelect={() => setSelectedId(conversation.id)}
                selected={conversation.id === selectedId}
              />
            ))}
            {!isLoading && !isError && conversations?.length === 0 && (
              <p className="px-2 text-sm text-slate-500">No conversations yet.</p>
            )}
          </div>
        </aside>

        <section className="flex min-h-[34rem] flex-col rounded-2xl border border-slate-800 bg-slate-900/40">
          {selectedId === null ? (
            <div className="flex flex-1 items-center justify-center px-6 text-center">
              <div>
                <MessageSquare className="mx-auto text-slate-600" size={32} />
                <p className="mt-4 text-slate-400">Select a conversation to begin.</p>
              </div>
            </div>
          ) : detail.isLoading ? (
            <div className="m-6 h-24 animate-pulse rounded-xl bg-slate-800" />
          ) : detail.isError ? (
            <p className="p-6 text-rose-300">Unable to load this conversation.</p>
          ) : selectedConversation ? (
            <>
              <header className="border-b border-slate-800 px-6 py-5">
                <h2 className="font-semibold">
                  {selectedConversation.title ?? 'Conversation'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Document <span className="font-mono">{selectedConversation.documentId}</span>
                </p>
              </header>
              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {detail.hasNextPage && (
                  <button
                    className="text-sm text-cyan-300 hover:text-cyan-200 disabled:opacity-50"
                    disabled={detail.isFetchingNextPage}
                    onClick={() => void detail.fetchNextPage()}
                    type="button"
                  >
                    {detail.isFetchingNextPage ? 'Loading older messages…' : 'Load older messages'}
                  </button>
                )}
                {messages.map((message) => (
                  <div
                    className={message.role === 'user' ? 'ml-auto max-w-xl' : 'max-w-2xl'}
                    key={message.id}
                  >
                    <p className="mb-1 text-xs uppercase tracking-wider text-slate-600">
                      {message.role}
                    </p>
                    <div
                      className={
                        message.role === 'user'
                          ? 'rounded-2xl rounded-br-sm bg-cyan-400 px-4 py-3 text-slate-950'
                          : 'rounded-2xl rounded-bl-sm bg-slate-800 px-4 py-3 text-slate-200'
                      }
                    >
                      {message.role === 'assistant' ? (
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                      ) : (
                        message.content
                      )}
                    </div>
                  </div>
                ))}
                {ask.isPending && (
                  <div className="max-w-2xl">
                    <p className="mb-1 text-xs uppercase tracking-wider text-slate-600">
                      assistant
                    </p>
                    <div className="rounded-2xl rounded-bl-sm bg-slate-800 px-4 py-3 text-slate-400">
                      Generating answer…
                    </div>
                  </div>
                )}
              </div>
              <form
                className="border-t border-slate-800 p-4"
                onSubmit={questionForm.handleSubmit(onAsk)}
              >
                <div className="flex gap-3">
                  <textarea
                    className="auth-input min-h-12 resize-y"
                    maxLength={10_000}
                    placeholder="Ask a question about this document…"
                    {...questionForm.register('content')}
                  />
                  <button
                    aria-label="Send question"
                    className="self-end rounded-xl bg-cyan-400 p-3 text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                    disabled={ask.isPending}
                    type="submit"
                  >
                    <Send size={18} />
                  </button>
                </div>
                {questionForm.formState.errors.content && (
                  <p className="mt-2 text-xs text-rose-300">
                    {questionForm.formState.errors.content.message}
                  </p>
                )}
              </form>
            </>
          ) : (
            <p className="p-6 text-slate-400">Unable to load this conversation.</p>
          )}
        </section>
      </div>
    </section>
  )
}

function ConversationRow({
  conversation,
  onDelete,
  onSelect,
  selected,
}: {
  conversation: Conversation
  onDelete: () => void
  onSelect: () => void
  selected: boolean
}) {
  return (
    <div
      className={`flex items-center gap-2 rounded-xl border p-3 ${selected ? 'border-cyan-400/40 bg-cyan-400/10' : 'border-slate-800 bg-slate-900/40'}`}
    >
      <button className="min-w-0 flex-1 text-left" onClick={onSelect} type="button">
        <p className="truncate text-sm font-medium text-slate-200">
          {conversation.title ?? 'Conversation'}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Document <span className="font-mono">{conversation.documentId}</span>
        </p>
      </button>
      <button
        aria-label={`Delete ${conversation.title ?? 'conversation'}`}
        className="rounded-lg p-2 text-slate-500 hover:bg-rose-400/10 hover:text-rose-300"
        onClick={onDelete}
        type="button"
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}
