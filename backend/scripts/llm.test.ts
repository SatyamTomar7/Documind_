import assert from "node:assert/strict";
import test from "node:test";
import { runWithLlmFallback } from "../src/services/llm.services";

test("tries providers in order and stops after the first success", async () => {
  const calls: string[] = [];

  const result = await runWithLlmFallback("test generation", [
    {
      name: "Groq",
      run: async () => {
        calls.push("Groq");
        throw new Error("unavailable");
      },
    },
    {
      name: "Gemini",
      run: async () => {
        calls.push("Gemini");
        return "response";
      },
    },
    {
      name: "OpenAI",
      run: async () => {
        calls.push("OpenAI");
        return "unexpected";
      },
    },
  ]);

  assert.equal(result, "response");
  assert.deepEqual(calls, ["Groq", "Gemini"]);
});

test("reports failures after exhausting all providers", async () => {
  await assert.rejects(
    runWithLlmFallback("test generation", [
      {
        name: "Groq",
        run: async () => {
          throw new Error("first failed");
        },
      },
      {
        name: "Gemini",
        run: async () => {
          throw new Error("second failed");
        },
      },
    ]),
    /All LLM providers failed during test generation\. Groq: first failed \| Gemini: second failed/,
  );
});
