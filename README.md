# Overwork AI

Overwork AI is a standalone Windows desktop application for real-time voice conversations with Gemini Live, with built-in mouse, keyboard, and screen control through tool calling.

## Features

- **Live Gemini voice conversation**: Talk in real time over WebSocket with low-latency audio streaming, live two-way transcripts, connection status, and a language picker (Auto-detect or specific language).
- **BYOK (Bring Your Own Key)**: Enter your own Gemini API key in Settings.
- **Mouse and keyboard control**: Model tool calling for `move_mouse`, `click`, `double_click`, `type_text`, `press_key`, `hotkey`, `scroll`, and `get_screen_size`.
- **Screen screenshots**: Captures the primary display with Electron `desktopCapturer` so the model can inspect the screen when needed.
- **Live activity log and Stop control**: Every tool call and result appears in the Tool Activity panel, and the Stop button halts automation immediately.

## How to Install

1. Download `Overwork AI Setup 1.0.0.exe` from the [GitHub Releases](https://github.com/nahiyandev/Conversation/releases) page.
2. Run the installer and follow the setup wizard (Windows 10/11 64-bit).
3. Launch **Overwork AI** from the Start menu or Desktop shortcut.

To run from source:

```bash
npm install
npm run dev
```

To build the Windows installer from source:

```bash
npm run build
npm run dist
```

## Get a Gemini API Key

1. Visit [aistudio.google.com](https://aistudio.google.com) and sign in with your Google account.
2. Create a Gemini API key.

## How to Use

1. Open **Overwork AI** - on first run, the Settings dialog opens automatically (or click **Settings** in the top-right corner).
2. Paste your Gemini API key, optionally choose a language (default is **Auto-detect**), and click **Save Settings**.
3. Click **Start Talking** to connect to Gemini Live and begin speaking.
4. Use **Stop** at any time to halt desktop automation and close the live session.

## Tech Stack

- Electron + TypeScript + React (Vite)
- `@google/genai` (Gemini Live API)
- `nut.js` (`@nut-tree-fork/nut-js`) for mouse and keyboard automation
- `electron-store` for local settings storage
- `electron-builder` (NSIS Windows installer)
- Built with Antigravity AI coding tools

## Privacy

- Your Gemini API key is stored locally on your computer using `electron-store` and is never sent anywhere except Google's Gemini API.
- Microphone audio and requested screenshots are sent directly from your machine to Google's Gemini Live API only while a live session is active.
