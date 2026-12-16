import OpenAI from "openai";
import Groq from "groq-sdk";
import {
  gemini,
  GEMINI_MODEL,
  groq,
  GROQ_MODEL,
  OPENAI_MODEL,
  openai,
  runWithLlmFallback,
  toGroqTools,
  toOpenAITools,
} from "../services/llm.services";
import { documentTools } from "../tools/document.tools";
import {
  executeToolResult,
  type ToolExecutionResult,
} from "../tools/tool.executor";
import type { Content, Part, FunctionCallingConfigMode } from "@google/genai";
export type DocumentInvestigationInput = {
  userId: number;
  goal: string;
};

export type DocumentInvestigationResult = {
  summary: string;
  findings: string[];
  recommendations: string[];
  documentsInvestigated: number;
  toolsUsed: string[];
};

const DOCUMENT_INVESTIGATION_PROMPT = `
You are DocuMind's Document Investigation Agent.

Your goal is to investigate the authenticated user's documents
and identify documents that may require attention.

Rules:
- Use only the provided document tools.
- Investigate based on actual tool results.
- Inspect failed documents using getDocumentDetails when useful.
- Use getDocumentStatus when additional status verification is needed.
- Do not invent document information or failure reasons.
- Do not assume that processing documents are stuck.
- If information is unavailable, clearly state that.
- Never modify or delete documents.
- Finish when sufficient evidence has been collected.
- Return a concise investigation report.
- The final response must be valid JSON with exactly these fields:
  summary, findings, recommendations, documentsInvestigated.
- summary must be a string.
- findings and recommendations must be arrays of strings.
- documentsInvestigated must be a non-negative integer.
- documentsInvestigated counts unique documents inspected, not tool calls.
- Do not include markdown code fences around the JSON.
`.trim();

const MAX_TOOL_ROUNDS = 5;

const runGeminiInvestigation = async (
  input: DocumentInvestigationInput,
): Promise<DocumentInvestigationResult> => {
  const { userId, goal } = input;

  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw new Error("Invalid authenticated user ID");
  }

  if (!goal.trim()) {
    throw new Error("Investigation goal cannot be empty");
  }

  let contents: Content[] = [
    {
      role: "user",
      parts: [{ text: goal.trim() }],
    },
  ];

  const toolsUsed = new Set<string>();
  const investigatedDocumentIds = new Set<number>();
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await gemini.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction: DOCUMENT_INVESTIGATION_PROMPT,
        temperature: 0,
        tools: [
          {
            functionDeclarations: [...documentTools],
          },
        ],
        toolConfig: {
          functionCallingConfig: {
            mode: "AUTO" as FunctionCallingConfigMode,
          },
        },
      },
    });

    const functionCalls = response.functionCalls ?? [];

    // No tool calls means Gemini has produced its final response.
    if (functionCalls.length === 0) {
      const rawResponse = response.text?.trim();

      if (!rawResponse) {
        throw new Error("Agent returned an empty final response");
      }

      let parsed: unknown;

      try {
        parsed = JSON.parse(
          rawResponse
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/, "")
            .trim(),
        );
      } catch {
        throw new Error("Agent returned invalid JSON");
      }

      if (
        typeof parsed !== "object" ||
        parsed === null ||
        !("summary" in parsed) ||
        !("findings" in parsed) ||
        !("recommendations" in parsed) ||
        !("documentsInvestigated" in parsed)
      ) {
        throw new Error("Agent returned an invalid report structure");
      }

      const report = parsed as Record<string, unknown>;

      if (
        typeof report.summary !== "string" ||
        !Array.isArray(report.findings) ||
        !report.findings.every((item) => typeof item === "string") ||
        !Array.isArray(report.recommendations) ||
        !report.recommendations.every((item) => typeof item === "string") ||
        typeof report.documentsInvestigated !== "number" ||
        !Number.isSafeInteger(report.documentsInvestigated) ||
        report.documentsInvestigated < 0
      ) {
        throw new Error("Agent returned invalid report fields");
      }

      return {
        summary: report.summary,
        findings: report.findings,
        recommendations: report.recommendations,
       documentsInvestigated: investigatedDocumentIds.size,
        toolsUsed: [...toolsUsed],
      };
    }

    const modelContent = response.candidates?.[0]?.content;

    if (!modelContent) {
      throw new Error("Gemini returned no content for its function calls");
    }

    // Preserve Gemini's tool-call message in the conversation.
    contents.push(modelContent);

    const functionResponses: Part[] = await Promise.all(
      functionCalls.map(async (functionCall): Promise<Part> => {
        if (!functionCall.name) {
          throw new Error("Gemini returned a function call without a name");
        }

        toolsUsed.add(functionCall.name);

        const toolResult: ToolExecutionResult = await executeToolResult(
          functionCall.name,
          functionCall.args ?? {},
          { userId },
        );
        if (toolResult.ok) {
          const data = toolResult.data;

          if (functionCall.name === "listDocuments" && Array.isArray(data)) {
            for (const document of data) {
              if (
                typeof document === "object" &&
                document !== null &&
                "id" in document &&
                typeof document.id === "number" &&
                Number.isSafeInteger(document.id) &&
                document.id > 0
              ) {
                investigatedDocumentIds.add(document.id);
              }
            }
          }

          if (
            (functionCall.name === "getDocumentDetails" ||
              functionCall.name === "getDocumentStatus") &&
            typeof data === "object" &&
            data !== null &&
            "id" in data &&
            typeof data.id === "number" &&
            Number.isSafeInteger(data.id) &&
            data.id > 0
          ) {
            investigatedDocumentIds.add(data.id);
          }
        }

        return {
          functionResponse: {
            name: functionCall.name,
            response: {
              result: toolResult,
            },
          },
        };
      }),
    );

    // Return tool results to Gemini for its next decision.
    contents.push({
      role: "user",
      parts: functionResponses,
    });
  }

  throw new Error(
    `Agent exceeded the maximum of ${MAX_TOOL_ROUNDS} tool-calling rounds`,
  );
};

