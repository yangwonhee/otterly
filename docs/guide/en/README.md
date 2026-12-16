<p align="center"><img src="../../../assets/otter/idle.png" width="96" alt=""></p>

# Otterly user guide

[한국어](../ko/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-Hant/README.md)

Otterly is a small otter mic that runs your Mac by voice. Your speech is **transcribed on your own computer with Moonshine**, so a short command becomes text in about a tenth of a second and only that text goes to the model. No audio is uploaded, which makes it much cheaper than voice models, and speech recognition itself costs nothing.

## 1. Download and run

You need [Node.js](https://nodejs.org) 22.13 or later and [Git](https://git-scm.com). In Terminal:

```bash
git clone https://github.com/yangwonhee/otterly.git
cd otterly
npm install
npm start
```

The first time you speak, Otterly downloads the Moonshine model for your language once and keeps it on your computer. To build an app for your Applications folder, run `npm run dist` (it is not code-signed).

## 2. Pick your language

On first launch, choose a language. Otterly shows its screens, listens and replies in it.

<img src="01-language.png" width="520" alt="Language picker">

## 3. Connect

Under **Service**, pick a model:

- **ChatGPT plan · Codex**: works with your ChatGPT subscription. Sign in to the [Codex CLI](https://github.com/openai/codex) first.
- **Claude**: run `ant auth login`, or paste an Anthropic API key.

**On-device voice recognition** is on by default. Keep it on: it's faster, cheaper, and shows what you say in the menu bar. In a noisy room, turn on **auto-adjust voice detection**.

<img src="02-connection.png" width="520" alt="Connection settings">

## 4. Allow permissions

Allow three permissions. When all three say Ready, you're set.

- **Accessibility**: to click and type.
- **Screen Recording**: to see the screen.
- **Microphone**: to hear you.

<img src="03-permissions.png" width="520" alt="Permissions">

## 5. Follow the short tour

Only the otter mic floats on screen. A three-step tour shows you around the first time.

<img src="05-tour.png" width="320" alt="First-run tour">

## 6. Talk to it

- **Click the mic and just talk.** For example: "Open Safari and search the weather." Click again to stop.
- What it heard and what it's doing appear in the **menu bar**.
- Chimes mark each stage: do on start, re for each step, mi when done, sol on a problem.
- The otter animates while it works.
- **Drag** the mic anywhere you like.

Hover the mic to show the **otter button** (conversation history) and **Settings**.

<img src="06-mic.png" width="200" alt="Mic on hover">

## 7. Type instead

Press **Ctrl + Space** to open the text field.

<img src="07-typing.png" width="360" alt="Text field">

## 8. Replies and history

- Replies arrive in a speech bubble, with tables, lists and code rendered.
- Longer replies stay longer, and hovering keeps the bubble open.

<img src="08-reply.png" width="320" alt="Reply bubble with a table">

**Click the otter** to read the whole conversation again. History stays on your computer.

<img src="09-history.png" width="400" alt="Conversation history">

## 9. Let it remember you

Say something once, like "Rex means the Rex app" or "I prefer Safari", and Otterly remembers it in later conversations.

- A newer note on the same topic replaces the old one, and duplicates merge.
- Review, edit or delete notes line by line in **Settings → Preferences → What Otterly remembers about you**.
- Passwords and codes are never kept.

<img src="04-preferences.png" width="520" alt="Preferences">

## Stopping and shortcuts

| To                  | Do this                                                            |
| ------------------- | ------------------------------------------------------------------ |
| Stop a task         | **Esc** while it works (moving the mouse or typing also pauses it) |
| Open the text field | **Ctrl + Space**                                                   |
| Move the mic        | Drag it                                                            |
| Quit                | Settings → Preferences → **Quit** at the bottom                    |

## Languages

On-device Moonshine hears English, Korean, Japanese, Chinese, Arabic and French. The app is translated into English, Korean, and Simplified and Traditional Chinese.
