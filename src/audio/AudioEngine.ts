import {
  AudioFrameData,
  AudioPlaybackState,
  DemoPresetId,
  FrequencyRangeMode,
} from '../types/visualizer';

const DEMO_LOOP_DURATION = 32; // seconds loop cycle for progress display

const DEMO_PRESETS: Record<
  DemoPresetId,
  {
    name: string;
    bpm: number;
    rootHz: number;
    scale: number[];
    filterBase: number;
  }
> = {
  pulse: {
    name: 'Analog Pulse 124 BPM',
    bpm: 124,
    rootHz: 55, // A1
    scale: [1, 1.189, 1.335, 1.498, 1.782, 2, 2.378],
    filterBase: 720,
  },
  subbass: {
    name: 'Sub-Bass Atmosfera',
    bpm: 96,
    rootHz: 43.65, // F1
    scale: [1, 1.122, 1.335, 1.498, 1.682, 2],
    filterBase: 480,
  },
  harmonic: {
    name: 'Harmonik Spektr',
    bpm: 112,
    rootHz: 65.41, // C2
    scale: [1, 1.25, 1.5, 1.875, 2, 2.5, 3],
    filterBase: 1150,
  },
};

export const DEMO_PRESET_LIST: { id: DemoPresetId; label: string; bpm: number }[] = [
  { id: 'pulse', label: 'Analog Pulse', bpm: 124 },
  { id: 'subbass', label: 'Sub-Bass Atmosfera', bpm: 96 },
  { id: 'harmonic', label: 'Harmonik Spektr', bpm: 112 },
];

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private fileSource: MediaElementAudioSourceNode | null = null;
  private currentObjectUrl: string | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private demoGain: GainNode | null = null;
  private demoSchedulerTimer: number | null = null;
  private demoStep = 0;
  private demoElapsed = 0;
  private demoLastTick = 0;

  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private timeBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(2048));
  private bassAvg = 0.08;

  private state: AudioPlaybackState = {
    sourceType: 'demo',
    isPlaying: false,
    isPaused: false,
    currentTime: 0,
    duration: DEMO_LOOP_DURATION,
    volume: 0.78,
    isMuted: false,
    fileName: null,
    micActive: false,
    demoPreset: 'pulse',
    errorMessage: null,
  };

  private listeners = new Set<(state: AudioPlaybackState) => void>();

  public subscribe(listener: (state: AudioPlaybackState) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = { ...this.state };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private setError(message: string | null): void {
    this.state.errorMessage = message;
    this.emit();
  }

  public clearError(): void {
    this.setError(null);
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) {
        throw new Error(
          'Brauzeringiz Web Audio API texnologiyasini qo‘llab-quvvatlamaydi.'
        );
      }
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.8;
      this.analyser.minDecibels = -92;
      this.analyser.maxDecibels = -12;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.state.isMuted ? 0 : this.state.volume;

      this.analyser.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.freqBuffer = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
      this.timeBuffer = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setLowPowerMode(lowPower: boolean): void {
    if (!this.analyser) return;
    const targetFft = lowPower ? 1024 : 2048;
    if (this.analyser.fftSize !== targetFft) {
      this.analyser.fftSize = targetFft;
      this.freqBuffer = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
      this.timeBuffer = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    }
  }

  public getState(): AudioPlaybackState {
    return { ...this.state };
  }

  public async playDemo(preset?: DemoPresetId): Promise<void> {
    try {
      this.setError(null);
      if (preset) {
        this.state.demoPreset = preset;
      }
      this.stopMicrophoneInternal();
      this.pauseFileInternal();

      const ctx = this.ensureContext();
      await ctx.resume();

      if (!this.demoGain) {
        this.demoGain = ctx.createGain();
        this.demoGain.gain.value = 0.85;
      }
      try {
        this.demoGain.disconnect();
      } catch {
        // ignore if not connected
      }
      if (this.analyser && this.masterGain) {
        // Ensure analyser -> masterGain -> destination is connected
        try {
          this.analyser.disconnect();
        } catch {
          // ignore
        }
        this.analyser.connect(this.masterGain);
        this.demoGain.connect(this.analyser);
      }

      this.state.sourceType = 'demo';
      this.state.isPlaying = true;
      this.state.isPaused = false;
      this.state.duration = DEMO_LOOP_DURATION;
      this.startDemoLoop();
      this.emit();
    } catch (err) {
      this.setError(
        err instanceof Error
          ? err.message
          : 'Demo audio sintezatorini ishga tushirishda xatolik yuz berdi.'
      );
    }
  }

  public setDemoPreset(preset: DemoPresetId): void {
    this.state.demoPreset = preset;
    if (this.state.sourceType === 'demo' && this.state.isPlaying) {
      this.demoStep = 0;
      this.startDemoLoop();
    }
    this.emit();
  }

  private startDemoLoop(): void {
    this.stopDemoLoop();
    const cfg = DEMO_PRESETS[this.state.demoPreset];
    const stepMs = (60 / cfg.bpm / 2) * 1000; // 8th-note grid
    this.demoLastTick = performance.now();

    const triggerStep = () => {
      if (!this.ctx || !this.demoGain || !this.state.isPlaying) return;
      const now = this.ctx.currentTime;
      const step = this.demoStep % 16;

      // Kick drum on quarter notes (0, 4, 8, 12)
      if (step % 4 === 0) {
        this.triggerKick(now);
      }

      // Snare / hi-hat transient
      if (step % 4 === 2) {
        this.triggerNoiseTransient(now, 0.14, 1800);
      } else if (step % 2 === 1) {
        this.triggerNoiseTransient(now, 0.045, 6200);
      }

      // Melodic synth bass / arp note
      const noteIdx = (step * 3 + Math.floor(this.demoStep / 16)) % cfg.scale.length;
      const freq = cfg.rootHz * cfg.scale[noteIdx];
      this.triggerSynthVoice(
        now,
        freq,
        step % 2 === 0 ? 0.22 : 0.14,
        cfg.filterBase + (step % 4) * 260
      );

      // Harmonic pad chord every bar
      if (step === 0) {
        this.triggerPadChord(now, cfg.rootHz * 2, [1, 1.25, 1.5]);
      }

      this.demoStep++;
      const dt = (performance.now() - this.demoLastTick) / 1000;
      this.demoLastTick = performance.now();
      this.demoElapsed = (this.demoElapsed + dt) % DEMO_LOOP_DURATION;
      this.state.currentTime = this.demoElapsed;
      this.emit();
    };

    triggerStep();
    this.demoSchedulerTimer = window.setInterval(triggerStep, stepMs);
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.demoGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);

    gain.gain.setValueAtTime(0.65, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);

    osc.connect(gain);
    gain.connect(this.demoGain);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private triggerNoiseTransient(
    time: number,
    level: number,
    filterHz: number
  ): void {
    if (!this.ctx || !this.demoGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(filterHz, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.demoGain);
    noise.start(time);
  }

  private triggerSynthVoice(
    time: number,
    freq: number,
    level: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.demoGain) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq * 2, time);

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.2, time);
    filter.frequency.setValueAtTime(cutoff * 1.6, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(140, cutoff * 0.45),
      time + 0.24
    );

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.26);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.demoGain);

    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.28);
    sub.stop(time + 0.28);
  }

  private triggerPadChord(time: number, baseHz: number, ratios: number[]): void {
    if (!this.ctx || !this.demoGain) return;
    ratios.forEach((ratio) => {
      if (!this.ctx || !this.demoGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz * ratio * 2, time);

      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.045, time + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 1.5);

      osc.connect(gain);
      gain.connect(this.demoGain);
      osc.start(time);
      osc.stop(time + 1.55);
    });
  }

  private stopDemoLoop(): void {
    if (this.demoSchedulerTimer !== null) {
      window.clearInterval(this.demoSchedulerTimer);
      this.demoSchedulerTimer = null;
    }
  }

  public isFormatSupported(file: File): { supported: boolean; reason?: string } {
    const testEl = document.createElement('audio');
    if (file.type) {
      const canPlay = testEl.canPlayType(file.type);
      if (canPlay === 'probably' || canPlay === 'maybe') {
        return { supported: true };
      }
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const allowedExts = ['mp3', 'wav', 'ogg', 'aac', 'm4a', 'flac', 'webm', 'opus'];
    if (!allowedExts.includes(ext)) {
      return {
        supported: false,
        reason: `“.${ext || 'noma’lum'}” formati qo‘llab-quvvatlanmaydi. MP3, WAV, OGG, M4A, AAC, FLAC yoki WEBM fayl tanlang.`,
      };
    }
    const mimeMap: Record<string, string> = {
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      ogg: 'audio/ogg',
      aac: 'audio/aac',
      m4a: 'audio/mp4',
      flac: 'audio/flac',
      webm: 'audio/webm',
      opus: 'audio/ogg; codecs=opus',
    };
    const probe = testEl.canPlayType(mimeMap[ext] || '');
    if (probe === '') {
      return {
        supported: false,
        reason: `Brauzeringiz .${ext} audio kodekini ijro eta olmaydi.`,
      };
    }
    return { supported: true };
  }

  public async loadAudioFile(file: File): Promise<void> {
    this.setError(null);
    const check = this.isFormatSupported(file);
    if (!check.supported) {
      this.setError(check.reason ?? 'Fayl formati qo‘llab-quvvatlanmaydi.');
      return;
    }

    try {
      this.stopMicrophoneInternal();
      this.stopDemoLoop();

      const ctx = this.ensureContext();
      await ctx.resume();

      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.crossOrigin = 'anonymous';
        this.audioEl.preload = 'metadata';

        this.audioEl.addEventListener('timeupdate', () => {
          if (this.state.sourceType === 'file' && this.audioEl) {
            this.state.currentTime = this.audioEl.currentTime || 0;
            this.state.duration = Number.isFinite(this.audioEl.duration)
              ? this.audioEl.duration
              : 0;
            this.emit();
          }
        });

        this.audioEl.addEventListener('loadedmetadata', () => {
          if (this.state.sourceType === 'file' && this.audioEl) {
            this.state.duration = Number.isFinite(this.audioEl.duration)
              ? this.audioEl.duration
              : 0;
            this.emit();
          }
        });

        this.audioEl.addEventListener('ended', () => {
          if (this.state.sourceType === 'file') {
            this.state.isPlaying = false;
            this.state.isPaused = false;
            this.state.currentTime = 0;
            this.emit();
          }
        });

        this.audioEl.addEventListener('error', () => {
          this.state.isPlaying = false;
          this.setError(
            'Audio faylni o‘qib bo‘lmadi. Fayl buzilgan yoki brauzer kodeki mos kelmaydi.'
          );
        });
      }

      if (this.currentObjectUrl) {
        URL.revokeObjectURL(this.currentObjectUrl);
        this.currentObjectUrl = null;
      }

      const objectUrl = URL.createObjectURL(file);
      this.currentObjectUrl = objectUrl;
      this.audioEl.src = objectUrl;

      if (!this.fileSource && this.analyser) {
        this.fileSource = ctx.createMediaElementSource(this.audioEl);
        this.fileSource.connect(this.analyser);
      }

      // Ensure analyser outputs to speakers for file playback
      if (this.analyser && this.masterGain) {
        try {
          this.analyser.disconnect();
        } catch {
          // ignore
        }
        this.analyser.connect(this.masterGain);
      }

      this.state.sourceType = 'file';
      this.state.fileName = file.name;
      this.state.currentTime = 0;
      this.state.duration = 0;

      await this.audioEl.play();
      this.state.isPlaying = true;
      this.state.isPaused = false;
      this.emit();
    } catch (err) {
      this.state.isPlaying = false;
      this.setError(
        err instanceof Error
          ? `Faylni ijro etishda xatolik: ${err.message}`
          : 'Audio faylni ishga tushirib bo‘lmadi.'
      );
    }
  }

  public async startMicrophone(): Promise<void> {
    this.setError(null);

    if (!window.isSecureContext) {
      this.setError(
        'Mikrofondan foydalanish uchun sahifa HTTPS yoki localhost muhitida ochilgan bo‘lishi shart.'
      );
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setError(
        'Brauzeringiz mikrofon oqimini (getUserMedia) qo‘llab-quvvatlamaydi.'
      );
      return;
    }

    try {
      this.stopDemoLoop();
      this.pauseFileInternal();
      this.stopMicrophoneInternal();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const ctx = this.ensureContext();
      await ctx.resume();

      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);

      // CRITICAL: Disconnect analyser from speakers when using mic to prevent acoustic feedback howling
      if (this.analyser) {
        try {
          this.analyser.disconnect();
        } catch {
          // ignore
        }
        this.micSource.connect(this.analyser);
      }

      this.state.sourceType = 'mic';
      this.state.micActive = true;
      this.state.isPlaying = true;
      this.state.isPaused = false;
      this.state.currentTime = 0;
      this.state.duration = 0;
      this.emit();
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        this.setError(
          'Mikrofon ruxsati rad etildi. Brauzer manzil satridagi qulf/mikrofon belgisidan ruxsat bering.'
        );
      } else if (domErr?.name === 'NotFoundError') {
        this.setError('Qurilmada ulangan mikrofon topilmadi.');
      } else if (domErr?.name === 'NotReadableError') {
        this.setError('Mikrofon boshqa dastur tomonidan band qilingan.');
      } else {
        this.setError(
          'Mikrofonni yoqib bo‘lmadi. HTTPS muhitini va brauzer ruxsatlarini tekshiring.'
        );
      }
    }
  }

  public stopMicrophone(): void {
    this.stopMicrophoneInternal();
    if (this.state.sourceType === 'mic') {
      this.state.isPlaying = false;
      this.state.isPaused = false;
      this.state.micActive = false;
      // Restore speaker routing for next playback
      if (this.analyser && this.masterGain) {
        try {
          this.analyser.disconnect();
        } catch {
          // ignore
        }
        this.analyser.connect(this.masterGain);
      }
      this.emit();
    }
  }

  private stopMicrophoneInternal(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
    this.state.micActive = false;
  }

  private pauseFileInternal(): void {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  public async togglePlayPause(): Promise<void> {
    this.setError(null);
    if (this.state.sourceType === 'mic') {
      if (this.state.micActive) {
        this.stopMicrophone();
      } else {
        await this.startMicrophone();
      }
      return;
    }

    if (this.state.sourceType === 'demo') {
      if (this.state.isPlaying) {
        this.stopDemoLoop();
        this.state.isPlaying = false;
        this.state.isPaused = true;
        this.emit();
      } else {
        await this.playDemo();
      }
      return;
    }

    if (this.state.sourceType === 'file') {
      if (!this.audioEl || !this.currentObjectUrl) {
        this.setError('Avval audio fayl tanlang.');
        return;
      }
      const ctx = this.ensureContext();
      await ctx.resume();
      if (this.audioEl.paused) {
        await this.audioEl.play();
        this.state.isPlaying = true;
        this.state.isPaused = false;
      } else {
        this.audioEl.pause();
        this.state.isPlaying = false;
        this.state.isPaused = true;
      }
      this.emit();
    }
  }

  public stop(): void {
    this.setError(null);
    if (this.state.sourceType === 'mic') {
      this.stopMicrophone();
      return;
    }
    if (this.state.sourceType === 'demo') {
      this.stopDemoLoop();
      this.demoStep = 0;
      this.demoElapsed = 0;
      this.state.currentTime = 0;
      this.state.isPlaying = false;
      this.state.isPaused = false;
      this.emit();
      return;
    }
    if (this.state.sourceType === 'file' && this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
      this.state.currentTime = 0;
      this.state.isPlaying = false;
      this.state.isPaused = false;
      this.emit();
    }
  }

  public seek(seconds: number): void {
    if (this.state.sourceType === 'file' && this.audioEl && this.state.duration > 0) {
      const clamped = Math.max(0, Math.min(seconds, this.state.duration));
      this.audioEl.currentTime = clamped;
      this.state.currentTime = clamped;
      this.emit();
    } else if (this.state.sourceType === 'demo') {
      const clamped = Math.max(0, Math.min(seconds, DEMO_LOOP_DURATION));
      this.demoElapsed = clamped;
      this.demoStep = Math.floor((clamped / DEMO_LOOP_DURATION) * 64);
      this.state.currentTime = clamped;
      this.emit();
    }
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.state.volume = clamped;
    if (clamped > 0 && this.state.isMuted) {
      this.state.isMuted = false;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.state.isMuted ? 0 : clamped,
        this.ctx.currentTime,
        0.02
      );
    }
    this.emit();
  }

  public toggleMute(): void {
    this.state.isMuted = !this.state.isMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.state.isMuted ? 0 : this.state.volume,
        this.ctx.currentTime,
        0.02
      );
    }
    this.emit();
  }

  public selectSourceMode(source: 'demo' | 'file' | 'mic'): void {
    this.setError(null);
    if (source === 'demo') {
      void this.playDemo();
    } else if (source === 'mic') {
      void this.startMicrophone();
    } else {
      this.stopDemoLoop();
      this.stopMicrophoneInternal();
      this.state.sourceType = 'file';
      this.state.isPlaying = false;
      this.state.isPaused = false;
      this.emit();
    }
  }

  public getAnalysisData(
    range: FrequencyRangeMode,
    sensitivity: number
  ): AudioFrameData {
    if (!this.analyser || !this.ctx) {
      this.freqBuffer.fill(0);
      this.timeBuffer.fill(128);
      return {
        frequencyData: this.freqBuffer,
        timeDomainData: this.timeBuffer,
        binStart: 0,
        binEnd: this.freqBuffer.length - 1,
        sampleRate: 48000,
        fftSize: 2048,
        telemetry: {
          rmsDb: -90,
          peakHz: 0,
          bass: 0,
          mid: 0,
          treble: 0,
          energy: 0,
          beatPulse: 0,
          isSignalActive: false,
        },
      };
    }

    this.analyser.getByteFrequencyData(this.freqBuffer);
    this.analyser.getByteTimeDomainData(this.timeBuffer);

    const sampleRate = this.ctx.sampleRate;
    const fftSize = this.analyser.fftSize;
    const nyquist = sampleRate / 2;
    const binCount = this.freqBuffer.length;
    const hzPerBin = nyquist / binCount;

    // Range selection
    let minHz = 20;
    let maxHz = 18000;
    if (range === 'low') {
      minHz = 20;
      maxHz = 350;
    } else if (range === 'mid') {
      minHz = 250;
      maxHz = 3200;
    } else if (range === 'high') {
      minHz = 2000;
      maxHz = 16000;
    }

    const binStart = Math.max(0, Math.floor(minHz / hzPerBin));
    const binEnd = Math.min(binCount - 1, Math.ceil(maxHz / hzPerBin));

    // Calculate real RMS dBFS from time-domain samples
    let sumSq = 0;
    for (let i = 0; i < this.timeBuffer.length; i++) {
      const normalized = (this.timeBuffer[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / this.timeBuffer.length);
    const rmsDb = rms > 0.00003 ? Math.max(-90, 20 * Math.log10(rms)) : -90;

    // Calculate band energies & peak Hz
    const bassEnd = Math.min(binCount - 1, Math.floor(250 / hzPerBin));
    const midEnd = Math.min(binCount - 1, Math.floor(2200 / hzPerBin));
    const trebleEnd = Math.min(binCount - 1, Math.floor(14000 / hzPerBin));

    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    let peakVal = 0;
    let peakBin = 0;

    for (let i = 1; i <= trebleEnd; i++) {
      const v = this.freqBuffer[i];
      if (i <= bassEnd) bassSum += v;
      else if (i <= midEnd) midSum += v;
      else trebleSum += v;

      if (i >= binStart && i <= binEnd && v > peakVal) {
        peakVal = v;
        peakBin = i;
      }
    }

    const bass = Math.min(1, (bassSum / Math.max(1, bassEnd) / 255) * sensitivity);
    const mid = Math.min(
      1,
      (midSum / Math.max(1, midEnd - bassEnd) / 255) * sensitivity
    );
    const treble = Math.min(
      1,
      (trebleSum / Math.max(1, trebleEnd - midEnd) / 255) * sensitivity
    );
    const energy = Math.min(1, bass * 0.45 + mid * 0.35 + treble * 0.2);

    this.bassAvg = this.bassAvg * 0.92 + bass * 0.08;
    const beatPulse = Math.max(0, Math.min(1, (bass - this.bassAvg * 1.15) * 3.5));

    const peakHz = peakVal > 8 ? Math.round(peakBin * hzPerBin) : 0;
    const isSignalActive = this.state.isPlaying && (rms > 0.001 || peakVal > 6);

    return {
      frequencyData: this.freqBuffer,
      timeDomainData: this.timeBuffer,
      binStart,
      binEnd,
      sampleRate,
      fftSize,
      telemetry: {
        rmsDb: Math.round(rmsDb * 10) / 10,
        peakHz,
        bass,
        mid,
        treble,
        energy,
        beatPulse,
        isSignalActive,
      },
    };
  }

  public dispose(): void {
    this.stopDemoLoop();
    this.stopMicrophoneInternal();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