type InvestigationState = {
  toolsUsed: Set<string>;
  investigatedDocumentIds: Set<number>;
};

const createInvestigationState = (): InvestigationState => ({
  toolsUsed: new Set<string>(),
  investigatedDocumentIds: new Set<number>(),
});

const recordInvestigatedDocuments = (
  name: string,
  result: ToolExecutionResult,
  state: InvestigationState,
) => {
  if (!result.ok) return;
  const data = result.data;
  if (name === "listDocuments" && Array.isArray(data)) {
    for (const document of data) {
      if (
        typeof document === "object" &&
        document !== null &&
        "id" in document &&
        typeof document.id === "number" &&
        Number.isSafeInteger(document.id) &&
        document.id > 0
      ) {
        state.investigatedDocumentIds.add(document.id);
      }
    }
  }

  if (
    (name === "getDocumentDetails" || name === "getDocumentStatus") &&
    typeof data === "object" &&
    data !== null &&
    "id" in data &&
    typeof data.id === "number" &&
    Number.isSafeInteger(data.id) &&
    data.id > 0
  ) {
    state.investigatedDocumentIds.add(data.id);
  }
};

const parseInvestigationResponse = (
  rawResponse: string | null | undefined,
  state: InvestigationState,
): DocumentInvestigationResult => {
  if (!rawResponse?.trim()) {
    throw new Error("Agent returned an empty final response");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(
      rawResponse
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim(),
    );
  } catch {
    throw new Error("Agent returned invalid JSON");
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("summary" in parsed) ||
    !("findings" in parsed) ||
    !("recommendations" in parsed) ||
    !("documentsInvestigated" in parsed)
  ) {
    throw new Error("Agent returned an invalid report structure");
  }

  const report = parsed as Record<string, unknown>;
  if (
    typeof report.summary !== "string" ||
    !Array.isArray(report.findings) ||
    !report.findings.every((item) => typeof item === "string") ||
    !Array.isArray(report.recommendations) ||
    !report.recommendations.every((item) => typeof item === "string") ||
    typeof report.documentsInvestigated !== "number" ||
    !Number.isSafeInteger(report.documentsInvestigated) ||
    report.documentsInvestigated < 0
  ) {
    throw new Error("Agent returned invalid report fields");
  }

  return {
    summary: report.summary,
    findings: report.findings,
    recommendations: report.recommendations,
    documentsInvestigated: state.investigatedDocumentIds.size,
    toolsUsed: [...state.toolsUsed],
  };
};

