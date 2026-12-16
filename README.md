<p align="center"><img src="assets/otter/idle.png" width="112" alt="Otterly"></p>

<h1 align="center">Otterly</h1>

<p align="center"><b>A tiny otter mic that runs your Mac by voice.</b><br>
Speech is recognized on your computer in about a tenth of a second, so only text goes to the model.</p>

<p align="center">
<a href="docs/guide/ko/README.md">한국어</a> ·
<a href="docs/guide/en/README.md">English</a> ·
<a href="docs/guide/zh-Hans/README.md">简体中文</a> ·
<a href="docs/guide/zh-Hant/README.md">繁體中文</a>
</p>

<p align="center"><img src="docs/guide/en/08-reply.png" width="320" alt="The otter mic with a reply bubble showing a table"></p>

## Why Otterly

- **Fast, on-device speech by default.** Otterly listens with [Moonshine](https://github.com/moonshine-ai/moonshine) on your own computer while you talk. On an Apple silicon Mac, a short command is transcribed in about **50 ms in English** and **110 ms in Korean**, and the words appear in the menu bar as you speak.
- **Cheaper than voice models.** No audio is uploaded. The model receives a few words of text instead of seconds of audio, and speech recognition itself costs nothing. It also works with a ChatGPT plan you already pay for.
- **Out of your way.** Only a small otter mic floats on screen. Drag it anywhere. Replies appear in a speech bubble, and what you said and what Otterly is doing show in the menu bar.
- **Readable replies.** Tables, lists and code render properly. Click the otter to open the full conversation history.
- **Remembers you.** Tell it once ("Rex means the Rex app", "I prefer Safari") and it keeps that across sessions, tidying its notes as they grow. You can review and edit them in Settings.
- **Knows when you're talking.** Silero voice activity detection adapts to the noise in your room, so it doesn't cut you off mid-sentence.
- **Pleasant to use.** Xylophone chimes for start, each step, done and errors; an otter that animates while it listens and works; a macOS-style Settings window; a first-run language picker and a short tour.

## Download and run

Otterly runs on macOS (Apple silicon recommended). Packaged releases are coming; for now, run it from source:

```bash
git clone https://github.com/yangwonhee/otterly.git
cd otterly
npm install
npm start
```

You need [Node.js](https://nodejs.org) 22.13 or later and [Git](https://git-scm.com). The first time you speak, Otterly downloads the Moonshine model for your language (about 100–250 MB) and keeps it on your computer.

To build an app you can put in Applications: `npm run dist` (the app is not code-signed).

## How to use it

The full guide with screenshots is in your language: [한국어](docs/guide/ko/README.md) · [English](docs/guide/en/README.md) · [简体中文](docs/guide/zh-Hans/README.md) · [繁體中文](docs/guide/zh-Hant/README.md).

1. **Pick your language.** Otterly shows its screens, listens and replies in it.
2. **Connect a model.** Sign in with your ChatGPT plan (through Codex) or add a Claude key.
3. **Allow permissions.** Accessibility (to click and type), Screen Recording (to see the screen) and Microphone.
4. **Click the mic and talk.** "Open Safari and search the weather." Click again to stop.
5. **Hover** the mic for Settings and the conversation history. **Ctrl + Space** opens a text field.
6. **Esc** stops Otterly while it's working. Moving the mouse or typing also pauses it.

## Speech languages

On-device Moonshine hears **English, Korean, Japanese, Chinese, Arabic and French**. The app itself is translated into English, Korean, Simplified and Traditional Chinese.

## Models

| Service                               | What you need                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| ChatGPT plan (Codex)                  | A ChatGPT subscription and the [Codex CLI](https://github.com/openai/codex) signed in |
| Claude                                | `ant auth login` or an Anthropic API key, then pick Opus 5.5, Sonnet 5.5 or Haiku 5.5 |
| Gemini Live, OpenRouter, local Ollama | See [local setup](docs/local.md) and [Linux](docs/linux.md)                           |

## Privacy

Speech is recognized on your computer. Otterly sends the model your words and, when it needs to see, a screenshot. Conversation history and what Otterly remembers about you stay on your computer.

## Credits

Released under the [MIT license](LICENSE). Speech recognition by [Moonshine](https://github.com/moonshine-ai/moonshine), voice detection by [Silero VAD](https://github.com/snakers4/silero-vad), Korean typeface [Pretendard](https://github.com/orioncactus/pretendard).
