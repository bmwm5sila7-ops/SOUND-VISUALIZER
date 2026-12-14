import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Play,
  Pause,
  Square,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Upload,
  Sparkles,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  X,
  Cpu,
} from 'lucide-react';
import { AudioEngine, DEMO_PRESET_LIST } from './audio/AudioEngine';
import { Canvas2DStage } from './visualizers/Canvas2DStage';
import { ThreeSceneVisualizer } from './visualizers/ThreeSceneVisualizer';
import {
  SecurityView,
  DeployView,
} from './components/SecurityAndDeployViews';
import {
  AudioPlaybackState,
  AudioTelemetry,
  COLOR_PALETTES,
  FrequencyRangeMode,
  PaletteId,
  VisualizerMode,
  VisualizerSettings,
} from './types/visualizer';

type AppTab = 'studio' | 'security' | 'deploy';

const VISUALIZER_MODES: {
  id: VisualizerMode;
  label: string;
  keyHint: string;
}[] = [
  { id: 'bars', label: 'Frequency Bars', keyHint: '1' },
  { id: 'waveform', label: 'Waveform', keyHint: '2' },
  { id: 'circular', label: 'Circular Spectrum', keyHint: '3' },
  { id: 'particles', label: 'Particle Visualizer', keyHint: '4' },
  { id: 'scene3d', label: '3D Audio Scene', keyHint: '5' },
  { id: 'minimal', label: 'Minimal Studio', keyHint: '6' },
];

