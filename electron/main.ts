import { app, BrowserWindow, desktopCapturer, ipcMain, screen as electronScreen, session, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import Store from 'electron-store';
import {
  Button,
  Key,
  Point,
  keyboard,
  mouse,
  screen as nutScreen,
} from '@nut-tree-fork/nut-js';

interface SagePrefs {
  theme: 'light' | 'dark' | 'system' | 'vivid';
  ambientColor:
    | 'cyber-neon'
    | 'aurora-mint'
    | 'sunset-flare'
    | 'royal-indigo'
    | 'electric-gold'
    | 'studio-platinum'
    | 'prism-rainbow';
  ambientIntensity: 'low' | 'medium' | 'high';
  clickThroughWhenIdle: boolean;
  voiceConversations: boolean;
  microphoneDeviceId: string;
  softenOtherSound: boolean;
  desktopVision: boolean;
  launchAtLogin: boolean;
  attachToTopEdge: boolean;
}

const DEFAULT_SAGE_PREFS: SagePrefs = {
  theme: 'system',
  ambientColor: 'cyber-neon',
  ambientIntensity: 'medium',
  clickThroughWhenIdle: false,
  voiceConversations: false,
  microphoneDeviceId: 'default',
  softenOtherSound: false,
  desktopVision: true,
  launchAtLogin: false,
  attachToTopEdge: false,
};

interface ConfigSchema {
  geminiApiKey: string;
  languageCode: string;
  sagePrefs: SagePrefs;
}

const store = new Store<ConfigSchema>({
  name: 'overwork-config',
  defaults: {
    geminiApiKey: '',
    languageCode: '',
    sagePrefs: DEFAULT_SAGE_PREFS,
  },
});

function sanitizeSagePrefs(raw: unknown): SagePrefs {
  const input = raw && typeof raw === 'object' ? (raw as Partial<SagePrefs>) : {};
  return {
    theme:
      input.theme === 'light' ||
      input.theme === 'dark' ||
      input.theme === 'system' ||
      input.theme === 'vivid'
        ? input.theme
        : DEFAULT_SAGE_PREFS.theme,
    ambientColor:
      input.ambientColor === 'cyber-neon' ||
      input.ambientColor === 'aurora-mint' ||
      input.ambientColor === 'sunset-flare' ||
      input.ambientColor === 'royal-indigo' ||
      input.ambientColor === 'electric-gold' ||
      input.ambientColor === 'studio-platinum' ||
      input.ambientColor === 'prism-rainbow'
        ? input.ambientColor
        : DEFAULT_SAGE_PREFS.ambientColor,
    ambientIntensity:
      input.ambientIntensity === 'low' ||
      input.ambientIntensity === 'medium' ||
      input.ambientIntensity === 'high'
        ? input.ambientIntensity
        : DEFAULT_SAGE_PREFS.ambientIntensity,
    clickThroughWhenIdle: Boolean(input.clickThroughWhenIdle),
    voiceConversations: Boolean(input.voiceConversations),
    microphoneDeviceId:
      typeof input.microphoneDeviceId === 'string' && input.microphoneDeviceId.trim()
        ? input.microphoneDeviceId.trim()
        : DEFAULT_SAGE_PREFS.microphoneDeviceId,
    softenOtherSound: Boolean(input.softenOtherSound),
    desktopVision:
      typeof input.desktopVision === 'boolean'
        ? input.desktopVision
        : DEFAULT_SAGE_PREFS.desktopVision,
    launchAtLogin: Boolean(input.launchAtLogin),
    attachToTopEdge: Boolean(input.attachToTopEdge),
  };
}

function applySagePrefsToSystemAndWindow(prefs: SagePrefs): void {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(prefs.launchAtLogin) });
  } catch {
    // Ignore login item errors in unsupported dev environments
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    // TODO: Point setIgnoreMouseEvents and setPosition to the dedicated Island Bar BrowserWindow once it exists.
    mainWindow.setIgnoreMouseEvents(Boolean(prefs.clickThroughWhenIdle), { forward: true });

    if (prefs.attachToTopEdge) {
      const { workArea } = electronScreen.getPrimaryDisplay();
      const [winWidth] = mainWindow.getSize();
      const targetX = workArea.x + Math.max(0, Math.round((workArea.width - winWidth) / 2));
      mainWindow.setPosition(targetX, workArea.y);
    }
  }
}

// Configure nut.js for responsive, reliable automation
mouse.config.autoDelayMs = 25;
mouse.config.mouseSpeed = 1600;
keyboard.config.autoDelayMs = 10;

