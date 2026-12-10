import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  type FunctionResponse,
  type LiveConnectConfig,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { MicrophoneStreamer, PcmAudioPlayer } from './audio';
import { desktopTools } from './tools';
import type { ConnectionStatus, ScreenshotResult, ToolLogItem, TurnLatency } from '../types';

export const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-12-2025';

const SYSTEM_INSTRUCTION = [
  'You are Overwork AI, a helpful real-time voice desktop assistant.',
  'Detect the language the user is speaking automatically. Always reply in the same language the user just spoke. Transcribe the user\'s speech in that same language. Never switch to another language on your own, and never default to English. If the user switches to a different language, follow the new language immediately.',
  'Answer spoken questions immediately with voice, without calling any tool first.',
  'Call take_screenshot, get_screen_size, move_mouse, click, double_click, type_text, press_key, hotkey, or scroll ONLY when the user asks you to look at the screen or do something on the computer. Never call tools to answer a question, and never take a screenshot before replying to a question.',
  'Keep spoken replies short: 1-3 sentences unless the user asks for detail. Long replies make the conversation feel slow.',
  'You can see the screen using take_screenshot and get_screen_size, and control the mouse and keyboard using move_mouse, click, double_click, type_text, press_key, hotkey, and scroll.',
  'Take a screenshot only when the screen has actually changed or coordinates are unknown; never call take_screenshot before every click, and reuse the last screenshot when nothing changed.',
  'Screenshot images are scaled to max 1024px wide; always map coordinates to the actual screen dimensions (screenWidth x screenHeight) when calling move_mouse.',
  'Be concise, natural, and confirm actions clearly.',
].join(' ');

const READ_ONLY_TOOLS = new Set(['take_screenshot', 'get_screen_size']);

export interface GeminiLiveCallbacks {
  onStatusChange: (status: ConnectionStatus, errorMessage?: string) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onScreenshotCountChange?: (count: number) => void;
  onTurnLatency?: (latency: TurnLatency) => void;
  onUserTranscript: (text: string, isFinal: boolean) => void;
  onModelTranscript: (text: string, isFinal: boolean) => void;
  onToolLog: (entry: ToolLogItem) => void;
  onToolLogUpdate: (id: string, patch: Partial<ToolLogItem>) => void;
}

export class GeminiLiveClient {
  private session: Session | null = null;
  private mic = new MicrophoneStreamer();
  private player: PcmAudioPlayer;
  private callbacks: GeminiLiveCallbacks;
  private active = false;
  private automationHalted = false;
  private micMuted = false;
  private echoGuard = false;
  private aiSpeaking = false;
  private screenshotCount = 0;

