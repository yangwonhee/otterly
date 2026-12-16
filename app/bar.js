const $ = (id) => document.getElementById(id);
const input = $("prompt");
const defaultPrompt = input.placeholder;
let wording;
let spoken = "";
let hint = defaultPrompt;
function preview(text) {
  spoken = text;
  input.placeholder = spoken || hint;
}
function applyLanguage(settings) {
  // Wayland has no voice button without text, so mini would show nothing.
  document.body?.classList?.toggle(
    "mini",
    settings.mini !== false && !settings.wayland,
  );
  const entry = settings.languages.find((l) => l.id === settings.language);
  wording = entry?.status;
  input.lang = $("answer").lang = entry?.id || "";
  hint =
    entry?.examples && entry.id !== "en"
      ? "“" + entry.examples[0] + "”"
      : tr(defaultPrompt);
  preview(spoken);
  refresh();
}
let voice = false,
  busy = false,
  stream,
  context,
  recorder,
  display,
  opening,
  displayVersion = 0,
  version = 0;
const video = document.createElement("video");
video.muted = true;
const panel = document.querySelector("main");
function resizeBar() {
  const style = getComputedStyle(panel);
  const settings = $("settings");
  let height =
    panel.offsetHeight +
    parseFloat(style.marginTop) +
    parseFloat(style.marginBottom);
  if (!settings.hidden) {
    // Ask for the full page even when it is squeezed into the compact window.
    const limit = parseFloat(getComputedStyle(settings).maxHeight);
    height += Math.min(settings.scrollHeight, limit) - settings.offsetHeight;
    // The sidebar layout has a fixed height; the panel may not have grown yet.
    height = Math.max(
      height,
      settings.offsetHeight +
        parseFloat(style.marginTop) +
        parseFloat(style.marginBottom),
    );
  }
  // Mini mode: size the window to what is visible (mic, or reply bubble).
  const mini = !!document.body?.classList?.contains("mini") && settings.hidden;
  const width = mini
    ? Math.max(
        $("command").getBoundingClientRect().width,
        $("response").hidden ? 0 : $("response").getBoundingClientRect().width,
        $("approval").hidden ? 0 : $("approval").getBoundingClientRect().width,
        $("tour").hidden ? 0 : $("tour").getBoundingClientRect().width,
        $("history").hidden ? 0 : $("history").getBoundingClientRect().width,
      ) +
      parseFloat(style.marginLeft) +
      parseFloat(style.marginRight) +
      4
    : undefined;
  sky.send("resize", height, !settings.hidden, width);
}
const barObserver = new ResizeObserver(resizeBar);
// Fold the text field away again when the bar loses focus.
// A typed draft keeps it open, so a later click can't send hidden text.
globalThis.window?.addEventListener("blur", () => {
  if (!input.value.trim()) document.body?.classList?.remove("typing");
});
barObserver.observe(panel);
// In mini mode the window follows the pill and bubble, which can outgrow it.
barObserver.observe($("command"));
barObserver.observe($("response"));
// Switching tabs can change the content height without resizing the panel.
for (const child of $("settings").children) barObserver.observe(child);