const parseToolArguments = (value: string): unknown => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const runGroqInvestigation = async (
  input: DocumentInvestigationInput,
): Promise<DocumentInvestigationResult> => {
  if (!groq) throw new Error("Groq is not configured");

  const { userId, goal } = input;
  const state = createInvestigationState();
  const messages: Groq.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: DOCUMENT_INVESTIGATION_PROMPT },
    { role: "user", content: goal.trim() },
  ];
  const tools = toGroqTools();

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await groq.chat.completions.create({
      model: GROQ_MODEL,
      temperature: 0,
      messages,
      tools,
      tool_choice: "auto",
    });

    const assistantMessage = response.choices[0]?.message;
    if (!assistantMessage) {
      throw new Error("Groq returned an empty investigation response");
    }

    const toolCalls = assistantMessage.tool_calls ?? [];
    if (toolCalls.length === 0) {
      return parseInvestigationResponse(assistantMessage.content, state);
    }

    messages.push(assistantMessage);
    for (const toolCall of toolCalls) {
      if (toolCall.type !== "function") continue;
      const name = toolCall.function.name;
      state.toolsUsed.add(name);
      const result = await executeToolResult(
        name,
        parseToolArguments(toolCall.function.arguments),
        { userId },
      );
      recordInvestigatedDocuments(name, result, state);
      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      });
    }
  }

  throw new Error(
    `Groq exceeded the maximum of ${MAX_TOOL_ROUNDS} investigation rounds`,
  );
};

const runOpenAIInvestigation = async (
  input: DocumentInvestigationInput,
): Promise<DocumentInvestigationResult> => {
  if (!openai) throw new Error("OpenAI is not configured");

  const { userId, goal } = input;
  const state = createInvestigationState();
  const tools = toOpenAITools();
  let response = await openai.responses.create({
    model: OPENAI_MODEL,
    instructions: DOCUMENT_INVESTIGATION_PROMPT,
    input: goal.trim(),
    tools,
  });

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const functionCalls = response.output.filter(
      (item): item is OpenAI.Responses.ResponseFunctionToolCall =>
        item.type === "function_call",
    );
    if (functionCalls.length === 0) {
      return parseInvestigationResponse(response.output_text, state);
    }

    const functionOutputs = await Promise.all(
      functionCalls.map(async (functionCall) => {
        state.toolsUsed.add(functionCall.name);
        const result = await executeToolResult(
          functionCall.name,
          parseToolArguments(functionCall.arguments),
          { userId },
        );
        recordInvestigatedDocuments(functionCall.name, result, state);
        return {
          type: "function_call_output" as const,
          call_id: functionCall.call_id,
          output: JSON.stringify(result),
        };
      }),
    );

    response = await openai.responses.create({
      model: OPENAI_MODEL,
      instructions: DOCUMENT_INVESTIGATION_PROMPT,
      previous_response_id: response.id,
      input: functionOutputs,
      tools,
    });
  }

  throw new Error(
    `OpenAI exceeded the maximum of ${MAX_TOOL_ROUNDS} investigation rounds`,
  );
};

export const runDocumentInvestigation = async (
  input: DocumentInvestigationInput,
): Promise<DocumentInvestigationResult> => {
  if (!Number.isSafeInteger(input.userId) || input.userId <= 0) {
    throw new Error("Invalid authenticated user ID");
  }
  if (!input.goal.trim()) {
    throw new Error("Investigation goal cannot be empty");
  }

  return runWithLlmFallback("document investigation", [
    { name: "Groq", run: () => runGroqInvestigation(input) },
    { name: "Gemini", run: () => runGeminiInvestigation(input) },
    { name: "OpenAI", run: () => runOpenAIInvestigation(input) },
  ]);
};
