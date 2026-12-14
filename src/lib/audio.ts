function floatTo16BitPCM(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return output;
}

function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (inputRate === targetRate) {
    return buffer;
  }
  const ratio = inputRate / targetRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, 0, Math.floor(len / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

const CAPTURE_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0]);
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

const PLAYBACK_WORKLET_CODE = `
class PcmPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // 8-second ring buffer at 24kHz; skip ahead only between chunks if backlog exceeds 6 seconds
    this.capacity = 24000 * 8;
    this.maxBacklog = 24000 * 6;
    this.buffer = new Float32Array(this.capacity);
    this.readIndex = 0;
    this.writeIndex = 0;
    this.available = 0;
    this.wasPlaying = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (msg && msg.type === 'clear') {
        this.readIndex = 0;
        this.writeIndex = 0;
        this.available = 0;
        if (this.wasPlaying) {
          this.wasPlaying = false;
          this.port.postMessage({ type: 'state', playing: false });
        }
        return;
      }
      if (msg && msg.type === 'samples' && msg.data) {
        const samples = msg.data;
        // Skip oldest audio only between received chunks if backlog already exceeds 6 seconds
        if (this.available > this.maxBacklog) {
          const drop = this.available - this.maxBacklog;
          this.readIndex = (this.readIndex + drop) % this.capacity;
          this.available -= drop;
        }
        for (let i = 0; i < samples.length; i++) {
          if (this.available >= this.capacity) {
            this.readIndex = (this.readIndex + 1) % this.capacity;
            this.available--;
          }
          this.buffer[this.writeIndex] = samples[i];
          this.writeIndex = (this.writeIndex + 1) % this.capacity;
          this.available++;
        }
        if (!this.wasPlaying && this.available > 0) {
          this.wasPlaying = true;
          this.port.postMessage({ type: 'state', playing: true });
        }
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const channel = output[0];

    if (this.available === 0) {
      channel.fill(0);
      if (this.wasPlaying) {
        this.wasPlaying = false;
        this.port.postMessage({ type: 'state', playing: false });
      }
      return true;
    }

    const toRead = Math.min(channel.length, this.available);
    for (let i = 0; i < toRead; i++) {
      channel[i] = this.buffer[this.readIndex];
      this.readIndex = (this.readIndex + 1) % this.capacity;
    }
    if (toRead < channel.length) {
      channel.fill(0, toRead);
    }
    this.available -= toRead;

    if (this.available === 0 && this.wasPlaying) {
      this.wasPlaying = false;
      this.port.postMessage({ type: 'state', playing: false });
    }
    return true;
  }
}
registerProcessor('pcm-playback-processor', PcmPlaybackProcessor);
`;

export interface MicChunkInfo {
  base64: string;
  rms: number;
  audioTimeSec: number;
  capturedAtMs: number;
  processMs: number;
}

export class MicrophoneStreamer {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private muted = false;
  private lastBlockedLogMs = 0;
  private lastChunkWallMs = 0;
  private lastChunkAudioSec = 0;
  private chunkCount = 0;

  async start(onChunk: (info: MicChunkInfo) => void, deviceId?: string): Promise<void> {
    this.stop();
    this.muted = false;
    this.lastBlockedLogMs = 0;
    this.lastChunkWallMs = 0;
    this.lastChunkAudioSec = 0;
    this.chunkCount = 0;

    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      sampleRate: 16000,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    if (deviceId && deviceId !== 'default') {
      audioConstraints.deviceId = { ideal: deviceId };
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
    });

    this.audioCtx = new AudioContext({ sampleRate: 16000 });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    const inputRate = this.audioCtx.sampleRate;
    const track = this.stream.getAudioTracks()[0];
    console.info('[Mic] Started', {
      requestedRate: 16000,
      audioCtxRate: inputRate,
      downsamplingActive: inputRate !== 16000,
      trackSettings: track ? track.getSettings() : null,
    });

    const emitChunk = (samples: Float32Array) => {
      const now = performance.now();
      const audioTimeSec = this.audioCtx ? this.audioCtx.currentTime : 0;

      if (this.muted) {
        if (now - this.lastBlockedLogMs > 1000) {
          this.lastBlockedLogMs = now;
          console.info(
            `[MicGate] Streamer muted flag blocked chunk at audioTime=${audioTimeSec.toFixed(2)}s`
          );
        }
        return;
      }

      const downsampled = downsampleBuffer(samples, inputRate, 16000);
      let sumSq = 0;
      for (let i = 0; i < downsampled.length; i++) {
        sumSq += downsampled[i] * downsampled[i];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, downsampled.length));
      const pcm16 = floatTo16BitPCM(downsampled);
      const base64 = arrayBufferToBase64(pcm16.buffer as ArrayBuffer);
      const processMs = performance.now() - now;

      this.chunkCount += 1;
      if (this.lastChunkWallMs > 0) {
        const wallDeltaMs = now - this.lastChunkWallMs;
        const audioDeltaMs = (audioTimeSec - this.lastChunkAudioSec) * 1000;
        if (processMs > 15 || wallDeltaMs > 150 || this.chunkCount % 50 === 0) {
          console.info(
            `[Mic] chunk=#${this.chunkCount} wallDelta=${wallDeltaMs.toFixed(1)}ms audioDelta=${audioDeltaMs.toFixed(1)}ms process=${processMs.toFixed(2)}ms rms=${rms.toFixed(4)} rate=${inputRate}`
          );
        }
      }
      this.lastChunkWallMs = now;
      this.lastChunkAudioSec = audioTimeSec;

