import { Language } from '../types';

export const HAPTIC_AUDIO_STORAGE_KEY = 'on_alaa_haptic_audio_enabled';
export const HAPTIC_CLICK_THROTTLE_MS = 35;
export const HAPTIC_CART_SUPPRESS_CLICK_MS = 180;

export type HapticSoundKind = 'click' | 'cartAdd' | 'toggleOn';

export interface HapticToneSpec {
  type: OscillatorType;
  startFreqHz: number;
  endFreqHz: number;
  startDelaySec: number;
  durationSec: number;
  peakGain: number;
  attackSec: number;
}

export interface HapticSoundSpec {
  kind: HapticSoundKind;
  tones: readonly HapticToneSpec[];
}

export interface ClickTargetLike {
  tagName: string;
  role?: string | null;
  disabled?: boolean;
  ariaDisabled?: string | null;
  dataSound?: string | null;
  href?: string | null;
}

export interface HapticAudioToggleCopy {
  ariaLabel: string;
  title: string;
  shortLabel: string;
}

const SOUND_SPECS: Record<HapticSoundKind, HapticSoundSpec> = {
  click: {
    kind: 'click',
    tones: [
      {
        type: 'triangle',
        startFreqHz: 920,
        endFreqHz: 360,
        startDelaySec: 0,
        durationSec: 0.042,
        peakGain: 0.04,
        attackSec: 0.004,
      },
    ],
  },
  cartAdd: {
    kind: 'cartAdd',
    tones: [
      {
        type: 'sine',
        startFreqHz: 587.33, // D5
        endFreqHz: 587.33,
        startDelaySec: 0,
        durationSec: 0.095,
        peakGain: 0.052,
        attackSec: 0.008,
      },
      {
        type: 'sine',
        startFreqHz: 880, // A5
        endFreqHz: 880,
        startDelaySec: 0.058,
        durationSec: 0.14,
        peakGain: 0.058,
        attackSec: 0.009,
      },
    ],
  },
  toggleOn: {
    kind: 'toggleOn',
    tones: [
      {
        type: 'sine',
        startFreqHz: 660,
        endFreqHz: 740,
        startDelaySec: 0,
        durationSec: 0.05,
        peakGain: 0.04,
        attackSec: 0.005,
      },
      {
        type: 'sine',
        startFreqHz: 990,
        endFreqHz: 1046.5,
        startDelaySec: 0.045,
        durationSec: 0.075,
        peakGain: 0.042,
        attackSec: 0.006,
      },
    ],
  },
};

export function parseStoredHapticAudioPref(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'on';
}

export function serializeHapticAudioPref(enabled: boolean): string {
  return enabled ? '1' : '0';
}

export function getHapticSoundSpec(kind: HapticSoundKind): HapticSoundSpec {
  return SOUND_SPECS[kind];
}

export function shouldPlayClickSoundForTarget(target: ClickTargetLike): boolean {
  if (target.disabled) return false;
  if (target.ariaDisabled && target.ariaDisabled.trim().toLowerCase() === 'true') {
    return false;
  }

  const dataSound = target.dataSound?.trim().toLowerCase();
  if (dataSound === 'none' || dataSound === 'cart' || dataSound === 'toggle') {
    return false;
  }

  const tag = target.tagName.trim().toUpperCase();
  if (tag === 'BUTTON') return true;
  if (tag === 'A' && Boolean(target.href && target.href.trim().length > 0)) return true;

  const role = target.role?.trim().toLowerCase();
  if (role === 'button' || role === 'tab' || role === 'menuitem') return true;

  return false;
}

export function canPlayThrottledSound(
  lastPlayedMs: number,
  nowMs: number,
  minGapMs = HAPTIC_CLICK_THROTTLE_MS
): boolean {
  if (!Number.isFinite(nowMs)) return false;
  if (!Number.isFinite(lastPlayedMs) || lastPlayedMs <= 0) return true;
  return nowMs - lastPlayedMs >= Math.max(0, minGapMs);
}

export function getHapticAudioToggleCopy(
  lang: Language,
  enabled: boolean
): HapticAudioToggleCopy {
  if (lang === 'ar') {
    return enabled
      ? {
          ariaLabel: 'إيقاف المؤثرات الصوتية اللمسية',
          title: 'المؤثرات الصوتية مفعّلة',
          shortLabel: 'الصوت: مفعّل',
        }
      : {
          ariaLabel: 'تفعيل المؤثرات الصوتية اللمسية',
          title: 'المؤثرات الصوتية متوقفة',
          shortLabel: 'الصوت: متوقف',
        };
  }

  return enabled
    ? {
        ariaLabel: 'Mute subtle audio feedback',
        title: 'Audio feedback on',
        shortLabel: 'Sound on',
      }
    : {
        ariaLabel: 'Enable subtle audio feedback',
        title: 'Audio feedback off',
        shortLabel: 'Sound off',
      };
}

let sharedAudioCtx: AudioContext | null = null;
let lastClickSoundMs = 0;
let suppressClickUntilMs = 0;

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }

  if (sharedAudioCtx.state === 'suspended') {
    try {
      const maybePromise = sharedAudioCtx.resume();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Ignore autoplay resume errors gracefully
    }
  }

  return sharedAudioCtx;
}

export function suppressClickSoundTemporarily(durationMs = HAPTIC_CART_SUPPRESS_CLICK_MS): void {
  suppressClickUntilMs = Math.max(suppressClickUntilMs, Date.now() + Math.max(0, durationMs));
}

export function isClickSoundSuppressed(nowMs = Date.now()): boolean {
  return nowMs < suppressClickUntilMs;
}

export function resetHapticAudioRuntimeState(): void {
  lastClickSoundMs = 0;
  suppressClickUntilMs = 0;
  if (sharedAudioCtx) {
    try {
      sharedAudioCtx.close().catch(() => {});
    } catch {
      // Ignore close error
    }
    sharedAudioCtx = null;
  }
}

export function playHapticSound(
  kind: HapticSoundKind,
  options?: { enabled?: boolean; force?: boolean; nowMs?: number }
): boolean {
  const enabled = options?.enabled ?? false;
  const force = options?.force ?? false;
  if (!enabled && !force) return false;

  const nowMs = options?.nowMs ?? Date.now();
  if (kind === 'click') {
    if (isClickSoundSuppressed(nowMs)) return false;
    if (!canPlayThrottledSound(lastClickSoundMs, nowMs)) return false;
    lastClickSoundMs = nowMs;
  } else if (kind === 'cartAdd') {
    // Prevent generic click sound on the same button press from stacking on the cart chime.
    suppressClickSoundTemporarily(HAPTIC_CART_SUPPRESS_CLICK_MS);
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    const spec = getHapticSoundSpec(kind);
    const baseTime = ctx.currentTime;

    for (const tone of spec.tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = tone.type;
      const startAt = baseTime + tone.startDelaySec;
      const attackEnd = startAt + Math.min(tone.attackSec, tone.durationSec * 0.5);
      const endAt = startAt + tone.durationSec;

      osc.frequency.setValueAtTime(tone.startFreqHz, startAt);
      if (tone.endFreqHz !== tone.startFreqHz) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.endFreqHz), endAt);
      }

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(tone.peakGain, attackEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(endAt + 0.01);
    }
    return true;
  } catch {
    return false;
  }
}
