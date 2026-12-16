// On-device speech for providers that take no audio (Claude). Moonshine
// decodes the utterance while it is spoken; with speechEngine "whisper" the
// local Whisper server transcribes each clip instead. Mirrors the ChatGPT
// provider's local voice so both behave the same.
const moonshine = require("./moonshine");
const vad = require("./vad");
const { LiveTranscript } = require("./live-transcript");
const { NameFixer } = require("./name-fixer");
const { ready, transcribe } = require("./local-services");

// `client` needs speech, plus the usual callbacks (partial, language, tr...).
// `context` returns recent turns as { user, assistant } for the fixer.
// Returns the LiveTranscript, or null when Whisper is used.
function useLocalVoice(client, context) {
  if (client.speechEngine === "whisper") {
    client.speech.useLocalTranscription(
      (audio, signal) =>
        transcribe(
          audio,
          client.request ?? fetch,
          signal,
          client.language,
          client.tr,
        ),
      client.partial && ((text) => client.partial(text)),
    );
    return null;
  }
  const live = new LiveTranscript({
    debugDir: client.voiceDebugDir,
    transcribe: moonshine.transcribe,
    // Only the free app/site-name dictionary: the "llm" fixer needs Codex.
    // The name dictionary is Korean; other languages go uncorrected.
    fixer:
      client.fixTranscripts === false ||
      moonshine.languageFor(client.language) !== "ko"
        ? null
        : new NameFixer(),
    context,
    ...(client.fixWaitMs > 0 ? { finalWait: client.fixWaitMs } : {}),
    onPartial: client.partial && ((text) => client.partial(text)),
  });
  client.speech.useStreamingTranscription(live, {
    ...(client.endSilenceMs > 0 ? { endSilenceMs: client.endSilenceMs } : {}),
    ...(client.resumeMs >= 0 ? { resumeMs: client.resumeMs } : {}),
  });
  return live;
}

async function localVoiceReady(client, live) {
  if (!live) return ready("whisper", client.request ?? fetch);
  await moonshine.load();
  // Silero VAD decides when speech starts and ends. If it can't load, keep
  // the loudness threshold.
  if (client.useVad !== false && !client.speech.vad && client.rate === 16000)
    await vad
      .create({
        start: client.vadThreshold > 0 ? client.vadThreshold : 0.5,
        auto: client.vadAuto !== false,
      })
      .then((v) => client.speech.useVad(v))
      .catch(() => {});
}

module.exports = { useLocalVoice, localVoiceReady };