// The live state already has a dedicated line. Avoid opening an answer
// panel for a second copy of "Listening" on every quiet turn.
let listeningMessage = false;
function syncResponse() {
  $("response").hidden =
    !$("approval").hidden ||
    !$("answer").textContent ||
    (listeningMessage && voice && !$("identity").hidden);
}
// The otter appears and moves only while Otterly is working.
// It listens (raises a paw) while voice is on, and bobs while working.
const otterMoves = {
  work: [0, 1, 2, 3, 4, 5].map((i) => [
    `work-${i}`,
    [180, 120, 110, 140, 180, 140][i],
  ]),
  listen: [
    ["listen-0", 300],
    ["listen-1", 160],
    ["listen-2", 400],
    ["listen-1", 160],
  ],
};
let otterTimer = null;
let otterMove = null;
let otterFrame = 0;
function otter(move) {
  const img = $("otter");
  if (!img) return;
  img.hidden = !move;
  img.classList.toggle("listening", move === "listen");
  if (move === otterMove) return;
  if (otterTimer) clearTimeout(otterTimer);
  otterTimer = null;
  otterMove = move;
  otterFrame = 0;
  if (!move || typeof setTimeout !== "function") return;
  const frames = otterMoves[move];
  const next = () => {
    const [name, wait] = frames[otterFrame];
    img.src = `../assets/otter/${name}.png`;
    otterFrame = (otterFrame + 1) % frames.length;
    otterTimer = setTimeout(next, wait);
  };
  next();
}
function refresh() {
  const text = !!input.value.trim();
  $("go").hidden = !!prefs?.wayland && !text;
  $("go").classList.toggle("text", text);
  $("go").classList.toggle("voice", voice);
  $("go").title = text
    ? tr("Run command")
    : voice
      ? tr("End voice")
      : tr("Start voice");
  $("go").setAttribute("aria-label", $("go").title);
  $("stop").hidden = !busy && !voice;
  otter(busy ? "work" : voice ? "listen" : null);
  $("state").textContent = voice
    ? prefs?.liveModels?.[prefs.provider] || prefs?.provider === "minicpm"
      ? tr("Sharing mic + screen")
      : wording?.listening || tr("Listening")
    : busy
      ? wording?.working || tr("Working")
      : "";
  $("identity").classList.toggle("listening", voice);
  syncResponse();
}
// Mini mode shows only replies in the bubble. Progress like "Looking…" is
// in the menu bar already. Replies fade after 15 seconds.
let bubbleTimer;
function progress(text) {
  return (
    !text ||
    (text.length <= 40 && text.endsWith("…")) ||
    text === "Done" ||
    text === tr("Done") ||
    text === wording?.done
  );
}
// Longer replies stay longer; hovering the bubble keeps it open.
function bubbleTime(text) {
  return Math.min(90000, 15000 + String(text).length * 70);
}
function armBubble(text) {
  clearTimeout(bubbleTimer);
  if (typeof setTimeout !== "function") return;
  bubbleTimer = setTimeout(function close() {
    if ($("response").matches?.(":hover"))
      bubbleTimer = setTimeout(close, 2000);
    else status("");
  }, bubbleTime(text));
}
function status(text) {
  remember(text);
  if (!!document.body?.classList?.contains("mini")) {
    clearTimeout(bubbleTimer);
    if (progress(text)) text = "";
    else armBubble(text);
  }
  const answer = $("answer");
  const { scrollTop, scrollHeight, clientHeight, textContent } = answer;
  const atBottom = scrollHeight - clientHeight - scrollTop <= 1;
  listeningMessage = text === "Listening…" || text === tr("Listening…");
  const shown =
    wording && text === "Listening…"
      ? wording.listening + "…"
      : wording && text === "Done"
        ? wording.done
        : text;
  showMarkdown(answer, shown);
  syncResponse();
  // Keep the reader's place only while the same reply is growing or finishing.
  answer.scrollTop =
    !atBottom && answer.textContent.startsWith(textContent)
      ? scrollTop
      : answer.scrollHeight;
}
function fail(e) {
  status(
    tr(e.message.replace(/^Error invoking remote method '[^']+': Error: /, "")),
  );
}
input.oninput = () => {
  refresh();
  if (!prefs?.wayland && input.value.length === 1 && $("settings").hidden)
    sky.send("warm");
};
$("dismiss").onclick = () => status("");
function release() {
  version++;
  releaseDisplay();
}
function releaseDisplay() {
  displayVersion++;
  if (recorder?.state === "recording") recorder.stop();
  display?.getTracks().forEach((t) => t.stop());
  display = null;
  video.srcObject = null;
  frameCanvas.width = 0;
  opening = null;
}
function reset() {
  release();
  context?.close();
  context = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  voice = busy = false;
  $("approval").hidden = true;
  preview("");
  refresh();
}
async function startVoice(automatic) {
  const v = version;
  const session = await sky.invoke("voice", automatic);
  if (v !== version || !session) return;
  voice = true;
  refresh();
  const mic = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  if (v !== version) {
    mic.getTracks().forEach((t) => t.stop());
    return;
  }
  stream = mic;
  stream.getAudioTracks()[0].onended = () => {
    if (stream === mic) sky.send("stop");
  };
  context = new AudioContext({ sampleRate: session.rate || 24000 });
  await context.audioWorklet.addModule("audio.js");
  if (v !== version) return;
  const processor = new AudioWorkletNode(context, "pcm");
  processor.port.onmessage = (e) => {
    if (voice && v === version) sky.send("audio", e.data);
  };
  context
    .createMediaStreamSource(stream)
    .connect(processor)
    .connect(context.destination);
  await context.resume();
  if (v === version && session.capture) await capture();
}
$("command").onsubmit = async (e) => {
  e.preventDefault();
  if (!$("settings").hidden) return;
  if (input.value.trim()) {
    preview("");
    asked = input.value.trim();
    sky.send("command", input.value);
    input.value = "";
    refresh();
  } else if (prefs?.wayland) return;
  else if (voice) sky.send("stop");
  else await beginVoice();
};
// A second press while voice is still connecting would open another
// microphone that Stop never releases.
let starting;
async function beginVoice(automatic = false) {
  if (starting === version) return;
  const requested = (starting = version);
  try {
    if (!prefs?.onboarded) {
      await openSettings();
      return;
    }
    await startVoice(automatic);
  } catch (e) {
    // Stop can close the AudioContext while addModule is still loading.
    // A cancelled start must never shut down the next recording.
    if (requested !== version) return;
    sky.send("stop");
    setTimeout(() => fail(e), 60);
  } finally {
    if (starting === requested) starting = undefined;
  }
}
$("stop").onclick = () => sky.send("stop");
document.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    if (!$("settings").hidden) $("back").click();
    else sky.send("hide");
  }
};
function capture() {
  if (opening) return opening;
  const v = displayVersion;
  opening = (async () => {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 24 },
      audio: false,
    });
    if (v !== displayVersion) {
      s.getTracks().forEach((t) => t.stop());
      throw Error("Cancelled");
    }
    display = s;
    s.getVideoTracks()[0].onended = () => {
      if (s === display) sky.send("stop");
    };
    video.srcObject = s;
    await video.play();
  })();
  return opening;
}
const frameCanvas = document.createElement("canvas");
async function media(kind, arg, fresh = false) {
  if (fresh) {
    // Bind every GNOME recording to a new verified source. Leave the voice
    // session and any newer recording alone on failure or cancellation.
    releaseDisplay();
    const current = displayVersion;
    try {
      return await media(kind, arg);
    } finally {
      if (current === displayVersion) releaseDisplay();
    }
  }
  await capture();
  if (kind === "record") {
    const parts = [];
    const blob = await new Promise((resolve, reject) => {
      recorder = new MediaRecorder(display, { mimeType: "video/webm" });
      const current = recorder;
      current.ondataavailable = (e) => parts.push(e.data);
      current.onerror = () => reject(Error("Recording failed"));
      current.onstop = () => resolve(new Blob(parts));
      current.start();
      setTimeout(() => {
        if (current.state === "recording") current.stop();
      }, arg * 1000);
    });
    return blob.arrayBuffer();
  }
  const { videoWidth: w, videoHeight: h } = video;
  const c = kind === "crop" ? document.createElement("canvas") : frameCanvas;
  const r = kind === "crop" ? arg : { x: 0, y: 0, w: 1000, h: 1000 };
  const scale = kind === "crop" ? 1 : Math.min(1, 1440 / Math.max(w, h));
  const width = Math.max(1, Math.round(((w * r.w) / 1000) * scale));
  const height = Math.max(1, Math.round(((h * r.h) / 1000) * scale));
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  c.getContext("2d").drawImage(
    video,
    (w * r.x) / 1000,
    (h * r.y) / 1000,
    (w * r.w) / 1000,
    (h * r.h) / 1000,
    0,
    0,
    c.width,
    c.height,
  );
  return kind === "crop" ? c.toDataURL() : c.toDataURL("image/jpeg", 0.78);
}
sky.on("ui", async (name, data) => {
  if (name === "updateProgress") {
    $("checkUpdates").disabled = !!data;
    $("updateStatus").textContent = data || tr("Updates from GitHub");
    return;
  }
  switch (name) {
    case "setup":
      input.value = data;
      refresh();
      if ($("settings").hidden) $("gear").click();
      break;
    case "reconnect":
      if ($("settings").hidden) openSettings(null, true);
      break;
    case "model":
      displayModel(prefs.provider, data);
      break;
    case "focus":
      input.focus();
      break;
    case "expand":
      document.body?.classList?.add("typing");
      break;
    case "review":
      $("approval").hidden = !data;
      syncResponse();
      break;
    case "status":
      status(data);
      break;
    case "partial":
      if (data && String(data).trim()) asked = String(data).trim();
      preview(data);
      break;
    case "busy":
      busy = data;
      refresh();
      break;
    case "reset":
      reset();
      break;
    case "release":
      release();
      break;
    case "cancel":
      if (recorder?.state === "recording") recorder.stop();
      break;
    case "media":
      try {
        sky.send(
          "result",
          data.id,
          await media(data.kind, data.arg, data.fresh),
        );
      } catch (e) {
        sky.send("result", data.id, null, e.message);
      }
  }
});
input.focus();

