import { generateTextWithFallback } from "./llm.services";
export type WorkflowSummaryInput = {
  totalDocuments: number;
  failedCount: number;
  pendingCount: number;
  processingCount: number;
  completedCount: number;
};

export const buildWorkflowSummaryPrompt = (
  input: WorkflowSummaryInput,
): string => {
  return `
You are summarizing a document management workflow.

Use only the following verified statistics:
- Total documents: ${input.totalDocuments}
- Failed documents: ${input.failedCount}
- Pending documents: ${input.pendingCount}
- Processing documents: ${input.processingCount}
- Completed documents: ${input.completedCount}

Write a concise summary in 2-3 sentences.
Do not invent document names, causes of failure, or other facts.
Report pending and processing counts separately; never describe pending documents as processing.
Mention any documents that may need attention.
`;
};
export const generateWorkflowSummary = async (
  input: WorkflowSummaryInput,
): Promise<string> => {
  const prompt = buildWorkflowSummaryPrompt(input);
  return generateTextWithFallback(prompt);
};