const FREQUENCY_RANGES: { id: FrequencyRangeMode; label: string }[] = [
  { id: 'full', label: 'To‘liq (20Hz–18kHz)' },
  { id: 'low', label: 'Past (Bass)' },
  { id: 'mid', label: 'O‘rta (Vokal)' },
  { id: 'high', label: 'Yuqori (Treble)' },
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const audioEngine = useMemo(() => new AudioEngine(), []);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [playback, setPlayback] = useState<AudioPlaybackState>(() =>
    audioEngine.getState()
  );

  const [settings, setSettings] = useState<VisualizerSettings>(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return {
      mode: 'bars',
      paletteId: 'cyan',
      sensitivity: 1.15,
      brightness: 1.0,
      speed: prefersReducedMotion ? 0.6 : 1.0,
      frequencyRange: 'full',
      lowPowerMode: Boolean(prefersReducedMotion),
    };
  });

  const [telemetry, setTelemetry] = useState<{
    data: AudioTelemetry;
    fps: number;
  }>({
    data: {
      rmsDb: -90,
      peakHz: 0,
      bass: 0,
      mid: 0,
      treble: 0,
      energy: 0,
      beatPulse: 0,
      isSignalActive: false,
    },
    fps: 60,
  });

  const activePalette = COLOR_PALETTES[settings.paletteId];

  useEffect(() => {
    const unsub = audioEngine.subscribe(setPlayback);
    return () => {
      unsub();
      audioEngine.dispose();
    };
  }, [audioEngine]);

  useEffect(() => {
    audioEngine.setLowPowerMode(settings.lowPowerMode);
  }, [audioEngine, settings.lowPowerMode]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        const target = stageContainerRef.current ?? document.documentElement;
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted by iframe permissions; toggle layout expansion gracefully
      setControlsCollapsed((prev) => !prev);
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (activeTab !== 'studio') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void audioEngine.togglePlayPause();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        audioEngine.toggleMute();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setControlsCollapsed((prev) => !prev);
      } else if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        const targetMode = VISUALIZER_MODES[idx];
        if (targetMode) {
          setSettings((prev) => ({ ...prev, mode: targetMode.id }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, audioEngine, toggleFullscreen]);

  const handleTelemetry = useCallback((data: AudioTelemetry, fps: number) => {
    setTelemetry({ data, fps });
  }, []);

  const handleFileSelected = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      void audioEngine.loadAudioFile(file);
    },
    [audioEngine]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) {
        void audioEngine.loadAudioFile(file);
      }
    },
    [audioEngine]
  );

  const sourceLabel = useMemo(() => {
    if (playback.sourceType === 'mic') {
      return playback.micActive
        ? 'Haqiqiy Audio · Jonli Mikrofon'
        : 'Mikrofon (O‘chiq)';
    }
    if (playback.sourceType === 'file') {
      return playback.fileName
        ? `Haqiqiy Audio Fayl · ${playback.fileName}`
        : 'Lokal Audio Fayl (Tanlanmagan)';
    }
    const presetName =
      DEMO_PRESET_LIST.find((p) => p.id === playback.demoPreset)?.label ??
      'Analog Pulse';
    return `Demo Sintezator (Web Audio) · ${presetName}`;
  }, [playback]);

  const isSecure =
    typeof window !== 'undefined' ? window.isSecureContext : true;

  return (
    <div
      className="flex min-h-screen flex-col bg-[#07090D] text-[#E6ECF5]"
      style={
        {
          '--slider-accent': activePalette.primary,
        } as React.CSSProperties
      }
    >
      {/* Hidden global audio file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm,.opus"
        className="hidden"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Navigation Bar: Strict 3-Zone Contract */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-800/80 bg-[#090C12] px-4 sm:px-6">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="text-left text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
        >
          SOUND VISUALIZER
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Asosiy bo‘limlar"
          className="flex items-center gap-5 sm:gap-7 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeTab === 'studio'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Studiya
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeTab === 'security'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Xavfsizlik
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deploy')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
              activeTab === 'deploy'
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Joylashtirish
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('studio');
              fileInputRef.current?.click();
            }}
            className="inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
            style={{ backgroundColor: activePalette.primary }}
          >
            <Upload className="h-3.5 w-3.5" />
            Audio yuklash
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeTab === 'security' ? (
        <main className="flex-1 overflow-y-auto">
          <SecurityView
            onBackToStudio={() => setActiveTab('studio')}
            isSecureContext={isSecure}
          />
        </main>
      ) : activeTab === 'deploy' ? (
        <main className="flex-1 overflow-y-auto">
          <DeployView
            onBackToStudio={() => setActiveTab('studio')}
            isSecureContext={isSecure}
          />
        </main>
      ) : (
        <main
          ref={stageContainerRef}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className="relative flex flex-1 flex-col overflow-hidden bg-[#07090D]"
          style={{ minHeight: 'calc(100vh - 56px)' }}
        >
          {/* Visualizer Canvas Viewport (100% unobstructed center) */}
          <div className="relative flex-1 w-full h-full">
            {settings.mode === 'scene3d' ? (
              <ThreeSceneVisualizer
                audioEngine={audioEngine}
                settings={settings}
                onTelemetry={handleTelemetry}
              />
            ) : (
              <Canvas2DStage
                audioEngine={audioEngine}
                settings={settings}
                onTelemetry={handleTelemetry}
              />
            )}

            {/* Top-Left Real-Time Signal Telemetry & Source Indicator (Zero-pill unboxed typography) */}
            <div className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3">
              <div className="pointer-events-auto border border-slate-800/90 bg-[#0B0F17]/90 px-3.5 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-200">
                  {playback.micActive ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-400">
                      <Mic className="h-3.5 w-3.5" />
                      JONLI MIKROFON FAOL
                    </span>
                  ) : (
                    <span className="font-medium">{sourceLabel}</span>
                  )}
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-400">
                    {playback.sourceType === 'demo'
                      ? 'Sintezator tahlili'
                      : 'Haqiqiy audio tahlili'}
                  </span>
                  {playback.micActive && (
                    <button
                      type="button"
                      onClick={() => audioEngine.stopMicrophone()}
                      className="ml-2 inline-flex items-center gap-1 border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/25 whitespace-nowrap"
                    >
                      <MicOff className="h-3 w-3" />
                      O‘chirish
                    </button>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono-tabular">
                  <span>RMS: {telemetry.data.rmsDb.toFixed(1)} dB</span>
                  <span aria-hidden="true">·</span>
                  <span>Cho‘qqi: {telemetry.data.peakHz} Hz</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Bass {Math.round(telemetry.data.bass * 100)}% / Mid{' '}
                    {Math.round(telemetry.data.mid * 100)}% / High{' '}
                    {Math.round(telemetry.data.treble * 100)}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{telemetry.fps} FPS</span>
                </div>
              </div>

              {/* Top-Right Quick Fullscreen & Low-Power status */}
              <div className="pointer-events-auto flex items-center gap-2">
                {settings.lowPowerMode && (
                  <span className="border border-slate-800 bg-[#0B0F17]/90 px-2.5 py-1.5 text-[11px] font-medium text-amber-300">
                    Yengil rejim faol
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  title="To‘liq ekran (F)"
                  aria-label="To‘liq ekran rejimi"
                  className="inline-flex h-9 w-9 items-center justify-center border border-slate-800 bg-[#0B0F17]/90 text-slate-300 transition-colors hover:border-slate-600 hover:text-white"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Idle Start Prompt Overlay when nothing is playing yet */}
            {!playback.isPlaying && !playback.isPaused && !playback.errorMessage && (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
                <div className="pointer-events-auto max-w-md border border-slate-800 bg-[#0B0F17]/95 p-6 text-center">
                  <h2 className="text-lg font-semibold text-white">
                    Audio signalini ishga tushiring
                  </h2>
                  <p className="mt-2 text-sm text-slate-400">
                    Brauzer ichida haqiqiy chastota va amplituda tahlilini boshlash uchun
                    audio manbasini tanlang yoki faylni sahifaga tashlang.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void audioEngine.playDemo()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold text-slate-950 transition-opacity hover:opacity-90 whitespace-nowrap"
                      style={{ backgroundColor: activePalette.primary }}
                    >
                      <Sparkles className="h-4 w-4" />
                      Demo Audio
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-slate-700 bg-[#121824] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
                    >
                      <Upload className="h-4 w-4" />
                      Fayl tanlash
                    </button>
                    <button
                      type="button"
                      onClick={() => void audioEngine.startMicrophone()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-slate-700 bg-[#121824] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
                    >
                      <Mic className="h-4 w-4" />
                      Mikrofon
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Drag & Drop File Overlay */}
            {isDragOver && (
              <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center border-2 border-dashed border-cyan-400 bg-[#07090D]/85">
                <div className="text-center">
                  <Upload className="mx-auto h-8 w-8 text-cyan-400" />
                  <p className="mt-2 text-sm font-medium text-white">
                    Audio faylni shu yerga tashlang (MP3, WAV, OGG, FLAC, M4A)
                  </p>
                </div>
              </div>
            )}

            {/* Clear Error Banner */}
            {playback.errorMessage && (
              <div
                role="alert"
                className="absolute top-20 left-1/2 z-20 flex w-[min(560px,92vw)] -translate-x-1/2 items-start justify-between gap-3 border border-rose-500/40 bg-[#180E14] px-4 py-3 text-sm text-rose-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{playback.errorMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => audioEngine.clearError()}
                  aria-label="Xabarni yopish"
                  className="text-rose-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Unified Collapsible Bottom Studio Dock */}
          <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 flex w-[min(980px,95vw)] -translate-x-1/2 flex-col items-center">
            <button
              type="button"
              onClick={() => setControlsCollapsed((prev) => !prev)}
              className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 border border-slate-800 bg-[#0B0F17]/95 px-3 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-white whitespace-nowrap"
            >
              {controlsCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  Boshqaruvni ochish (H)
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  Boshqaruvni yashirish (H)
                </>
              )}
            </button>

            {!controlsCollapsed && (
              <div className="pointer-events-auto w-full border border-slate-800 bg-[#0B0F17]/95 p-3 sm:p-4">
                {/* Collapsible Parameters Drawer */}
                {settingsOpen && (
                  <div className="mb-3 grid gap-4 border-b border-slate-800/90 pb-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {/* Color Palette */}
                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-400">
                        Rang palitrasi
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {(Object.keys(COLOR_PALETTES) as PaletteId[]).map(
                          (pid) => {
                            const p = COLOR_PALETTES[pid];
                            const active = settings.paletteId === pid;
                            return (
                              <button
                                key={pid}
                                type="button"
                                onClick={() =>
                                  setSettings((prev) => ({
                                    ...prev,
                                    paletteId: pid,
                                  }))
                                }
                                title={p.name}
                                className={`inline-flex items-center gap-1.5 border px-2 py-1 text-xs transition-colors whitespace-nowrap ${
                                  active
                                    ? 'border-white bg-slate-800 text-white'
                                    : 'border-slate-800 bg-[#101622] text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: p.primary }}
                                />
                                <span>{p.name}</span>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    {/* Sliders: Sensitivity, Brightness, Speed */}
                    <div className="space-y-2.5">
                      <div>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="text-slate-400">Sezgirlik</span>
                          <span className="font-mono-tabular text-slate-200">
                            {settings.sensitivity.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.5}
                          step={0.05}
                          value={settings.sensitivity}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              sensitivity: parseFloat(e.target.value),
                            }))
                          }
                          className="studio-slider w-full"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="text-slate-400">Yorqinlik</span>
                          <span className="font-mono-tabular text-slate-200">
                            {Math.round(settings.brightness * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={1.5}
                          step={0.05}
                          value={settings.brightness}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              brightness: parseFloat(e.target.value),
                            }))
                          }
                          className="studio-slider w-full"
                        />
                      </div>
                    </div>

                    {/* Speed, Frequency Range, Low-Power */}
                    <div className="space-y-2.5">
                      <div>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="text-slate-400">
                            Animatsiya tezligi
                          </span>
                          <span className="font-mono-tabular text-slate-200">
                            {settings.speed.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.05}
                          value={settings.speed}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              speed: parseFloat(e.target.value),
                            }))
                          }
                          className="studio-slider w-full"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <select
                          aria-label="Chastota diapazoni"
                          value={settings.frequencyRange}
                          onChange={(e) =>
                            setSettings((prev) => ({
                              ...prev,
                              frequencyRange: e.target
                                .value as FrequencyRangeMode,
                            }))
                          }
                          className="border border-slate-700 bg-[#101622] px-2.5 py-1 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
                        >
                          {FREQUENCY_RANGES.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            setSettings((prev) => ({
                              ...prev,
                              lowPowerMode: !prev.lowPowerMode,
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs transition-colors whitespace-nowrap ${
                            settings.lowPowerMode
                              ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                              : 'border-slate-700 bg-[#101622] text-slate-300 hover:text-white'
                          }`}
                        >
                          <Cpu className="h-3.5 w-3.5" />
                          Yengil rejim
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Visualizer Modes Row */}
                <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
                  {VISUALIZER_MODES.map((m) => {
                    const active = settings.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, mode: m.id }))
                        }
                        className={`inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                          active
                            ? 'text-slate-950 font-semibold'
                            : 'border-slate-800 bg-[#101622] text-slate-300 hover:border-slate-700 hover:text-white'
                        }`}
                        style={
                          active
                            ? {
                                backgroundColor: activePalette.primary,
                                borderColor: activePalette.primary,
                              }
                            : undefined
                        }
                      >
                        <span>{m.label}</span>
                        <span
                          className={`text-[10px] font-mono-tabular ${
                            active ? 'text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {m.keyHint}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Main Transport & Source Control Row */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Left: Playback Transport */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void audioEngine.togglePlayPause()}
                      aria-label={
                        playback.isPlaying ? 'Pauza' : 'Ijro etish'
                      }
                      className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-950 transition-opacity hover:opacity-90 shrink-0"
                      style={{ backgroundColor: activePalette.primary }}
                    >
                      {playback.isPlaying ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4 translate-x-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => audioEngine.stop()}
                      aria-label="To‘xtatish"
                      className="inline-flex h-10 w-10 items-center justify-center border border-slate-700 bg-[#101622] text-slate-300 transition-colors hover:border-slate-500 hover:text-white shrink-0"
                    >
                      <Square className="h-3.5 w-3.5" />
                    </button>

                    {/* Source Selector */}
                    <div className="ml-1 flex items-center border border-slate-800 bg-[#101622] p-0.5">
                      <button
                        type="button"
                        onClick={() => audioEngine.selectSourceMode('demo')}
                        className={`px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          playback.sourceType === 'demo'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Demo
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          playback.sourceType === 'file'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Fayl
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (playback.micActive) {
                            audioEngine.stopMicrophone();
                          } else {
                            void audioEngine.startMicrophone();
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          playback.micActive
                            ? 'bg-rose-600 text-white'
                            : playback.sourceType === 'mic'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {playback.micActive ? (
                          <MicOff className="h-3 w-3" />
                        ) : (
                          <Mic className="h-3 w-3" />
                        )}
                        Mikrofon
                      </button>
                    </div>

                    {/* Demo Preset Dropdown when Demo is active */}
                    {playback.sourceType === 'demo' && (
                      <select
                        aria-label="Demo kompozitsiya"
                        value={playback.demoPreset}
                        onChange={(e) =>
                          audioEngine.setDemoPreset(
                            e.target.value as AudioPlaybackState['demoPreset']
                          )
                        }
                        className="hidden sm:block border border-slate-800 bg-[#101622] px-2 py-2 text-xs text-slate-300 focus:border-cyan-400 focus:outline-none"
                      >
                        {DEMO_PRESET_LIST.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label} ({p.bpm} BPM)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Center: Progress Scrubber */}
                  <div className="flex min-w-[180px] flex-1 items-center gap-2.5 px-1">
                    <span className="text-[11px] font-mono-tabular text-slate-400 w-10 text-right">
                      {playback.sourceType === 'mic'
                        ? 'JONLI'
                        : formatTime(playback.currentTime)}
                    </span>
                    <input
                      type="range"
                      aria-label="Audio progress"
                      min={0}
                      max={Math.max(1, playback.duration || 1)}
                      step={0.1}
                      disabled={
                        playback.sourceType === 'mic' ||
                        (playback.sourceType === 'file' && !playback.fileName)
                      }
                      value={
                        playback.sourceType === 'mic'
                          ? 0
                          : playback.currentTime
                      }
                      onChange={(e) =>
                        audioEngine.seek(parseFloat(e.target.value))
                      }
                      className="studio-slider flex-1 disabled:opacity-35"
                    />
                    <span className="text-[11px] font-mono-tabular text-slate-400 w-10">
                      {playback.sourceType === 'mic'
                        ? '--:--'
                        : formatTime(playback.duration)}
                    </span>
                  </div>

                  {/* Right: Volume & Parameters Toggle */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => audioEngine.toggleMute()}
                      aria-label={
                        playback.isMuted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'
                      }
                      className="inline-flex h-9 w-9 items-center justify-center border border-slate-800 bg-[#101622] text-slate-300 hover:text-white"
                    >
                      {playback.isMuted || playback.volume === 0 ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      aria-label="Ovoz balandligi"
                      min={0}
                      max={1}
                      step={0.02}
                      value={playback.isMuted ? 0 : playback.volume}
                      onChange={(e) =>
                        audioEngine.setVolume(parseFloat(e.target.value))
                      }
                      className="studio-slider w-20"
                    />

                    <button
                      type="button"
                      onClick={() => setSettingsOpen((prev) => !prev)}
                      className={`inline-flex h-9 items-center gap-1.5 border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        settingsOpen
                          ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-700 bg-[#101622] text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Sozlamalar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
