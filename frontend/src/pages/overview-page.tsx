import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Activity, Play, Search } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getHealth } from '../api/health.api'
import {
  investigateDocuments,
  runDocumentWorkflow,
} from '../features/documents/document.api'
import { getApiErrorMessage } from '../lib/api'
import type {
  DocumentInvestigationResponse,
  DocumentWorkflowResponse,
  FailedDocumentDetail,
} from '../types/api.types'

const investigationSchema = z.object({
  goal: z.string().trim().min(1, 'Enter an investigation goal'),
})

type InvestigationValues = z.infer<typeof investigationSchema>

export function OverviewPage() {
  const [workflowResult, setWorkflowResult] =
    useState<DocumentWorkflowResponse | null>(null)
  const [investigationResult, setInvestigationResult] =
    useState<DocumentInvestigationResponse | null>(null)
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth })
  const workflow = useMutation({
    mutationFn: runDocumentWorkflow,
    onSuccess: setWorkflowResult,
    onError: (error) => toast.error(getApiErrorMessage(error, 'Could not run the workflow.')),
  })
  const investigation = useMutation({
    mutationFn: investigateDocuments,
    onSuccess: setInvestigationResult,
    onError: (error) =>
      toast.error(getApiErrorMessage(error, 'Could not investigate documents.')),
  })
  const form = useForm<InvestigationValues>({
    resolver: zodResolver(investigationSchema),
  })

  const onInvestigate = (values: InvestigationValues) => {
    investigation.mutate(values.goal, { onSuccess: () => form.reset() })
  }

  return (
    <section className="mx-auto max-w-5xl">
      <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-400">
        Workspace overview
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight">
        Understand more. Search less.
      </h1>
      <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-400">
        Your document workspace is ready for uploads, grounded answers, and focused
        conversations.
      </p>

      <div className="mt-8 inline-flex items-center gap-2 rounded-full border border-slate-800 px-3 py-2 text-sm text-slate-300">
        <Activity
          className={health.data?.success ? 'text-emerald-400' : 'text-slate-500'}
          size={16}
        />
        {health.isLoading
          ? 'Checking API…'
          : health.data?.success
            ? health.data.message ?? 'API connected'
            : 'API unavailable'}
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
          <div className="flex items-center gap-3">
            <Play className="text-cyan-300" size={18} />
            <h2 className="font-semibold">Document workflow</h2>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Run the available document workflow for your account.
          </p>
          <button
            className="auth-button mt-5"
            disabled={workflow.isPending}
            onClick={() => workflow.mutate()}
            type="button"
          >
            {workflow.isPending ? 'Running…' : 'Run workflow'}
          </button>
          {workflowResult && <WorkflowResultPanel result={workflowResult} />}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
          <div className="flex items-center gap-3">
            <Search className="text-cyan-300" size={18} />
            <h2 className="font-semibold">Investigate documents</h2>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            Describe a goal for the document investigation.
          </p>
          <form className="mt-5" onSubmit={form.handleSubmit(onInvestigate)}>
            <textarea
              className="auth-input min-h-24 resize-y"
              placeholder="Investigation goal"
              {...form.register('goal')}
            />
            {form.formState.errors.goal && (
              <p className="mt-2 text-xs text-rose-300">
                {form.formState.errors.goal.message}
              </p>
            )}
            <button
              className="auth-button mt-3"
              disabled={investigation.isPending}
              type="submit"
            >
              {investigation.isPending ? 'Investigating…' : 'Investigate'}
            </button>
          </form>
          {investigationResult && (
            <InvestigationResultPanel result={investigationResult} />
          )}
        </section>
      </div>
    </section>
  )
}

function WorkflowResultPanel({ result }: { result: DocumentWorkflowResponse }) {
  return (
    <div className="mt-5 space-y-4 rounded-xl bg-slate-950 p-4 text-sm">
      {result.summary && <p className="leading-6 text-slate-300">{result.summary}</p>}
      {typeof result.totalDocuments === 'number' && (
        <p className="text-xs text-slate-400">
          Total documents: <span className="font-mono">{result.totalDocuments}</span>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <ResultCount label="Failed" count={result.failedDocuments?.length} />
        <ResultCount label="Pending" count={result.pendingDocuments?.length} />
        <ResultCount label="Processing" count={result.processingDocuments?.length} />
        <ResultCount label="Completed" count={result.completedDocuments?.length} />
      </div>
      {result.failedDocuments && result.failedDocuments.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rose-300">
            Failed documents
          </h3>
          <ul className="mt-2 space-y-2">
            {result.failedDocuments.map((document) => (
              <li className="text-slate-300" key={document.id}>
                {document.originalName}
                <span className="ml-2 font-mono text-xs text-slate-500">
                  ID {document.id}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.failedDocumentDetails?.map((document) => (
        <FailedDocumentDetails document={document} key={document.id} />
      ))}
    </div>
  )
}

function InvestigationResultPanel({
  result,
}: {
  result: DocumentInvestigationResponse
}) {
  return (
    <div className="mt-5 space-y-4 rounded-xl bg-slate-950 p-4 text-sm">
      {result.summary && <p className="leading-6 text-slate-300">{result.summary}</p>}
      {typeof result.documentsInvestigated === 'number' && (
        <p className="text-xs text-slate-400">
          Documents investigated:{' '}
          <span className="font-mono">{result.documentsInvestigated}</span>
        </p>
      )}
      <StringList title="Findings" items={result.findings} />
      <StringList title="Recommendations" items={result.recommendations} />
      <StringList title="Tools used" items={result.toolsUsed} />
    </div>
  )
}

function ResultCount({ label, count }: { label: string; count?: number }) {
  if (count === undefined) return null
  return (
    <p className="rounded-lg bg-slate-900 px-2 py-2 text-slate-400">
      {label}: <span className="font-mono text-slate-200">{count}</span>
    </p>
  )
}

function StringList({ title, items }: { title: string; items?: string[] }) {
  if (!items || items.length === 0) return null
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-300">
        {items.map((item, index) => (
          <li key={`${title}-${index}`}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

function FailedDocumentDetails({ document }: { document: FailedDocumentDetail }) {
  return (
    <details className="rounded-lg border border-slate-800 p-3">
      <summary className="cursor-pointer text-xs text-slate-300">
        Details for {document.originalName} (ID {document.id})
      </summary>
      {document.detailsError && (
        <p className="mt-2 text-xs text-rose-300">{document.detailsError}</p>
      )}
      {document.details !== undefined && document.details !== null && (
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-slate-400">
          {formatUnknown(document.details)}
        </pre>
      )}
    </details>
  )
}

function formatUnknown(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    return 'Details could not be displayed.'
  }
}
