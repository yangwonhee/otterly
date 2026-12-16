const test = require("node:test");
const assert = require("node:assert/strict");
const Anthropic = require("@anthropic-ai/sdk");
const { Claude, echoable } = require("../app/claude");
const { tool } = require("../app/commands");
const { translate } = require("../app/i18n");
const {
  saveConfig,
  readKey,
  credentials,
  defaults,
  claudeModels,
} = require("../app/providers");

const frame = "data:image/jpeg;base64,AA==";
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s),
  decryptString: (b) => b.toString(),
};

// A stand-in for the SDK client. Each request gets the next scripted reply:
// a message, an Error to throw, or a function of the request.
function fakeSdk(replies) {
  const calls = [];
  class Client {
    constructor(options) {
      Client.options = options;
      this.beta = {
        messages: {
          stream: (params, options) => {
            calls.push({ params: structuredClone(params), options });
            const reply = replies.shift();
            const handlers = [];
            return {
              on(event, fn) {
                if (event === "text") handlers.push(fn);
                return this;
              },
              async finalMessage() {
                const message =
                  typeof reply === "function" ? reply(params) : reply;
                if (message instanceof Error) throw message;
                for (const block of message.content)
                  if (block.type === "text")
                    for (const fn of handlers) fn(block.text);
                return message;
              },
            };
          },
        },
      };
    }
  }
  return { Client, calls };
}
function client(Client, overrides = {}, key = "sk-ant-test") {
  return new Claude(
    key,
    {
      model: defaults.claude,
      preferences: "Reply in English.",
      fixTranscripts: false,
      arm() {},
      cancel() {},
      status() {},
      frame: async () => frame,
      act: assert.fail,
      error: assert.fail,
      done: assert.fail,
      ...overrides,
    },
    Client,
  );
}
const text = (t, stop_reason = "end_turn") => ({
  stop_reason,
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "text", text: t },
  ],
});
const call = (id, input, stop_reason = "tool_use") => ({
  stop_reason,
  content: [
    { type: "thinking", thinking: "", signature: "sig-" + id },
    { type: "tool_use", id, name: "desktop", input },
  ],
});

test("Claude defaults to Opus 5.5 and offers the 5.5 family", () => {
  assert.equal(defaults.claude, "claude-opus-5-5");
  assert.deepEqual(claudeModels, [
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-haiku-5-5",
  ]);
});

