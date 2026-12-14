export type ConnectionStatus = 'offline' | 'connecting' | 'live' | 'error';

export interface LanguageOption {
  code: string;
  label: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: '', label: 'Auto-detect' },
  { code: 'bn-BD', label: 'Bangla (bn-BD)' },
  { code: 'en-US', label: 'English (en-US)' },
  { code: 'hi-IN', label: 'Hindi (hi-IN)' },
  { code: 'de-DE', label: 'German (de-DE)' },
  { code: 'es-ES', label: 'Spanish (es-ES)' },
  { code: 'fr-FR', label: 'French (fr-FR)' },
  { code: 'ar-EG', label: 'Arabic (ar-EG)' },
];

export interface TurnLatency {
  id: string;
  transcriptToFirstAudioMs: number | null;
  firstAudioToPlaybackMs: number | null;
  transcriptToTurnEndMs: number | null;
  timestamp: number;
}

export interface InputLatency {
  id: string;
  speechToTranscriptMs: number;
  timestamp: number;
}

export interface TranscriptItem {
  id: string;
  role: 'user' | 'model' | 'system';
  text: string;
  timestamp: number;
  final?: boolean;
  interim?: boolean;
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

export type AppTheme = 'light' | 'dark' | 'system' | 'vivid';

export type AmbientColor =
  | 'cyber-neon'
  | 'aurora-mint'
  | 'sunset-flare'
  | 'royal-indigo'
  | 'electric-gold'
  | 'studio-platinum'
  | 'prism-rainbow';

export type AmbientIntensity = 'low' | 'medium' | 'high';

export interface SagePrefs {
  theme: AppTheme;
  ambientColor: AmbientColor;
  ambientIntensity: AmbientIntensity;
  clickThroughWhenIdle: boolean;
  voiceConversations: boolean;
  microphoneDeviceId: string;
  softenOtherSound: boolean;
  desktopVision: boolean;
  launchAtLogin: boolean;
  attachToTopEdge: boolean;
}

export const DEFAULT_SAGE_PREFS: SagePrefs = {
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

export interface OverworkBridge {
  getApiKey: () => Promise<string>;
  setApiKey: (key: string) => Promise<void>;
  clearApiKey: () => Promise<void>;
  getLanguage: () => Promise<string>;
  setLanguage: (code: string) => Promise<void>;
  getSagePrefs: () => Promise<SagePrefs>;
  setSagePrefs: (prefs: SagePrefs) => Promise<void>;
  setIgnoreMouseEvents: (ignore: boolean) => Promise<void>;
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