let mainWindow: BrowserWindow | null = null;
let automationActive = false;
let automationAborted = false;

const KEY_ALIASES: Record<string, Key> = {
  ctrl: Key.LeftControl,
  control: Key.LeftControl,
  leftctrl: Key.LeftControl,
  rightctrl: Key.RightControl,
  alt: Key.LeftAlt,
  option: Key.LeftAlt,
  leftalt: Key.LeftAlt,
  rightalt: Key.RightAlt,
  shift: Key.LeftShift,
  leftshift: Key.LeftShift,
  rightshift: Key.RightShift,
  win: Key.LeftWin,
  windows: Key.LeftWin,
  super: Key.LeftSuper,
  cmd: Key.LeftCmd,
  command: Key.LeftCmd,
  meta: Key.LeftMeta,
  enter: Key.Enter,
  return: Key.Return,
  esc: Key.Escape,
  escape: Key.Escape,
  space: Key.Space,
  spacebar: Key.Space,
  ' ': Key.Space,
  tab: Key.Tab,
  backspace: Key.Backspace,
  delete: Key.Delete,
  del: Key.Delete,
  insert: Key.Insert,
  home: Key.Home,
  end: Key.End,
  pageup: Key.PageUp,
  pagedown: Key.PageDown,
  up: Key.Up,
  arrowup: Key.Up,
  down: Key.Down,
  arrowdown: Key.Down,
  left: Key.Left,
  arrowleft: Key.Left,
  right: Key.Right,
  arrowright: Key.Right,
  capslock: Key.CapsLock,
  printscreen: Key.Print,
  print: Key.Print,
  pause: Key.Pause,
  minus: Key.Minus,
  '-': Key.Minus,
  equal: Key.Equal,
  '=': Key.Equal,
  comma: Key.Comma,
  ',': Key.Comma,
  period: Key.Period,
  '.': Key.Period,
  slash: Key.Slash,
  '/': Key.Slash,
  backslash: Key.Backslash,
  '\\': Key.Backslash,
  semicolon: Key.Semicolon,
  ';': Key.Semicolon,
  quote: Key.Quote,
  "'": Key.Quote,
  grave: Key.Grave,
  '`': Key.Grave,
  leftbracket: Key.LeftBracket,
  '[': Key.LeftBracket,
  rightbracket: Key.RightBracket,
  ']': Key.RightBracket,
};

function resolveKey(raw: string): Key {
  const normalized = raw.trim().toLowerCase();
  if (normalized in KEY_ALIASES) {
    return KEY_ALIASES[normalized];
  }
  if (/^[a-z]$/.test(normalized)) {
    const upper = normalized.toUpperCase() as keyof typeof Key;
    if (Key[upper] !== undefined) return Key[upper];
  }
  if (/^[0-9]$/.test(normalized)) {
    const numKey = `Num${normalized}` as keyof typeof Key;
    if (Key[numKey] !== undefined) return Key[numKey];
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(normalized)) {
    const fKey = normalized.toUpperCase() as keyof typeof Key;
    if (Key[fKey] !== undefined) return Key[fKey];
  }
  // Exact enum key fallback (case-insensitive)
  for (const k of Object.keys(Key)) {
    if (isNaN(Number(k)) && k.toLowerCase() === normalized) {
      return Key[k as keyof typeof Key];
    }
  }
  throw new Error(`Unsupported key name: "${raw}"`);
}

function resolveButton(raw?: unknown): Button {
  const btn = typeof raw === 'string' ? raw.trim().toLowerCase() : 'left';
  if (btn === 'right') return Button.RIGHT;
  if (btn === 'middle') return Button.MIDDLE;
  return Button.LEFT;
}

let cachedScreenSize: { width: number; height: number } | null = null;

async function getScreenDimensions(): Promise<{ width: number; height: number }> {
  if (!cachedScreenSize) {
    cachedScreenSize = {
      width: await nutScreen.width(),
      height: await nutScreen.height(),
    };
  }
  return cachedScreenSize;
}

async function captureScreen(): Promise<{
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
}> {
  const { width, height } = await getScreenDimensions();
  const maxThumbWidth = 1024;
  const scale = width > maxThumbWidth ? maxThumbWidth / width : 1;
  const thumbWidth = Math.max(1, Math.round(width * scale));
  const thumbHeight = Math.max(1, Math.round(height * scale));

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: thumbWidth, height: thumbHeight },
  });

  if (!sources.length) {
    throw new Error('No screen source available for capture');
  }

  const primary = sources[0];
  const jpegBuffer = primary.thumbnail.toJPEG(50);
  return {
    base64: jpegBuffer.toString('base64'),
    mimeType: 'image/jpeg',
    width,
    height,
    imageWidth: thumbWidth,
    imageHeight: thumbHeight,
  };
}

