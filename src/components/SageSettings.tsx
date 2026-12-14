import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sparkles, Sun, X } from 'lucide-react';
import type {
  AmbientColor,
  AmbientIntensity,
  AppTheme,
  ConnectionStatus,
  SagePrefs,
} from '../types';

interface SageSettingsProps {
  open: boolean;
  prefs: SagePrefs;
  connectionStatus: ConnectionStatus;
  aiSpeaking: boolean;
  onClose: () => void;
  onUpdatePrefs: (next: SagePrefs, micChanged?: boolean) => void;
}

interface MicDeviceOption {
  deviceId: string;
  label: string;
}

const THEME_OPTIONS: Array<{ value: AppTheme; label: string; icon: React.ReactNode }> = [
  { value: 'light', label: 'Light', icon: <Sun size={14} /> },
  { value: 'dark', label: 'Dark', icon: <Moon size={14} /> },
  { value: 'system', label: 'System', icon: <Monitor size={14} /> },
  { value: 'vivid', label: 'Vivid', icon: <Sparkles size={14} /> },
];

const AMBIENT_COLORS: Array<{ value: AmbientColor; label: string }> = [
  { value: 'cyber-neon', label: 'Cyber Neon' },
  { value: 'aurora-mint', label: 'Aurora Mint' },
  { value: 'sunset-flare', label: 'Sunset Flare' },
  { value: 'royal-indigo', label: 'Royal Indigo' },
  { value: 'electric-gold', label: 'Electric Gold' },
  { value: 'studio-platinum', label: 'Studio Platinum' },
  { value: 'prism-rainbow', label: 'Prism Rainbow' },
];

