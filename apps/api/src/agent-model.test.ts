import { strict as assert } from "node:assert";
import { test } from "node:test";
import { openAIModel as providerModel, tools } from "./agent/model.js";
const openAIModel = (fetcher: typeof fetch) =>
  providerModel(fetcher, async () => async () => {});

test("OpenAI adapter uses Responses function tools, no provider storage, bounded output and safe errors", async () => {
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key-not-real";
  try {
    let sent: Record<string, unknown> | undefined;
    const model = openAIModel((async (url, init) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      sent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          status: "completed",
          output: [
            {
              type: "function_call",
              name: "read_page",
              call_id: "call-1",
              arguments: "{}",
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
      );
    }) as typeof fetch);
    const input = {
      input: [{ type: "message", role: "user", content: "Draft tickets" }],
      instructions: "Only propose tickets",
      signal: new AbortController().signal,
      count: 3,
      step: 0,
    };
    const response = await model.next(input);
    assert.equal(sent?.store, false);
    assert.deepEqual(sent?.include, ["reasoning.encrypted_content"]);
    assert.deepEqual(sent?.reasoning, { effort: "low" });
    assert.equal(sent?.parallel_tool_calls, false);
    assert.equal(sent?.max_output_tokens, 2000);
    assert.deepEqual(sent?.tools, tools);
    await model.next({ ...input, maxOutputTokens: 8000 });
    assert.equal(sent?.max_output_tokens, 2000);
    await model.next({ ...input, maxOutputTokens: 512 });
    assert.equal(sent?.max_output_tokens, 512);
    assert.equal(response.usage.inputTokens, 10);
    const quota = openAIModel(
      (async () =>
        new Response(
          JSON.stringify({
            error: { message: "SECRET SHOULD NEVER BE SHOWN" },
          }),
          { status: 429 },
        )) as typeof fetch,
    );
    await assert.rejects(
      quota.next(input),
      (error) =>
        error instanceof Error &&
        /credits or rate limits/.test(error.message) &&
        !error.message.includes("SECRET"),
    );
    const partial = openAIModel(
      (async () =>
        new Response(
          JSON.stringify({ status: "incomplete", output: [] }),
        )) as typeof fetch,
    );
    await assert.rejects(partial.next(input), /did not complete/);
  } finally {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  }
});
