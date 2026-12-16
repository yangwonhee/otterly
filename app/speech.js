// The renderer sends 20 ms mono PCM16 blocks at the provider’s native rate.
function wave(data, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(data.length + 36, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return "data:audio/wav;base64," + Buffer.concat([h, data]).toString("base64");
}
function isLoud(data) {
  let power = 0;
  for (let i = 0; i < data.length; i += 2) power += data.readInt16LE(i) ** 2;
  return power > (data.length / 2) * 380 ** 2;
}
class Speech {
  constructor(start, submit, prepare, rate = 24000) {
    this.rate = rate;
    this.pauseBlocks = 18;
    this.prepare = prepare;
    this.start = start;
    this.submit = submit;
    this.reset();
  }
  useLocalTranscription(recognize, onPartial) {
    this.pauseBlocks = 13;
    this.recognize = recognize;
    this.onPartial = onPartial;
  }
  // Streaming mode: `live` decodes the growing utterance while it is spoken
  // and returns the final, corrected transcript from finish().
  //
  // endSilenceMs: how long a pause ends the utterance.
  // resumeMs: speaking again this soon after a submit continues the same
  // utterance (unless dropCarry() was called because actions already ran).
  useStreamingTranscription(
    live,
    { endSilenceMs = 900, resumeMs = 5000 } = {},
  ) {
    // prepare() runs 7 blocks before the end; keep at least that much room.
    this.pauseBlocks = Math.max(13, Math.round(endSilenceMs / 20));
    this.resumeMs = resumeMs;
    this.live = live;
  }
  // Use a voice activity detector instead of the loudness threshold.
  useVad(vad) {
    this.vad = vad;
  }
  dropCarry() {
    this.carry = null;
  }
  discardTranscript() {
    this.pending?.controller.abort();
    this.pending = null;
  }
  discardPartial() {
    this.partialRequest?.controller.abort();
    this.partialRequest = null;
  }
  startPartial() {
    if (!this.onPartial || this.parts.length < 12 || this.parts.length > 150)
      return;
    const controller = new AbortController();
    const request = { controller };
    this.partialRequest = request;
    this.recognize(
      wave(Buffer.concat(this.parts), this.rate),
      controller.signal,
    )
      .then((text) => {
        if (this.partialRequest === request && text && text.trim())
          this.onPartial(text.trim());
      })
      .catch(() => {})
      .finally(() => {
        if (this.partialRequest === request) this.partialRequest = null;
      });
  }
  async transcript(audio, signal, pending) {
    if (pending) {
      const text = await pending.result;
      signal.throwIfAborted();
      if (pending.timeout) throw pending.timeout;
      if (text) return text;
      if (this.live) return "";
    }
    return this.recognize(audio, signal);
  }
  reset() {
    // An utterance still being spoken is abandoned. A submitted one is not:
    // push() clears `active` before resetting, and finish() keeps running.
    if (this.active) this.live?.cancel();
    this.streamBlocks = 0;
    this.discardTranscript();
    this.discardPartial();
    this.partialBlocks = 0;
    this.attempts = 0;
    this.parts = [];
    this.loud = 0;
    this.quiet = 0;
    this.active = false;
  }
  push(bytes) {
    const data = Buffer.from(bytes);
    if (data.length !== this.rate / 25) return;
    if (this.vad) this.vad.busy = this.active;
    const loud = this.vad ? this.vad.push(data) : isLoud(data);
    this.parts.push(data);
    if (!this.active) {
      if (this.parts.length > 14) this.parts.shift();
      // Don't start an utterance on Otterly's own chime.
      this.loud = loud && !this.muted?.() ? this.loud + 1 : 0;
      if (this.loud >= 4) {
        let prefix = this.parts;
        const carry = this.carry;
        this.carry = null;
        if (carry && Date.now() - carry.at <= this.resumeMs) {
          // Continue the utterance that was just submitted: start() cancels
          // that turn, and its audio is decoded again with the new speech.
          const gap = Array.from({ length: 10 }, () =>
            Buffer.alloc(this.rate / 25),
          );
          prefix = [...carry.parts, ...gap, ...prefix];
        }
        this.start();
        this.parts = prefix;
        this.active = true;
        this.partialBlocks = 0;
        this.live?.begin();
        this.live?.update(Buffer.concat(this.parts));
      }
    } else {
      // Re-decode the utterance about every 200 ms while it is spoken.
      if (this.live && ++this.streamBlocks >= 10) {
        this.streamBlocks = 0;
        this.live.update(Buffer.concat(this.parts));
      }
      if (loud && this.pending) this.discardTranscript();
      if (!loud) this.discardPartial();
      if (loud && !this.partialRequest) {
        this.partialBlocks++;
        if (this.partialBlocks >= 15) {
          this.partialBlocks = 0;
          this.startPartial();
        }
      }
      this.quiet = loud ? 0 : this.quiet + 1;
      // After 300 ms of quiet, start correcting the likely final text early.
      if (this.live && this.quiet === 15 && this.pauseBlocks > 22)
        this.live.settle?.(Buffer.concat(this.parts));
      // Hide the bar while waiting for the end of speech. The screenshot itself
      // is still acquired at submission so a resumed sentence gets a fresh view.
      if (this.quiet === this.pauseBlocks - 7) {
        this.prepare?.();
        this.live?.update(Buffer.concat(this.parts));
        // Only Whisper can start early. Keep every action, screenshot and
        // remote request behind the normal end-of-speech boundary.
        // Limit repeat work on the local server during longer dictation.
        if (this.recognize && this.parts.length <= 150 && this.attempts < 2) {
          this.attempts++;
          const controller = new AbortController();
          const clip = wave(Buffer.concat(this.parts), this.rate);
          // A timed-out clip already used the full Whisper budget. Report it
          // only if this pause ends the sentence. Other failures can retry.
          const pending = { controller };
          pending.result = this.recognize(clip, controller.signal).catch(
            (error) => {
              if (error?.cause?.name === "TimeoutError")
                pending.timeout = error;
            },
          );
          this.pending = pending;
        }
      }
      if (this.quiet >= this.pauseBlocks || this.parts.length >= 1500) {
        // The submitted turn now owns cancellation of the local request.
        let pending = this.pending;
        this.pending = null;
        const pcm = Buffer.concat(this.parts);
        const audio = wave(pcm, this.rate);
        if (this.live) {
          // Keep the speech without its trailing silence, in case it resumes.
          let end = this.parts.length;
          while (end > 0 && !isLoud(this.parts[end - 1])) end--;
          this.carry = {
            parts: this.parts.slice(0, Math.min(this.parts.length, end + 10)),
            at: Date.now(),
          };
          const live = this.live;
          const controller = new AbortController();
          controller.signal.addEventListener("abort", () => live.cancel());
          pending = { controller, result: live.finish(pcm).catch(() => "") };
        }
        this.active = false;
        this.reset();
        this.submit(audio, pending);
      }
    }
  }
}
module.exports = { Speech, wave, isLoud };
