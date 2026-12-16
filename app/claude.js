// Claude through the Anthropic Messages API (official SDK). Same interface as
// ChatCompletions: ask/audio/interrupt/close and the same callbacks. Claude
// takes no audio, so voice is transcribed on this computer first.
const Anthropic = require("@anthropic-ai/sdk");
const { conversation } = require("./conversation");
const { Speech } = require("./speech");
const { instructions } = require("./realtime");
const { tool, validate, LocalCommands } = require("./commands");
const { useLocalVoice, localVoiceReady } = require("./local-voice");

const { claudeModels } = require("./providers");
// Server-side refusal fallbacks. Claude Haiku 5.5 has none.
const fallbackBeta = "server-side-fallback-2026-07-01";
const withFallbacks = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);
const credentialsHelp =
  "Add your Anthropic API key in Settings, or run `ant auth login`.";
const voiceNote =
  " Spoken requests arrive as text from an on-device speech recognizer and were corrected automatically. They can still contain misheard words: when a request seems odd, use the recognizer's raw output, the conversation and the screen to infer what was meant.";

// data:image/jpeg;base64,... -> an image content block.
function image(url) {
  const match =
    typeof url === "string" &&
    /^data:(image\/(?:jpeg|png|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      url,
    );
  return match
    ? {
        type: "image",
        source: { type: "base64", media_type: match[1], data: match[2] },
      }
    : null;
}

// After a server-side fallback, blocks before the last `fallback` block came
// from the model that declined. Echo only its text (and the fallback markers,
// where they appeared); its thinking and tool calls must not be sent back or run.
function echoable(content) {
  const last = content.findLastIndex((b) => b.type === "fallback");
  if (last < 0) return content;
  return content.filter(
    (b, i) => i >= last || b.type === "text" || b.type === "fallback",
  );
}

class Claude {
  static label = "Claude";
  static rate = 16000;

  constructor(key, callbacks, Client = Anthropic) {
    Object.assign(this, callbacks);
    this.shortcuts ??= new LocalCommands();
    this.key = key;
    // Chat turns for follow-up questions, as { role, content } text.
    this.history = [];
    // Recent requests and replies as { user, assistant } for the fixer.
    this.recent = [];
    this.rate = this.constructor.rate;
    this.model ||= claudeModels[0];
    // With no saved key the SDK reads ANTHROPIC_AUTH_TOKEN or the
    // `ant auth login` profile itself.
    this.client = new Client(key ? { apiKey: key } : {});
    this.speech = new Speech(
      () => {
        this.interrupt(true);
        this.status("Listening…");
      },
      (audio, pending) => this.ask(null, audio, pending),
      this.prepare,
      this.rate,
    );
    this.speech.muted = this.muted;
    this.live = useLocalVoice(this, () => this.recent);
  }
  voiceReady() {
    return localVoiceReady(this, this.live);
  }
  audio(data) {
    if (this.closed) return;
    this.speech.push(data);
  }
  system() {
    return [
      {
        type: "text",
        text:
          instructions +
          " Only use the desktop tool." +
          (this.live ? voiceNote : "") +
          (this.preferences ? "\n" + this.preferences : ""),
        // Tools and this prompt never change during a session.
        cache_control: { type: "ephemeral" },
      },
    ];
  }
  params(system, messages, desktop) {
    const fallbacks = withFallbacks.has(this.model);
    return {
      model: this.model,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      // Latency matters more than depth for desktop control.
      output_config: { effort: "low" },
      // Also cache the growing screenshot loop.
      cache_control: { type: "ephemeral" },
      system,
      messages,
      ...(desktop
        ? {
            tools: [
              {
                name: tool.name,
                description: tool.description,
                input_schema: tool.parameters,
                eager_input_streaming: true,
              },
            ],
            tool_choice: { type: "auto", disable_parallel_tool_use: true },
          }
        : {}),
      ...(fallbacks ? { betas: [fallbackBeta], fallbacks: "default" } : {}),
    };
  }
  // One streamed request. Text deltas update the status line. A streamed tool
  // input the SDK can't parse is re-requested twice; API errors (including
  // connection errors) are reported.
  async send(params, signal) {
    for (let attempt = 0; ; attempt++) {
      let reply = "";
      try {
        const stream = this.client.beta.messages.stream(params, {
          signal,
          timeout: 90000,
        });
        stream.on("text", (delta) => {
          reply += delta;
          if (!signal.aborted) this.status(reply);
        });
        return await stream.finalMessage();
      } catch (e) {
        if (signal.aborted) throw e;
        if (
          e instanceof Anthropic.APIError ||
          e instanceof Anthropic.CredentialsError ||
          attempt >= 2
        )
          throw Error(this.failure(e));
      }
    }
  }
  async ask(text, audio, pending) {
    if (this.closed) return;
    this.turn?.abort();
    const turn = pending?.controller ?? new AbortController();
    this.turn = turn;
    const aborted = () => turn.signal.aborted || this.closed;
    try {
      if (audio) {
        this.arm();
        this.status("Transcribing locally…");
        text = await this.speech.transcript(audio, turn.signal, pending);
        if (aborted()) return;
        if (text) this.partial?.(text);
        if (!text) return this.done("Listening…");
        const workflow = this.workflow?.(text);
        if (workflow) {
          const result = await workflow;
          if (!aborted()) this.done(result);
          return;
        }
        const step = this.shortcuts.match(text, this.language);
        const numbered = this.numbers?.(text);
        if (numbered) {
          const result = await numbered;
          if (!aborted()) this.done(result);
          return;
        }
        if (step) {
          const result = await this.act(validate([step]), true);
          if (aborted()) return;
          this.shortcuts.completed(step);
          this.done(result || "Done · " + text);
          return;
        }
        if (this.point && (await this.point(text))) {
          if (!aborted()) this.done("Marked");
          return;
        }
        if (aborted()) return;
      }
      // Pass the recognizer's raw output along when the fixer changed it.
      const heard =
        audio &&
        this.live?.last &&
        this.live.last.text === text &&
        this.live.last.raw !== text
          ? this.live.last.raw
          : null;
      this.recent.push({ user: text });
      if (this.recent.length > 8) this.recent.shift();
      const dialogue = conversation(text, this.history, this.preferences);
      let system, messages;
      if (dialogue) {
        system = dialogue[0].content;
        messages = dialogue.slice(1);
      } else {
        system = this.system();
        this.arm();
        this.status("Looking…");
        const url = await this.frame();
        if (aborted()) return;
        const hint = this.observe && (await this.observe(url));
        if (aborted()) return;
        const screenshot = image(url);
        messages = [
          ...this.history,
          {
            role: "user",
            content: [
              ...(screenshot ? [screenshot] : []),
              ...(hint ? [{ type: "text", text: hint }] : []),
              ...(heard
                ? [
                    {
                      type: "text",
                      text:
                        "Raw speech-recognizer output before correction: " +
                        heard,
                    },
                  ]
                : []),
              { type: "text", text },
            ],
          },
        ];
      }
      // The loop only appends to `messages`: earlier turns, and the thinking
      // signed against them, must stay byte-identical.
      const seen = new Set();
      let invalid = 0;
      for (let i = 0; i < 20; i++) {
        this.arm();
        this.status("Thinking…");
        const message = await this.send(
          this.params(system, messages, !dialogue),
          turn.signal,
        );
        if (aborted()) return;
        // A refusal can cut a tool call off mid-input. Never run it.
        if (message.stop_reason === "refusal")
          throw Error("Claude declined this request. Try rephrasing it.");
        const content = echoable(message.content || []);
        const calls = content.filter((b) => b.type === "tool_use");
        if (!calls.length) {
          const answer = content
            .filter((b) => b.type === "text")
            .map((b) => b.text)
            .join("")
            .trim();
          if (!answer) throw Error("No answer from this model.");
          this.history = [
            ...this.history,
            { role: "user", content: text },
            { role: "assistant", content: answer },
          ].slice(-8);
          this.recent.at(-1).assistant = answer.slice(0, 400);
          this.speech.dropCarry?.();
          this.done(answer);
          return;
        }
        // A truncated input can still look valid.
        if (message.stop_reason === "max_tokens")
          throw Error("Claude's reply was cut off. Try again.");
        if (dialogue) throw Error("Unsupported tool request.");
        messages.push({ role: "assistant", content });
        const [call, ...extra] = calls;
        if (call.name !== tool.name || typeof call.id !== "string")
          throw Error("Unsupported tool request.");
        if (seen.has(call.id)) throw Error("Paused · Duplicate tool request.");
        seen.add(call.id);
        // Every tool_use needs a result, even the ones that don't run.
        const skipped = extra.map((b) => ({
          type: "tool_result",
          tool_use_id: b.id,
          is_error: true,
          content: "Not run. Send one desktop call at a time.",
        }));
        // Eager input streaming skips server-side validation: check here.
        let steps;
        try {
          steps = validate(call.input?.steps);
          invalid = 0;
        } catch (e) {
          if (++invalid > 2) throw Error("Invalid tool arguments from Claude.");
          messages.push({
            role: "user",
            content: [
              {
                type: "tool_result",
                tool_use_id: call.id,
                is_error: true,
                content:
                  "No actions ran: " +
                  e.message +
                  ". Fix the input and call desktop again.",
              },
              ...skipped,
            ],
          });
          continue;
        }
        this.speech.dropCarry?.();
        const result = await this.act(steps);
        if (aborted()) return;
        this.arm();
        this.status("Looking…");
        const url = await this.frame();
        if (aborted()) return;
        const hint = this.observe && (await this.observe(url));
        if (aborted()) return;
        const screenshot = image(url);
        messages.push({
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: call.id,
              content: [
                { type: "text", text: result || "Executed" },
                ...(hint ? [{ type: "text", text: hint }] : []),
                ...(screenshot
                  ? [
                      {
                        type: "text",
                        text: "Updated screen after your actions.",
                      },
                      screenshot,
                    ]
                  : []),
              ],
            },
            ...skipped,
          ],
        });
      }
      throw Error("Paused after 20 steps.");
    } catch (e) {
      if (aborted()) return;
      this.fail(e?.message || String(e));
    }
  }
  // Never show the raw error: it can quote request headers.
  failure(e) {
    const label = this.constructor.label;
    let text;
    if (
      e instanceof Anthropic.CredentialsError ||
      e instanceof Anthropic.AuthenticationError
    )
      text = credentialsHelp;
    else if (e instanceof Anthropic.APIConnectionTimeoutError)
      text = "{provider} timed out. Try again.";
    else if (e instanceof Anthropic.APIConnectionError)
      text =
        "Could not reach {provider}. Check your network or proxy settings.";
    else if (e instanceof Anthropic.RateLimitError)
      text = "Claude rate limit reached. Try again shortly.";
    else if (e instanceof Anthropic.NotFoundError)
      text = "This Claude model isn’t available. Choose another in Settings.";
    else if (e instanceof Anthropic.APIError && e.status)
      return label + " returned " + e.status + ". Check model availability.";
    else text = "{provider} request failed. Check your network and API key.";
    const values = { provider: label };
    return (
      this.tr?.(text, values) ?? text.replace("{provider}", values.provider)
    );
  }
  interrupt(resumed = false) {
    // A deliberate stop (Esc, Stop) must not merge into the next command.
    if (!resumed) this.speech.dropCarry?.();
    this.turn?.abort();
    this.speech.reset();
    this.cancel();
  }
  close() {
    this.closed = true;
    this.turn?.abort();
    this.speech.reset();
    this.live?.close();
    this.history = [];
    this.recent = [];
  }
  fail(message) {
    if (this.closed) return;
    this.close();
    // Known messages are translated; anything else passes through.
    this.error(this.tr?.(message) ?? message);
  }
}

module.exports = { Claude, claudeModels, echoable, image };