// First-run tour: three otter tips under the mic, shown once after setup.
const tourSteps = [
  ["tour-mic", "Press the microphone and just talk. Press it again to stop."],
  [
    "tour-hover",
    "Hover the microphone for settings. What you say appears in the menu bar.",
  ],
  [
    "tour-type",
    "Press {shortcut} to type instead. Replies show up here in a bubble.",
  ],
];
let tourAt = -1;
let tourTimer;
function tourDone() {
  try {
    const store = globalThis.localStorage;
    return !store || store.getItem("otterly-tour") === "done";
  } catch {
    return true;
  }
}
function showTour(step) {
  clearTimeout(tourTimer);
  tourAt = step;
  if (step >= tourSteps.length) {
    $("tour").hidden = true;
    try {
      globalThis.localStorage?.setItem("otterly-tour", "done");
    } catch {}
    return;
  }
  const [art, text] = tourSteps[step];
  $("tourArt").onerror = () => {
    $("tourArt").onerror = null;
    $("tourArt").src = "../assets/otter/idle.png";
  };
  $("tourArt").src = `../assets/otter/${art}.png`;
  $("tourText").textContent = tr(text).replace(
    "{shortcut}",
    prefs?.shortcut || "Ctrl + Space",
  );
  $("tourStep").textContent = `${step + 1} / ${tourSteps.length}`;
  $("tourNext").textContent =
    step === tourSteps.length - 1 ? tr("Got it") : tr("Next");
  $("tourSkip").textContent = tr("Skip");
  $("tourSkip").hidden = step === tourSteps.length - 1;
  $("tour").hidden = false;
  // Moves on by itself if left alone, so it never blocks the bar.
  if (typeof setTimeout === "function")
    tourTimer = setTimeout(() => showTour(step + 1), 12000);
}
function startTour() {
  if (tourAt >= 0 || tourDone() || prefs?.wayland) return;
  showTour(0);
}
$("tourNext").onclick = () => showTour(tourAt + 1);
$("tourSkip").onclick = () => showTour(tourSteps.length);