const AMBIENT_INTENSITIES: Array<{ value: AmbientIntensity; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

interface ToggleRowProps {
  id: string;
  title: string;
  helper: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ id, title, helper, checked, onChange }: ToggleRowProps) {
  return (
    <div className="sage-row">
      <div className="sage-row-text">
        <label className="sage-row-title" htmlFor={id}>
          {title}
        </label>
        <span className="sage-row-helper">{helper}</span>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        className={`sage-toggle ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="sage-toggle-knob" />
      </button>
    </div>
  );
}

export default function SageSettings({
  open,
  prefs,
  connectionStatus,
  aiSpeaking,
  onClose,
  onUpdatePrefs,
}: SageSettingsProps) {
  const [microphones, setMicrophones] = useState<MicDeviceOption[]>([]);
  const [micLoading, setMicLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const loadDevices = async () => {
      setMicLoading(true);
      try {
        if (!navigator.mediaDevices?.enumerateDevices) {
          if (!cancelled) setMicrophones([]);
          return;
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices
          .filter((d) => d.kind === 'audioinput')
          .map((d, index) => ({
            deviceId: d.deviceId || `input-${index}`,
            label: d.label || `Microphone ${index + 1}`,
          }));
        if (!cancelled) {
          setMicrophones(inputs);
        }
      } catch {
        if (!cancelled) setMicrophones([]);
      } finally {
        if (!cancelled) setMicLoading(false);
      }
    };

    void loadDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', loadDevices);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener?.('devicechange', loadDevices);
    };
  }, [open]);

  if (!open) return null;

  const updateField = <K extends keyof SagePrefs>(
    key: K,
    value: SagePrefs[K],
    micChanged = false
  ) => {
    onUpdatePrefs({ ...prefs, [key]: value }, micChanged);
  };

  const islandStatusText =
    connectionStatus === 'live'
      ? aiSpeaking
        ? 'Sage speaking'
        : 'Listening'
      : connectionStatus === 'connecting'
      ? 'Connecting...'
      : 'Idle';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Sage Panel Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card sage-modal-card">
        <div className="sage-modal-top">
          <div>
            <h2 className="modal-title">Island Bar</h2>
            <p className="sage-subtitle">Always-on-top status island</p>
          </div>
          <button
            type="button"
            className="sage-close-btn"
            onClick={onClose}
            aria-label="Close Sage Settings"
          >
            <X size={16} />
          </button>
        </div>

        {/* Island Bar live themed preview */}
        <div className="sage-island-preview-wrap">
          <div className="island-bar island-bar-preview">
            <span className="sage-ring" aria-hidden="true" />
            <div className="island-bar-copy">
              <span className="island-bar-name">Sage</span>
              <span className="island-bar-state">{islandStatusText}</span>
            </div>
            <span className="island-bar-badge">{prefs.theme}</span>
          </div>
        </div>

        {/* Theme & Ambient Light section */}
        <div className="sage-section">
          <div className="sage-section-title">APPEARANCE</div>

          <div className="sage-block">
            <span className="sage-row-title">Colour theme</span>
            <div className="sage-pill-group" role="radiogroup" aria-label="Colour theme">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={prefs.theme === opt.value}
                  className={`sage-pill-btn ${prefs.theme === opt.value ? 'selected' : ''}`}
                  onClick={() => updateField('theme', opt.value)}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sage-row sage-row-stack-mobile">
            <div className="sage-row-text">
              <label className="sage-row-title" htmlFor="sage-ambient-color">
                Ambient light
              </label>
              <span className="sage-row-helper">
                Island glow colour and intensity
              </span>
            </div>
            <div className="sage-ambient-controls">
              <select
                id="sage-ambient-color"
                className="sage-select"
                value={prefs.ambientColor}
                onChange={(e) =>
                  updateField('ambientColor', e.target.value as AmbientColor)
                }
              >
                {AMBIENT_COLORS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div
                className="sage-intensity-group"
                role="radiogroup"
                aria-label="Ambient intensity"
              >
                {AMBIENT_INTENSITIES.map((lvl) => (
                  <button
                    key={lvl.value}
                    type="button"
                    role="radio"
                    aria-checked={prefs.ambientIntensity === lvl.value}
                    className={`sage-intensity-btn ${
                      prefs.ambientIntensity === lvl.value ? 'selected' : ''
                    }`}
                    onClick={() => updateField('ambientIntensity', lvl.value)}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Behaviour section */}
        <div className="sage-section">
          <div className="sage-section-title">BEHAVIOUR</div>

          <ToggleRow
            id="sage-click-through"
            title="Click through when idle"
            helper="Let mouse clicks pass through the island"
            checked={prefs.clickThroughWhenIdle}
            onChange={(val) => updateField('clickThroughWhenIdle', val)}
          />

          <ToggleRow
            id="sage-voice-conversations"
            title="Voice conversations"
            helper="Capture locally, send audio only while Sage is connected"
            checked={prefs.voiceConversations}
            onChange={(val) => updateField('voiceConversations', val)}
          />

          <div className="sage-row sage-row-mic">
            <div className="sage-row-text">
              <label className="sage-row-title" htmlFor="sage-mic-input">
                Microphone input
              </label>
              <span className="sage-row-helper">Choose the microphone to use</span>
              <span className="sage-row-note">
                Changing the input reconnects the live microphone.
              </span>
            </div>
            <select
              id="sage-mic-input"
              className="sage-select sage-select-mic"
              value={prefs.microphoneDeviceId}
              disabled={micLoading}
              onChange={(e) => updateField('microphoneDeviceId', e.target.value, true)}
            >
              <option value="default">System default</option>
              {microphones
                .filter((m) => m.deviceId !== 'default')
                .map((m) => (
                  <option key={m.deviceId} value={m.deviceId}>
                    {m.label}
                  </option>
                ))}
            </select>
          </div>

          <ToggleRow
            id="sage-soften-sound"
            title="Soften other sound while Sage speaks"
            helper="Music, videos and calls drop into the background, then come back"
            checked={prefs.softenOtherSound}
            onChange={(val) => updateField('softenOtherSound', val)}
          />

          <ToggleRow
            id="sage-desktop-vision"
            title="Desktop vision"
            helper="Send Sage a live view of the primary display, up to once per second"
            checked={prefs.desktopVision}
            onChange={(val) => updateField('desktopVision', val)}
          />

          <ToggleRow
            id="sage-launch-login"
            title="Launch at login"
            helper="Start Island Bar when you sign in"
            checked={prefs.launchAtLogin}
            onChange={(val) => updateField('launchAtLogin', val)}
          />

          <ToggleRow
            id="sage-attach-top"
            title="Attach to the top edge"
            helper="Attach the island to the top edge of the screen"
            checked={prefs.attachToTopEdge}
            onChange={(val) => updateField('attachToTopEdge', val)}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
