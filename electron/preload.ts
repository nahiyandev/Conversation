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

contextBridge.exposeInMainWorld('overwork', {
  getApiKey: (): Promise<string> => ipcRenderer.invoke('settings:get-api-key'),
  setApiKey: (key: string): Promise<void> => ipcRenderer.invoke('settings:set-api-key', key),
  clearApiKey: (): Promise<void> => ipcRenderer.invoke('settings:clear-api-key'),
  getLanguage: (): Promise<string> => ipcRenderer.invoke('settings:get-language'),
  setLanguage: (code: string): Promise<void> => ipcRenderer.invoke('settings:set-language', code),

  getScreenSize: (): Promise<ScreenSize> => ipcRenderer.invoke('desktop:get-screen-size'),
  takeScreenshot: (): Promise<ScreenshotResult> => ipcRenderer.invoke('desktop:take-screenshot'),

  setAutomationActive: (active: boolean): Promise<void> =>
    ipcRenderer.invoke('automation:set-active', active),
  stopAutomation: (): Promise<void> => ipcRenderer.invoke('automation:stop'),
  executeTool: (name: string, args: Record<string, unknown>): Promise<ToolExecResult> =>
    ipcRenderer.invoke('automation:execute-tool', name, args),
});
