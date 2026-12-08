export type ConnectionStatus = 'offline' | 'connecting' | 'live' | 'error';

export interface TranscriptItem {
  id: string;
  role: 'user' | 'model' | 'system';
  text: string;
  timestamp: number;
  final?: boolean;
}

export interface ToolLogItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'success' | 'error' | 'stopped';
  resultSummary?: string;
  timestamp: number;
}

export interface ScreenSize {
  width: number;
  height: number;
}

export interface ScreenshotResult {
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  imageWidth?: number;
  imageHeight?: number;
}

export interface ToolExecResult {
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface OverworkBridge {
  getApiKey: () => Promise<string>;
  setApiKey: (key: string) => Promise<void>;
  clearApiKey: () => Promise<void>;
  getScreenSize: () => Promise<ScreenSize>;
  takeScreenshot: () => Promise<ScreenshotResult>;
  setAutomationActive: (active: boolean) => Promise<void>;
  stopAutomation: () => Promise<void>;
  executeTool: (name: string, args: Record<string, unknown>) => Promise<ToolExecResult>;
}

declare global {
  interface Window {
    overwork: OverworkBridge;
  }
}