test("Claude gets the screenshot, cached prompt and tool with adaptive thinking", async () => {
  const { Client, calls } = fakeSdk([text("A browser window")]);
  const answers = [];
  const statuses = [];
  await client(Client, {
    done: (a) => answers.push(a),
    status: (s) => statuses.push(s),
  }).ask("What is on my screen?");
  assert.deepEqual(answers, ["A browser window"]);
  assert.deepEqual(Client.options, { apiKey: "sk-ant-test" });
  assert(statuses.includes("A browser window"), "streamed text is shown");
  const [{ params, options }] = calls;
  assert.equal(params.model, "claude-opus-5-5");
  assert.deepEqual(params.thinking, { type: "adaptive" });
  assert.deepEqual(params.output_config, { effort: "low" });
  assert.deepEqual(params.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(params.fallbacks, "default");
  assert.deepEqual(params.tool_choice, {
    type: "auto",
    disable_parallel_tool_use: true,
  });
  assert.deepEqual(params.cache_control, { type: "ephemeral" });
  assert.deepEqual(params.system[0].cache_control, { type: "ephemeral" });
  assert.match(params.system[0].text, /Reply in English\./);
  assert.match(params.system[0].text, /on-device speech recognizer/);
  assert.deepEqual(params.tools, [
    {
      name: "desktop",
      description: tool.description,
      input_schema: tool.parameters,
      eager_input_streaming: true,
    },
  ]);
  assert.deepEqual(params.messages, [
    {
      role: "user",
      content: [
        {
          type: "image",
          source: { type: "base64", media_type: "image/jpeg", data: "AA==" },
        },
        { type: "text", text: "What is on my screen?" },
      ],
    },
  ]);
  assert(options.signal instanceof AbortSignal);
  assert.equal(options.timeout, 90000);
});

test("Claude Haiku 5.5 is sent without server-side fallbacks", async () => {
  const { Client, calls } = fakeSdk([text("ok")]);
  await client(Client, {
    model: "claude-haiku-5-5",
    done() {},
  }).ask("hello");
  assert.equal(calls[0].params.model, "claude-haiku-5-5");
  assert.equal(calls[0].params.betas, undefined);
  assert.equal(calls[0].params.fallbacks, undefined);
});

test("Claude validates a tool call, runs it once and returns a fresh screenshot", async () => {
  const { Client, calls } = fakeSdk([
    call("toolu_1", {
      steps: [{ action: "click", x: 10, y: 20 }],
    }),
    text("Clicked it"),
  ]);
  const acted = [];
  const answers = [];
  await client(Client, {
    act: async (steps) => {
      acted.push(steps);
      return "Clicked";
    },
    done: (a) => answers.push(a),
  }).ask("Click the button");
  assert.deepEqual(acted, [[{ action: "click", x: 10, y: 20 }]]);
  assert.deepEqual(answers, ["Clicked it"]);
  const [first, second] = calls.map((c) => c.params.messages);
  // Append-only: the earlier turn is unchanged, so its thinking stays valid.
  assert.deepEqual(second.slice(0, first.length), first);
  assert.deepEqual(second[1], {
    role: "assistant",
    content: call("toolu_1", { steps: [{ action: "click", x: 10, y: 20 }] })
      .content,
  });
  const [result] = second[2].content;
  assert.equal(result.type, "tool_result");
  assert.equal(result.tool_use_id, "toolu_1");
  assert.equal(result.is_error, undefined);
  assert.equal(result.content[0].text, "Clicked");
  assert.equal(result.content.at(-1).type, "image");
});

test("Claude gets an error result for invalid tool input and nothing runs", async () => {
  const { Client, calls } = fakeSdk([
    call("toolu_1", { steps: [{ action: "explode" }] }),
    text("Sorry"),
  ]);
  const answers = [];
  await client(Client, { done: (a) => answers.push(a) }).ask("Do it");
  assert.deepEqual(answers, ["Sorry"]);
  const [result] = calls[1].params.messages.at(-1).content;
  assert.equal(result.is_error, true);
  assert.equal(result.tool_use_id, "toolu_1");
  assert.match(result.content, /No actions ran: Unsupported action/);
});

test("Claude stops after repeated invalid tool input", async () => {
  const bad = (id) => call(id, { steps: "click" });
  const { Client } = fakeSdk([bad("a"), bad("b"), bad("c")]);
  const errors = [];
  await client(Client, { error: (m) => errors.push(m) }).ask("Do it");
  assert.deepEqual(errors, ["Invalid tool arguments from Claude."]);
});

test("Claude never runs a tool call cut off by a refusal or max_tokens", async () => {
  for (const [stop, expected] of [
    ["refusal", "Claude declined this request. Try rephrasing it."],
    ["max_tokens", "Claude's reply was cut off. Try again."],
  ]) {
    const { Client } = fakeSdk([
      call("toolu_1", { steps: [{ action: "click", x: 1, y: 1 }] }, stop),
    ]);
    const errors = [];
    await client(Client, { error: (m) => errors.push(m) }).ask("Click");
    assert.deepEqual(errors, [expected]);
  }
});

test("after a server-side fallback only the fallback model's tool call runs", async () => {
  const declined = {
    stop_reason: "tool_use",
    content: [
      { type: "thinking", thinking: "", signature: "opus" },
      { type: "text", text: "Let me " },
      { type: "tool_use", id: "toolu_old", name: "desktop", input: {} },
      {
        type: "fallback",
        from: { model: "claude-opus-5-5" },
        to: { model: "claude-opus-5" },
      },
      { type: "thinking", thinking: "", signature: "fallback" },
      {
        type: "tool_use",
        id: "toolu_new",
        name: "desktop",
        input: { steps: [{ action: "wait" }] },
      },
    ],
  };
  assert.deepEqual(
    echoable(declined.content).map((b) => b.type),
    ["text", "fallback", "thinking", "tool_use"],
  );
  const { Client, calls } = fakeSdk([declined, text("Waited")]);
  const acted = [];
  await client(Client, {
    act: async (steps) => acted.push(steps),
    done() {},
  }).ask("Wait a moment");
  assert.equal(acted.length, 1);
  const echoed = calls[1].params.messages[1].content;
  assert(!echoed.some((b) => b.id === "toolu_old"));
  assert.equal(calls[1].params.messages[2].content[0].tool_use_id, "toolu_new");
});

test("Claude follow-up questions use the conversation without a screenshot", async () => {
  const { Client, calls } = fakeSdk([text("Paris"), text("I said Paris.")]);
  const answers = [];
  const claude = client(Client, { done: (a) => answers.push(a) });
  await claude.ask("Name a city");
  await claude.ask("What did you just say?");
  assert.deepEqual(answers, ["Paris", "I said Paris."]);
  const { params } = calls[1];
  assert.equal(params.tools, undefined);
  assert.equal(typeof params.system, "string");
  assert.deepEqual(params.messages, [
    { role: "user", content: "Name a city" },
    { role: "assistant", content: "Paris" },
    { role: "user", content: "What did you just say?" },
  ]);
});

test("without a key the SDK resolves credentials, and failures stay friendly", async () => {
  const { Client } = fakeSdk([
    new Anthropic.CredentialsError("Could not resolve authentication method."),
  ]);
  const errors = [];
  await client(
    Client,
    {
      error: (m) => errors.push(m),
      tr: (t, v) => translate("ko", t, v),
    },
    "",
  ).ask("hello");
  assert.deepEqual(Client.options, {});
  assert.deepEqual(errors, [
    "설정에서 Anthropic API 키를 추가하거나 `ant auth login`을 실행하세요.",
  ]);
  for (const [error, expected] of [
    [
      new Anthropic.RateLimitError(429, {}, "secret header", new Headers()),
      "Claude rate limit reached. Try again shortly.",
    ],
    [
      new Anthropic.AuthenticationError(
        401,
        {},
        "x-api-key: sk-ant-secret",
        new Headers(),
      ),
      "Add your Anthropic API key in Settings, or run `ant auth login`.",
    ],
    [
      new Anthropic.InternalServerError(500, {}, "boom", new Headers()),
      "Claude returned 500. Check model availability.",
    ],
  ]) {
    const { Client } = fakeSdk([error]);
    const errors = [];
    await client(Client, { error: (m) => errors.push(m) }).ask("hello");
    assert.deepEqual(errors, [expected]);
  }
});

test("an unparseable streamed tool input is re-requested, then reported", async () => {
  const { Client, calls } = fakeSdk([
    new SyntaxError("Unexpected token"),
    text("Recovered"),
  ]);
  const answers = [];
  await client(Client, { done: (a) => answers.push(a) }).ask("hello");
  assert.deepEqual(answers, ["Recovered"]);
  assert.equal(calls.length, 2);
});

test("Claude voice is transcribed on this computer and sent as text", async () => {
  const { Client, calls } = fakeSdk([text("Done")]);
  const heard = [];
  const claude = client(Client, {
    partial: (t) => heard.push(t),
    done() {},
  });
  assert.equal(claude.rate, 16000);
  assert(claude.speech.live, "Moonshine streams the transcript");
  claude.live.last = { raw: "what is on screan", text: "what is on screen" };
  await claude.ask(null, "data:audio/wav;base64,AA==", {
    controller: new AbortController(),
    result: Promise.resolve("what is on screen"),
  });
  assert.deepEqual(heard, ["what is on screen"]);
  const content = calls[0].params.messages[0].content;
  assert(!content.some((b) => b.type === "input_audio"));
  assert.equal(content.at(-1).text, "what is on screen");
  assert.match(content.at(-2).text, /Raw speech-recognizer output.*screan/);
  claude.close();
});

test("Claude can use local Whisper when chosen explicitly", () => {
  const { Client } = fakeSdk([]);
  const claude = client(Client, { speechEngine: "whisper" });
  assert.equal(claude.live, null);
  assert.equal(typeof claude.speech.recognize, "function");
});

test("a Claude key is optional, must be an Anthropic key and is stored encrypted", () => {
  const prefs = {
    provider: "claude",
    model: "claude-sonnet-5-5",
    preferences: "",
  };
  const next = saveConfig({}, prefs, storage, {});
  assert.equal(next.provider, "claude");
  assert.equal(next.models.claude, "claude-sonnet-5-5");
  assert.equal(next.anthropicSecret, undefined);
  assert.throws(
    () => saveConfig({}, { ...prefs, model: "claude-unknown" }, storage, {}),
    /Choose a model first/,
  );
  assert.throws(
    () => saveConfig({}, { ...prefs, key: "sk-proj-abc" }, storage, {}),
    /Anthropic API key beginning with sk-ant-/,
  );
  assert.throws(
    () =>
      saveConfig(
        {},
        {
          ...prefs,
          provider: "deepseek",
          model: "deepseek-flash",
          key: "sk-ant-x",
        },
        storage,
        {},
      ),
    /Choose Claude for this key/,
  );
  const saved = saveConfig({}, { ...prefs, key: "sk-ant-abc" }, storage, {});
  assert.notEqual(saved.anthropicSecret, "sk-ant-abc");
  assert.equal(readKey("claude", saved, storage, {}), "sk-ant-abc");
  const env = { ANTHROPIC_API_KEY: "sk-ant-env" };
  assert.equal(readKey("claude", {}, storage, env), "sk-ant-env");
  assert.equal(credentials({}, env).claude.env, "ANTHROPIC_API_KEY");
});