const SITE_ALIASES: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  google: 'https://www.google.com',
  gmail: 'https://mail.google.com',
  github: 'https://github.com',
  gemini: 'https://gemini.google.com',
  wikipedia: 'https://www.wikipedia.org',
  reddit: 'https://www.reddit.com',
  linkedin: 'https://www.linkedin.com',
  facebook: 'https://www.facebook.com',
  x: 'https://x.com',
  twitter: 'https://x.com',
};

function getSystem32Exe(exeName: string): string {
  const winDir = process.env.WINDIR || 'C:\\Windows';
  return path.join(winDir, 'System32', exeName);
}

const APP_CANDIDATES: Record<string, () => string[]> = {
  notepad: () => [getSystem32Exe('notepad.exe')],
  calculator: () => [getSystem32Exe('calc.exe')],
  calc: () => [getSystem32Exe('calc.exe')],
  paint: () => [getSystem32Exe('mspaint.exe')],
  mspaint: () => [getSystem32Exe('mspaint.exe')],
  explorer: () => [path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe')],
  'file explorer': () => [path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe')],
  cmd: () => [getSystem32Exe('cmd.exe')],
  'command prompt': () => [getSystem32Exe('cmd.exe')],
  powershell: () => [path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')],
  'task manager': () => [getSystem32Exe('Taskmgr.exe')],
  chrome: () => [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ],
  'google chrome': () => APP_CANDIDATES.chrome(),
  edge: () => [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
  ],
  'microsoft edge': () => APP_CANDIDATES.edge(),
  vscode: () => [
    path.join(process.env.LOCALAPPDATA || '', 'Programs\\Microsoft VS Code\\Code.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft VS Code\\Code.exe'),
  ],
  'vs code': () => APP_CANDIDATES.vscode(),
  'visual studio code': () => APP_CANDIDATES.vscode(),
};

async function collectStartMenuShortcuts(): Promise<Array<{ name: string; filePath: string }>> {
  const roots = [
    path.join(process.env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
  ].filter(Boolean);

  const results: Array<{ name: string; filePath: string }> = [];
  async function walk(dir: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk')) {
        results.push({
          name: entry.name.slice(0, -4),
          filePath: fullPath,
        });
      }
    }
  }

  for (const root of roots) {
    await walk(root);
  }
  return results;
}

async function openAppOrWebsite(
  rawTarget: string
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const trimmed = rawTarget.trim();
  if (!trimmed) {
    return { ok: false, error: 'open_app_or_website requires a target name or URL.' };
  }

  const lower = trimmed.toLowerCase();

  // 1. Explicit http/https URL
  if (/^https?:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, error: `Invalid URL: "${trimmed}"` };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `Unsupported URL protocol: "${parsed.protocol}"` };
    }
    await shell.openExternal(parsed.toString());
    return { ok: true, result: { opened: parsed.toString(), kind: 'website' } };
  }

  // 2. Known website alias or bare domain (e.g. "youtube" or "example.com")
  if (lower in SITE_ALIASES) {
    const url = SITE_ALIASES[lower];
    await shell.openExternal(url);
    return { ok: true, result: { opened: url, kind: 'website' } };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !fs.existsSync(trimmed)) {
    const url = `https://${trimmed}`;
    await shell.openExternal(url);
    return { ok: true, result: { opened: url, kind: 'website' } };
  }

  // 3. Direct filesystem path
  if (fs.existsSync(trimmed)) {
    const errMsg = await shell.openPath(trimmed);
    if (errMsg) return { ok: false, error: errMsg };
    return { ok: true, result: { opened: trimmed, kind: 'app' } };
  }

  // 4. Known Windows / common app candidates
  if (lower in APP_CANDIDATES) {
    const candidates = APP_CANDIDATES[lower]();
    for (const candidate of candidates) {
      if (candidate && fs.existsSync(candidate)) {
        const errMsg = await shell.openPath(candidate);
        if (!errMsg) {
          return { ok: true, result: { opened: trimmed, kind: 'app', path: candidate } };
        }
      }
    }
  }

  // 5. Start Menu shortcut search
  const shortcuts = await collectStartMenuShortcuts();
  const exactMatches = shortcuts.filter((s) => s.name.toLowerCase() === lower);
  if (exactMatches.length === 1) {
    const errMsg = await shell.openPath(exactMatches[0].filePath);
    if (errMsg) return { ok: false, error: errMsg };
    return {
      ok: true,
      result: { opened: exactMatches[0].name, kind: 'app', path: exactMatches[0].filePath },
    };
  }

  const partialMatches = shortcuts.filter(
    (s) => s.name.toLowerCase().includes(lower) && !s.name.toLowerCase().includes('uninstall')
  );
  if (partialMatches.length === 1) {
    const errMsg = await shell.openPath(partialMatches[0].filePath);
    if (errMsg) return { ok: false, error: errMsg };
    return {
      ok: true,
      result: { opened: partialMatches[0].name, kind: 'app', path: partialMatches[0].filePath },
    };
  }
  if (partialMatches.length > 1) {
    const names = Array.from(new Set(partialMatches.map((m) => m.name))).slice(0, 5);
    return {
      ok: false,
      error: `Ambiguous app name "${trimmed}". Matches: ${names.join(', ')}. Ask the user which one to open.`,
    };
  }

  return {
    ok: false,
    error: `Could not find application or website "${trimmed}". Ask the user for a more specific name or URL.`,
  };
}

