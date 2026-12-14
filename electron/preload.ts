import { contextBridge, ipcRenderer } from 'electron';

export interface ScreenSize {
  width: number;
  height: number;
}

export interface ScreenshotResult {
  base64: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface ToolExecResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface SagePrefs {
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

contextBridge.exposeInMainWorld('overwork', {
  getApiKey: (): Promise<string> => ipcRenderer.invoke('settings:get-api-key'),
  setApiKey: (key: string): Promise<void> => ipcRenderer.invoke('settings:set-api-key', key),
  clearApiKey: (): Promise<void> => ipcRenderer.invoke('settings:clear-api-key'),
  getLanguage: (): Promise<string> => ipcRenderer.invoke('settings:get-language'),
  setLanguage: (code: string): Promise<void> => ipcRenderer.invoke('settings:set-language', code),
  getSagePrefs: (): Promise<SagePrefs> => ipcRenderer.invoke('settings:get-sage-prefs'),
  setSagePrefs: (prefs: SagePrefs): Promise<void> =>
    ipcRenderer.invoke('settings:set-sage-prefs', prefs),
  setIgnoreMouseEvents: (ignore: boolean): Promise<void> =>
    ipcRenderer.invoke('window:set-ignore-mouse-events', ignore),

  getScreenSize: (): Promise<ScreenSize> => ipcRenderer.invoke('desktop:get-screen-size'),
  takeScreenshot: (): Promise<ScreenshotResult> => ipcRenderer.invoke('desktop:take-screenshot'),

  setAutomationActive: (active: boolean): Promise<void> =>
    ipcRenderer.invoke('automation:set-active', active),
  stopAutomation: (): Promise<void> => ipcRenderer.invoke('automation:stop'),
  executeTool: (name: string, args: Record<string, unknown>): Promise<ToolExecResult> =>
    ipcRenderer.invoke('automation:execute-tool', name, args),
});