      onChunk({
        base64,
        rms,
        audioTimeSec,
        capturedAtMs: now,
        processMs,
      });
    };

    try {
      const blob = new Blob([CAPTURE_WORKLET_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      await this.audioCtx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);

      this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-capture-processor');
      // Buffer 1024 samples (~64ms at 16kHz) for low-latency streaming
      const targetChunk = 1024;
      let pending = new Float32Array(targetChunk);
      let pendingLen = 0;

      this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        const chunk = event.data;
        let offset = 0;
        while (offset < chunk.length) {
          const take = Math.min(targetChunk - pendingLen, chunk.length - offset);
          pending.set(chunk.subarray(offset, offset + take), pendingLen);
          pendingLen += take;
          offset += take;
          if (pendingLen === targetChunk) {
            emitChunk(pending);
            pending = new Float32Array(targetChunk);
            pendingLen = 0;
          }
        }
      };

      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.source.connect(this.workletNode);
      this.workletNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    } catch {
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.scriptNode = this.audioCtx.createScriptProcessor(1024, 1, 1);
      this.scriptNode.onaudioprocess = (e) => {
        emitChunk(e.inputBuffer.getChannelData(0));
      };
      this.source.connect(this.scriptNode);
      this.scriptNode.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    }
  }

  setMuted(muted: boolean, reason?: string): void {
    if (this.muted !== muted) {
      this.muted = muted;
      console.info(
        `[Mic] muted=${muted} reason=${reason ?? 'unspecified'} at T=${performance.now().toFixed(1)}ms`
      );
    }
  }

  stop(): void {
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.scriptNode) {
      this.scriptNode.disconnect();
      this.scriptNode = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

export class PcmAudioPlayer {
  private audioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private playing = false;
  private expectedPlaybackEndMs = 0;
  private watchdogTimer: number | null = null;
  private onPlayingChange?: (playing: boolean, timestamp: number) => void;

  constructor(onPlayingChange?: (playing: boolean, timestamp: number) => void) {
    this.onPlayingChange = onPlayingChange;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private setPlaying(next: boolean): void {
    if (this.playing !== next) {
      this.playing = next;
      const now = performance.now();
      console.info(`[Player] playing=${next} at T=${now.toFixed(1)}ms`);
      if (!next) {
        this.clearWatchdog();
        this.expectedPlaybackEndMs = 0;
      }
      this.onPlayingChange?.(next, now);
    }
  }

  async warmUp(): Promise<void> {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioContext({ sampleRate: 24000 });
      this.nextStartTime = 0;
    }
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    if (!this.workletNode) {
      try {
        const blob = new Blob([PLAYBACK_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        await this.audioCtx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);

        this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-playback-processor');
        this.workletNode.port.onmessage = (event: MessageEvent<{ type: string; playing?: boolean }>) => {
          if (event.data?.type === 'state') {
            this.setPlaying(Boolean(event.data.playing));
          }
        };
        this.workletNode.connect(this.audioCtx.destination);
      } catch {
        this.workletNode = null;
      }
    }
  }

  playBase64Pcm(base64: string, sampleRate = 24000): void {
    const float32 = base64ToFloat32(base64);
    if (float32.length === 0) return;

    if (this.workletNode && this.audioCtx && this.audioCtx.state !== 'closed') {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const now = performance.now();
      const durationMs = (float32.length / sampleRate) * 1000;
      const baseEnd = Math.max(now, this.expectedPlaybackEndMs);
      this.expectedPlaybackEndMs = Math.min(now + 8000, baseEnd + durationMs);
      this.clearWatchdog();
      const waitMs = Math.max(80, this.expectedPlaybackEndMs - now + 120);
      this.watchdogTimer = window.setTimeout(() => {
        this.watchdogTimer = null;
        if (this.playing && performance.now() >= this.expectedPlaybackEndMs) {
          console.info('[Player] Watchdog cleared playing state after expected playback end');
          this.setPlaying(false);
        }
      }, waitMs);

      this.workletNode.port.postMessage({ type: 'samples', data: float32 }, [float32.buffer]);
      return;
    }

    // Fallback path if AudioWorklet is unavailable
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioContext({ sampleRate });
      this.nextStartTime = 0;
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    const buffer = this.audioCtx.createBuffer(1, float32.length, sampleRate);
    buffer.copyToChannel(float32, 0);

    const source = this.audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audioCtx.destination);

    const now = this.audioCtx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = this.activeSources.size === 0 ? now + 0.015 : now;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    this.activeSources.add(source);
    this.setPlaying(true);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.setPlaying(false);
      }
    };
  }

  interrupt(): void {
    this.clearWatchdog();
    this.expectedPlaybackEndMs = 0;
    if (this.workletNode) {
      this.workletNode.port.postMessage({ type: 'clear' });
    }
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped sources
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.setPlaying(false);
  }

  close(): void {
    this.interrupt();
    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
