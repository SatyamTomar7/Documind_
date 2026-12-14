import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteDocument,
  getDocument,
  getDocuments,
  getDocumentStatus,
  processDocument,
  retryDocument,
  uploadDocument,
} from './document.api'

export const documentsQueryKey = ['documents'] as const
export const documentListQueryKey = [...documentsQueryKey, 'list'] as const
export const documentStatusQueryKey = [...documentsQueryKey, 'status'] as const

export function useDocuments(page: number, limit = 20) {
  return useQuery({
    queryKey: [...documentListQueryKey, page, limit],
    queryFn: () => getDocuments(page, limit),
  })
}

export function useDocument(documentId: number, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...documentsQueryKey, 'detail', documentId],
    queryFn: () => getDocument(documentId),
  })
}

export function useDocumentStatus(documentId: number, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [...documentStatusQueryKey, documentId],
    queryFn: () => getDocumentStatus(documentId),
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (status === 'completed' || status === 'failed') return false
      return 3_000
    },
  })
}

export function useDocumentMutations() {
  const queryClient = useQueryClient()
  const invalidateLists = () =>
    queryClient.invalidateQueries({ queryKey: documentListQueryKey })

  const upload = useMutation({
    mutationFn: ({
      file,
      onProgress,
    }: {
      file: File
      onProgress?: (progress: number) => void
    }) => uploadDocument(file, onProgress),
    onSuccess: invalidateLists,
  })
  const process = useMutation({ mutationFn: processDocument, onSuccess: invalidateLists })
  const retry = useMutation({ mutationFn: retryDocument, onSuccess: invalidateLists })
  const remove = useMutation({ mutationFn: deleteDocument, onSuccess: invalidateLists })

  return { upload, process, retry, remove }
}
