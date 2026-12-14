export type VisualizerMode =
  | 'bars'
  | 'waveform'
  | 'circular'
  | 'particles'
  | 'scene3d'
  | 'minimal';

export type AudioSourceType = 'demo' | 'file' | 'mic';

export type FrequencyRangeMode = 'full' | 'low' | 'mid' | 'high';

export type PaletteId = 'cyan' | 'amber' | 'emerald' | 'cobalt' | 'crimson';

export type DemoPresetId = 'pulse' | 'subbass' | 'harmonic';

export interface ColorPalette {
  id: PaletteId;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
  bgTint: string;
}

export const COLOR_PALETTES: Record<PaletteId, ColorPalette> = {
  cyan: {
    id: 'cyan',
    name: 'Lazer Moviy',
    primary: '#06B6D4',
    secondary: '#3B82F6',
    accent: '#22D3EE',
    glow: 'rgba(6, 182, 212, 0.55)',
    bgTint: 'rgba(6, 182, 212, 0.08)',
  },
  amber: {
    id: 'amber',
    name: 'Studiya Qahrabo',
    primary: '#F59E0B',
    secondary: '#EA580C',
    accent: '#FBBF24',
    glow: 'rgba(245, 158, 11, 0.55)',
    bgTint: 'rgba(245, 158, 11, 0.08)',
  },
  emerald: {
    id: 'emerald',
    name: 'Fosfor Yashil',
    primary: '#10B981',
    secondary: '#059669',
    accent: '#34D399',
    glow: 'rgba(16, 185, 129, 0.55)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
  },
  cobalt: {
    id: 'cobalt',
    name: 'Elektr Kobalt',
    primary: '#3B82F6',
    secondary: '#6366F1',
    accent: '#60A5FA',
    glow: 'rgba(59, 130, 246, 0.55)',
    bgTint: 'rgba(59, 130, 246, 0.08)',
  },
  crimson: {
    id: 'crimson',
    name: 'Spektr Qizil',
    primary: '#F43F5E',
    secondary: '#E11D48',
    accent: '#FB7185',
    glow: 'rgba(244, 63, 94, 0.55)',
    bgTint: 'rgba(244, 63, 94, 0.08)',
  },
};

export interface VisualizerSettings {
  mode: VisualizerMode;
  paletteId: PaletteId;
  sensitivity: number; // 0.4 to 2.5
  brightness: number; // 0.3 to 1.5
  speed: number; // 0.3 to 2.0
  frequencyRange: FrequencyRangeMode;
  lowPowerMode: boolean;
}

export interface AudioTelemetry {
  rmsDb: number;
  peakHz: number;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beatPulse: number;
  isSignalActive: boolean;
}

export interface AudioFrameData {
  frequencyData: Uint8Array;
  timeDomainData: Uint8Array;
  binStart: number;
  binEnd: number;
  sampleRate: number;
  fftSize: number;
  telemetry: AudioTelemetry;
}

export interface AudioPlaybackState {
  sourceType: AudioSourceType;
  isPlaying: boolean;
  isPaused: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  fileName: string | null;
  micActive: boolean;
  demoPreset: DemoPresetId;
  errorMessage: string | null;
}