  // Per-turn latency timestamps (performance.now())
  private tTranscript: number | null = null;
  private tFirstAudio: number | null = null;
  private tPlaying: number | null = null;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
    this.player = new PcmAudioPlayer((speaking, timestamp) => {
      this.aiSpeaking = speaking;
      if (speaking && this.tFirstAudio !== null && this.tPlaying === null) {
        this.tPlaying = timestamp;
      }
      this.syncMicMute();
      this.callbacks.onSpeakingChange?.(speaking);
    });
  }

  private syncMicMute(): void {
    this.mic.setMuted(this.micMuted || (this.echoGuard && this.aiSpeaking));
  }

  isActive(): boolean {
    return this.active;
  }

  setMicMuted(muted: boolean): void {
    this.micMuted = muted;
    this.syncMicMute();
  }

  setEchoGuard(enabled: boolean): void {
    this.echoGuard = enabled;
    this.syncMicMute();
  }

  async start(apiKey: string, languageCode = ''): Promise<void> {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      this.callbacks.onStatusChange('error', 'Add your Gemini API key to start.');
      return;
    }

    await this.stop();
    this.automationHalted = false;
    this.aiSpeaking = false;
    this.screenshotCount = 0;
    this.tTranscript = null;
    this.tFirstAudio = null;
    this.tPlaying = null;
    this.callbacks.onScreenshotCountChange?.(0);
    this.callbacks.onStatusChange('connecting');

    try {
      await this.player.warmUp();
      const ai = new GoogleGenAI({
        apiKey: trimmedKey,
        httpOptions: { apiVersion: 'v1alpha' },
      });
      await window.overwork.setAutomationActive(true);

      const trimmedLang = languageCode.trim();
      const liveConfig: LiveConnectConfig = {
        responseModalities: [Modality.AUDIO],
        systemInstruction: SYSTEM_INSTRUCTION,
        tools: desktopTools,
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        thinkingConfig: {
          thinkingBudget: 0,
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
            silenceDurationMs: 350,
            prefixPaddingMs: 80,
          },
        },
      };
      if (trimmedLang) {
        liveConfig.speechConfig = { languageCode: trimmedLang };
      }

      this.session = await ai.live.connect({
        model: LIVE_MODEL,
        config: liveConfig,
        callbacks: {
          onopen: () => {
            this.active = true;
            this.callbacks.onStatusChange('live');
          },
          onmessage: (message: LiveServerMessage) => {
            void this.handleServerMessage(message);
          },
          onerror: (event: ErrorEvent) => {
            const rawMsg = event?.message || 'WebSocket connection error';
            const friendly = this.formatErrorMessage(rawMsg);
            this.callbacks.onStatusChange('error', friendly);
          },
          onclose: (event: CloseEvent) => {
            const wasActive = this.active;
            this.active = false;
            this.mic.stop();
            void window.overwork.setAutomationActive(false);

            if (event && event.code !== 1000 && event.reason) {
              this.callbacks.onStatusChange('error', this.formatErrorMessage(event.reason));
            } else if (wasActive) {
              this.callbacks.onStatusChange('offline');
            }
          },
        },
      });

      this.active = true;
      await this.mic.start((base64Pcm) => {
        if (this.session && this.active && !this.micMuted && !(this.echoGuard && this.aiSpeaking)) {
          try {
            this.session.sendRealtimeInput({
              audio: {
                data: base64Pcm,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch {
            // Ignore send errors while socket is closing
          }
        }
      });

      this.callbacks.onStatusChange('live');
    } catch (err) {
      this.active = false;
      this.mic.stop();
      await window.overwork.setAutomationActive(false);
      const raw = err instanceof Error ? err.message : String(err);
      this.callbacks.onStatusChange('error', this.formatErrorMessage(raw));
    }
  }

  async haltAutomation(): Promise<void> {
    this.automationHalted = true;
    await window.overwork.stopAutomation();
    this.player.interrupt();
  }

  async stop(): Promise<void> {
    this.active = false;
    this.automationHalted = true;
    this.aiSpeaking = false;
    this.tTranscript = null;
    this.tFirstAudio = null;
    this.tPlaying = null;
    this.mic.stop();
    this.player.close();
    await window.overwork.setAutomationActive(false);

    if (this.session) {
      try {
        this.session.close();
      } catch {
        // Ignore close errors
      }
      this.session = null;
    }
    this.callbacks.onStatusChange('offline');
  }

  sendTextMessage(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || !this.session || !this.active) return;
    this.session.sendClientContent({
      turns: [{ role: 'user', parts: [{ text: trimmed }] }],
      turnComplete: true,
    });
    this.callbacks.onUserTranscript(trimmed, true);
  }

  private formatErrorMessage(raw: string): string {
    const lower = raw.toLowerCase();
    if (
      lower.includes('api key') ||
      lower.includes('api_key') ||
      lower.includes('unauthorized') ||
      lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('permission denied')
    ) {
      return 'Invalid or unauthorized Gemini API key. Update your key in Settings.';
    }
    if (lower.includes('notallowederror') || lower.includes('permission')) {
      return 'Microphone permission denied. Allow microphone access and try again.';
    }
    return raw;
  }

  private handleServerMessage(message: LiveServerMessage): void {
    if (message.setupComplete) {
      this.callbacks.onStatusChange('live');
    }

    const sc = message.serverContent;
    if (sc) {
      // 1. Handle interruption and audio playback immediately before React UI updates
      if (sc.interrupted) {
        this.player.interrupt();
        this.aiSpeaking = false;
        this.tFirstAudio = null;
        this.tPlaying = null;
        this.syncMicMute();
      }

      if (sc.inputTranscription?.text && this.tTranscript === null) {
        this.tTranscript = performance.now();
      }

      let fallbackModelText = '';
      if (sc.modelTurn?.parts) {
        for (const part of sc.modelTurn.parts) {
          if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/')) {
            if (this.tFirstAudio === null) {
              this.tFirstAudio = performance.now();
            }
            this.player.playBase64Pcm(part.inlineData.data, 24000);
          } else if (part.text && !sc.outputTranscription?.text) {
            fallbackModelText += part.text;
          }
        }
      }

      if (sc.turnComplete || sc.generationComplete) {
        if (this.tFirstAudio !== null) {
          const tDone = performance.now();
          const transcriptToFirstAudioMs =
            this.tTranscript !== null ? Math.max(0, this.tFirstAudio - this.tTranscript) : null;
          const firstAudioToPlaybackMs =
            this.tPlaying !== null ? Math.max(0, this.tPlaying - this.tFirstAudio) : null;
          const transcriptToTurnEndMs =
            this.tTranscript !== null ? Math.max(0, tDone - this.tTranscript) : null;

          const latency: TurnLatency = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            transcriptToFirstAudioMs,
            firstAudioToPlaybackMs,
            transcriptToTurnEndMs,
            timestamp: Date.now(),
          };
          const fmt = (ms: number | null) => (ms === null ? 'n/a' : `${(ms / 1000).toFixed(2)}s`);
          console.info(
            `[Latency] transcript->firstAudio=${fmt(transcriptToFirstAudioMs)}, firstAudio->playback=${fmt(firstAudioToPlaybackMs)}, transcript->turnEnd=${fmt(transcriptToTurnEndMs)}`
          );
          this.callbacks.onTurnLatency?.(latency);

          this.tTranscript = null;
          this.tFirstAudio = null;
          this.tPlaying = null;
        }
      }

      // 2. Defer transcript state updates to a microtask so audio playback is never delayed
      queueMicrotask(() => {
        if (sc.inputTranscription?.text) {
          this.callbacks.onUserTranscript(
            sc.inputTranscription.text,
            Boolean(sc.inputTranscription.finished)
          );
        }
        if (sc.outputTranscription?.text) {
          this.callbacks.onModelTranscript(
            sc.outputTranscription.text,
            Boolean(sc.outputTranscription.finished)
          );
        } else if (fallbackModelText) {
          this.callbacks.onModelTranscript(fallbackModelText, Boolean(sc.turnComplete));
        }
        if (sc.turnComplete) {
          this.callbacks.onModelTranscript('', true);
        }
      });
    }

    // 3. Process tool calls asynchronously without blocking the WebSocket receive loop
    if (message.toolCall?.functionCalls?.length) {
      void this.handleToolCalls(message.toolCall.functionCalls);
    }
  }

  private async executeSingleToolCall(
    call: NonNullable<NonNullable<LiveServerMessage['toolCall']>['functionCalls']>[number]
  ): Promise<FunctionResponse> {
    const callId = call.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const name = call.name || 'unknown_tool';
    const args = (call.args as Record<string, unknown>) || {};

    const logEntry: ToolLogItem = {
      id: callId,
      name,
      args,
      status: 'running',
      timestamp: Date.now(),
    };
    this.callbacks.onToolLog(logEntry);

    if (!this.active || this.automationHalted) {
      this.callbacks.onToolLogUpdate(callId, {
        status: 'stopped',
        resultSummary: 'Halted by user',
      });
      return {
        id: callId,
        name,
        response: { error: 'Automation was halted by the user.' },
      };
    }

    const execResult = await window.overwork.executeTool(name, args);

    if (!execResult.ok) {
      const errText = execResult.error || 'Tool execution failed';
      this.callbacks.onToolLogUpdate(callId, {
        status: this.automationHalted ? 'stopped' : 'error',
        resultSummary: errText,
      });
      return {
        id: callId,
        name,
        response: { error: errText },
      };
    }

    if (name === 'take_screenshot') {
      const shot = execResult.result as ScreenshotResult;
      this.screenshotCount += 1;
      this.callbacks.onScreenshotCountChange?.(this.screenshotCount);
      this.callbacks.onToolLogUpdate(callId, {
        status: 'success',
        resultSummary: `Captured ${shot.imageWidth ?? shot.width}x${shot.imageHeight ?? shot.height} (screen ${shot.width}x${shot.height})`,
      });

      if (this.session && this.active) {
        this.session.sendRealtimeInput({
          media: {
            data: shot.base64,
            mimeType: shot.mimeType,
          },
        });
      }

      return {
        id: callId,
        name,
        response: {
          status: 'captured',
          screenWidth: shot.width,
          screenHeight: shot.height,
          imageWidth: shot.imageWidth ?? shot.width,
          imageHeight: shot.imageHeight ?? shot.height,
        },
      };
    }

    this.callbacks.onToolLogUpdate(callId, {
      status: 'success',
      resultSummary: JSON.stringify(execResult.result),
    });
    return {
      id: callId,
      name,
      response: {
        status: 'ok',
        result: execResult.result,
      },
    };
  }

  private async handleToolCalls(
    functionCalls: NonNullable<NonNullable<LiveServerMessage['toolCall']>['functionCalls']>
  ): Promise<void> {
    // Run read-only calls (take_screenshot, get_screen_size) in parallel,
    // while keeping mutating mouse/keyboard actions in strict sequence.
    const results: FunctionResponse[] = new Array(functionCalls.length);
    const independentPromises: Promise<void>[] = [];
    const orderedMutatingIndices: number[] = [];

    functionCalls.forEach((call, index) => {
      const name = call.name || '';
      if (READ_ONLY_TOOLS.has(name)) {
        independentPromises.push(
          this.executeSingleToolCall(call).then((res) => {
            results[index] = res;
          })
        );
      } else {
        orderedMutatingIndices.push(index);
      }
    });

    const mutatingChain = (async () => {
      for (const index of orderedMutatingIndices) {
        results[index] = await this.executeSingleToolCall(functionCalls[index]);
      }
    })();

    await Promise.all([...independentPromises, mutatingChain]);

    if (results.length > 0 && this.session && this.active) {
      try {
        this.session.sendToolResponse({
          functionResponses: results,
        });
      } catch {
        // Ignore send errors if session closed
      }
    }
  }
}