// Mini bar: press and drag anywhere on the pill (the mic too) to move it.
// A press that moves less than 4px is still a click.
{
  let start = null;
  let dragged = false;
  const pill = $("command");
  pill.addEventListener?.("pointerdown", (e) => {
    if (!document.body?.classList?.contains("mini") || e.button !== 0) return;
    if (e.target === input) return;
    start = { x: e.screenX, y: e.screenY, id: e.pointerId };
    dragged = false;
  });
  pill.addEventListener?.("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.screenX - start.x;
    const dy = e.screenY - start.y;
    if (!dragged && Math.hypot(dx, dy) < 4) return;
    if (!dragged) {
      dragged = true;
      pill.setPointerCapture?.(e.pointerId);
      document.body.classList.add("dragging");
      sky.send("drag", "start");
    }
    sky.send("drag", "move", dx, dy);
  });
  const end = () => {
    start = null;
    document.body?.classList?.remove("dragging");
  };
  pill.addEventListener?.("pointerup", end);
  pill.addEventListener?.("pointercancel", end);
  // Swallow the click that ends a drag so it doesn't toggle voice.
  pill.addEventListener?.(
    "click",
    (e) => {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
}

// ── Conversation history ────────────────────────────────────────────────
// Every request and reply is kept (on this computer only) so a reply that
// faded from the bubble can be read again. Clicking the otter opens it.
function showMarkdown(el, text) {
  const md = globalThis.markdown;
  if (!md || !text || typeof el.replaceChildren !== "function") {
    el.textContent = text;
    return;
  }
  el.replaceChildren(md.render(text, document));
  // textContent still gives the plain reply for the scroll logic.
}
const historyKey = "otterly-history";
let asked = "";
let chats = [];
try {
  chats = JSON.parse(globalThis.localStorage?.getItem(historyKey) || "[]");
  if (!Array.isArray(chats)) chats = [];
} catch {
  chats = [];
}
let saveTimer;
function saveChats() {
  clearTimeout(saveTimer);
  if (typeof setTimeout !== "function") return;
  saveTimer = setTimeout(() => {
    try {
      globalThis.localStorage?.setItem(
        historyKey,
        JSON.stringify(chats.slice(-200)),
      );
    } catch {}
  }, 400);
}
function reply(text) {
  return (
    !progress(text) &&
    text !== "Listening…" &&
    text !== tr("Listening…") &&
    !/^(Paused|일시 중지)/.test(text)
  );
}
function remember(text) {
  if (typeof text !== "string" || !reply(text)) return;
  const last = chats[chats.length - 1];
  if (asked) {
    chats.push({ role: "user", text: asked, at: Date.now() });
    asked = "";
    chats.push({ role: "otter", text, at: Date.now() });
  } else if (
    last?.role === "otter" &&
    (text.startsWith(last.text) || last.text.startsWith(text))
  )
    // A streamed reply growing (or settling) in place.
    last.text = text.length >= last.text.length ? text : last.text;
  else chats.push({ role: "otter", text, at: Date.now() });
  if (chats.length > 200) chats = chats.slice(-200);
  saveChats();
  if (!$("history").hidden) drawHistory();
}
function drawHistory() {
  const list = $("historyList");
  if (typeof list.replaceChildren !== "function") return;
  const atBottom = list.scrollHeight - list.clientHeight - list.scrollTop <= 24;
  list.replaceChildren(
    ...chats.map((m) => {
      const item = document.createElement("div");
      item.className = "chat " + m.role;
      item.dir = "auto";
      if (m.role === "user") item.textContent = m.text;
      else showMarkdown(item, m.text);
      return item;
    }),
  );
  $("historyEmpty").hidden = chats.length > 0;
  if (atBottom) list.scrollTop = list.scrollHeight;
}
function openHistory(open = $("history").hidden) {
  $("history").hidden = !open;
  document.body?.classList?.toggle("chatting", open);
  if (open) {
    status("");
    drawHistory();
    $("historyList").scrollTop = $("historyList").scrollHeight;
  }
  resizeBar();
}
$("chats").onclick = (e) => {
  e.stopPropagation();
  openHistory();
};
$("otter").onclick = () => openHistory(true);
$("answer").onclick = () => openHistory(true);
$("historyClose").onclick = () => openHistory(false);
$("historyClear").onclick = () => {
  chats = [];
  saveChats();
  drawHistory();
};
barObserver.observe($("history"));
