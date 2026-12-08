# Overwork AI Desktop

Overwork AI is a standalone Windows desktop application built with Electron, React, TypeScript, and the Gemini Live API (`@google/genai`). It enables real-time voice conversations with Gemini Live while allowing the model to inspect your screen and control the mouse cursor and keyboard through tool calling.

## Features

- **Real-time voice conversation**: Stream microphone audio to Gemini Live and hear spoken replies in real time, with a live two-way transcript and connection status indicator.
- **Desktop automation via tool calling**: Supports `move_mouse`, `click`, `double_click`, `type_text`, `press_key`, `hotkey`, `scroll`, `get_screen_size`, and `take_screenshot` with a live activity log.
- **Screen context**: Captures the primary display via Electron `desktopCapturer` so the model can see what is on screen before clicking or typing.
- **Safety controls**: Tool calls only execute while a live session is active, and a prominent Stop button halts automation and closes the session immediately.
- **Bring Your Own Key (BYOK)**: Your Gemini API key is stored locally on your machine using `electron-store` and is sent only to Google's Gemini API.

## Installation

### Option 1: Windows Installer (Recommended)

1. Download or locate the NSIS installer `Overwork AI Setup 1.0.0.exe` in the `release/` folder.
2. Run the installer and follow the setup wizard.
3. Launch **Overwork AI** from the Windows Start menu or Desktop shortcut.

### Option 2: Run from Source

```bash
npm install
npm run dev
```

To build the Windows installer yourself:

```bash
npm run dist
```

The installer `.exe` will be generated in `release/`.

## API Key Setup

1. Launch **Overwork AI**.
2. On first run, the **Welcome to Overwork AI** dialog prompts you for your Gemini API key (available from Google AI Studio).
3. Paste your key and click **Save Key**. It is saved locally and persists across app restarts.
4. To update or clear your key later, click **Settings** in the top-right corner of the window.

## Built With

Built using Electron, TypeScript, React (Vite), `@google/genai`, `@nut-tree-fork/nut-js`, `electron-store`, `electron-builder`, and Antigravity AI coding tools.