async function saveSpokenNote(
  content: string
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const trimmed = content.trim();
  if (!trimmed) {
    return { ok: false, error: 'take_note requires non-empty content.' };
  }
  const userDataDir = app.getPath('userData');
  await fs.promises.mkdir(userDataDir, { recursive: true });
  const notesPath = path.join(userDataDir, 'notes.txt');
  const now = new Date();
  const timestamp = now.toISOString();
  const localLabel = `${now.toLocaleDateString()} ${now.toLocaleTimeString()}`;
  const line = `[${localLabel}] ${trimmed}\n`;
  await fs.promises.appendFile(notesPath, line, 'utf8');
  return {
    ok: true,
    result: { saved: true, timestamp, localTime: localLabel, file: notesPath, content: trimmed },
  };
}

function getCurrentTimeAndDate(): { ok: boolean; result: unknown } {
  const now = new Date();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  return {
    ok: true,
    result: {
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      date: now.toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }),
      weekday: now.toLocaleDateString([], { weekday: 'long' }),
      timezone,
      iso: now.toISOString(),
    },
  };
}

async function executeAutomationTool(
  name: string,
  args: Record<string, unknown>
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  if (!automationActive || automationAborted) {
    return {
      ok: false,
      error: 'Automation halted: no active live session.',
    };
  }

  try {
    switch (name) {
      case 'get_screen_size': {
        return { ok: true, result: await getScreenDimensions() };
      }

      case 'take_screenshot': {
        const shot = await captureScreen();
        return { ok: true, result: shot };
      }

      case 'move_mouse': {
        const x = Number(args.x);
        const y = Number(args.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          return { ok: false, error: 'Invalid coordinates for move_mouse' };
        }
        const width = await nutScreen.width();
        const height = await nutScreen.height();
        const clampedX = Math.max(0, Math.min(Math.round(x), width - 1));
        const clampedY = Math.max(0, Math.min(Math.round(y), height - 1));
        await mouse.setPosition(new Point(clampedX, clampedY));
        return { ok: true, result: { x: clampedX, y: clampedY } };
      }

      case 'click': {
        const button = resolveButton(args.button);
        await mouse.click(button);
        return { ok: true, result: { button: Button[button].toLowerCase() } };
      }

      case 'double_click': {
        const button = resolveButton(args.button);
        await mouse.doubleClick(button);
        return { ok: true, result: { button: Button[button].toLowerCase() } };
      }

      case 'type_text': {
        const text = typeof args.text === 'string' ? args.text : '';
        if (!text) {
          return { ok: false, error: 'type_text requires non-empty text' };
        }
        // Type in small chunks so Stop can interrupt long typing promptly
        const chunkSize = 20;
        for (let i = 0; i < text.length; i += chunkSize) {
          if (!automationActive || automationAborted) {
            return { ok: false, error: 'Automation halted during typing.' };
          }
          await keyboard.type(text.slice(i, i + chunkSize));
        }
        return { ok: true, result: { typedLength: text.length } };
      }

      case 'press_key': {
        const rawKey = typeof args.key === 'string' ? args.key : '';
        if (!rawKey) {
          return { ok: false, error: 'press_key requires a key name' };
        }
        const key = resolveKey(rawKey);
        await keyboard.pressKey(key);
        await keyboard.releaseKey(key);
        return { ok: true, result: { key: rawKey } };
      }

      case 'hotkey': {
        const rawKeys = Array.isArray(args.keys) ? args.keys : [];
        if (!rawKeys.length) {
          return { ok: false, error: 'hotkey requires a non-empty array of keys' };
        }
        const resolved = rawKeys.map((k) => resolveKey(String(k)));
        await keyboard.pressKey(...resolved);
        await keyboard.releaseKey(...resolved.slice().reverse());
        return { ok: true, result: { keys: rawKeys } };
      }

      case 'scroll': {
        const direction =
          typeof args.direction === 'string' ? args.direction.trim().toLowerCase() : 'down';
        const amount = Math.max(1, Math.min(2000, Math.round(Number(args.amount) || 300)));
        if (direction === 'up') {
          await mouse.scrollUp(amount);
        } else if (direction === 'down') {
          await mouse.scrollDown(amount);
        } else if (direction === 'left') {
          await mouse.scrollLeft(amount);
        } else if (direction === 'right') {
          await mouse.scrollRight(amount);
        } else {
          return { ok: false, error: `Unsupported scroll direction: "${direction}"` };
        }
        return { ok: true, result: { direction, amount } };
      }

      case 'open_app_or_website': {
        const target = typeof args.target === 'string' ? args.target : '';
        return openAppOrWebsite(target);
      }

      case 'take_note': {
        const content = typeof args.content === 'string' ? args.content : '';
        return saveSpokenNote(content);
      }

      case 'get_time_and_date': {
        return getCurrentTimeAndDate();
      }

      default:
        return { ok: false, error: `Unknown tool: "${name}"` };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1020,
    height: 760,
    minWidth: 820,
    minHeight: 620,
    title: 'Overwork AI',
    autoHideMenuBar: true,
    backgroundColor: '#f8f9fa',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    automationActive = false;
    automationAborted = true;
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  // Allow microphone access for Gemini Live voice input
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'mediaKeySystem') {
      callback(true);
    } else {
      callback(false);
    }
  });

  ipcMain.handle('settings:get-api-key', () => {
    return store.get('geminiApiKey', '');
  });

  ipcMain.handle('settings:set-api-key', (_event, key: string) => {
    store.set('geminiApiKey', typeof key === 'string' ? key.trim() : '');
  });

  ipcMain.handle('settings:clear-api-key', () => {
    store.delete('geminiApiKey');
  });

  ipcMain.handle('settings:get-language', () => {
    return store.get('languageCode', '');
  });

  ipcMain.handle('settings:set-language', (_event, code: string) => {
    store.set('languageCode', typeof code === 'string' ? code.trim() : '');
  });

  ipcMain.handle('settings:get-sage-prefs', () => {
    const stored = store.get('sagePrefs', DEFAULT_SAGE_PREFS);
    return sanitizeSagePrefs(stored);
  });

  ipcMain.handle('settings:set-sage-prefs', (_event, rawPrefs: SagePrefs) => {
    const clean = sanitizeSagePrefs(rawPrefs);
    store.set('sagePrefs', clean);
    applySagePrefsToSystemAndWindow(clean);
  });

  ipcMain.handle('window:set-ignore-mouse-events', (_event, ignore: boolean) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      // TODO: Point setIgnoreMouseEvents to the dedicated Island Bar BrowserWindow once it exists.
      mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
    }
  });

  ipcMain.handle('desktop:get-screen-size', async () => {
    const width = await nutScreen.width();
    const height = await nutScreen.height();
    return { width, height };
  });

  ipcMain.handle('desktop:take-screenshot', async () => {
    return captureScreen();
  });

  ipcMain.handle('automation:set-active', (_event, active: boolean) => {
    automationActive = Boolean(active);
    if (automationActive) {
      automationAborted = false;
    }
  });

  ipcMain.handle('automation:stop', () => {
    automationActive = false;
    automationAborted = true;
  });

  ipcMain.handle(
    'automation:execute-tool',
    async (_event, name: string, args: Record<string, unknown>) => {
      return executeAutomationTool(name, args ?? {});
    }
  );

  createWindow();
  applySagePrefsToSystemAndWindow(sanitizeSagePrefs(store.get('sagePrefs', DEFAULT_SAGE_PREFS)));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
  applySagePrefsToSystemAndWindow(sanitizeSagePrefs(store.get('sagePrefs', DEFAULT_SAGE_PREFS)));
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
