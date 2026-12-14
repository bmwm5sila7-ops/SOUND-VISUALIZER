import {
  AudioFrameData,
  COLOR_PALETTES,
  VisualizerSettings,
} from '../types/visualizer';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  band: 'bass' | 'mid' | 'treble';
  alpha: number;
}

export class Canvas2DRenderer {
  private peakCaps: Float32Array = new Float32Array(128);
  private smoothedBars: Float32Array = new Float32Array(128);
  private particles: Particle[] = [];
  private phase = 0;
  private lastWidth = 0;
  private lastHeight = 0;

  private ensureParticles(width: number, height: number, count: number): void {
    if (
      this.particles.length !== count ||
      Math.abs(this.lastWidth - width) > 80 ||
      Math.abs(this.lastHeight - height) > 80
    ) {
      this.lastWidth = width;
      this.lastHeight = height;
      const bands: Array<'bass' | 'mid' | 'treble'> = ['bass', 'mid', 'treble'];
      this.particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.8,
        vy: (Math.random() - 0.5) * 0.8,
        radius: 1.4 + Math.random() * 2.4,
        band: bands[idx % 3],
        alpha: 0.35 + Math.random() * 0.55,
      }));
    }
  }

  public reset(): void {
    this.peakCaps.fill(0);
    this.smoothedBars.fill(0);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    dt: number
  ): void {
    const palette = COLOR_PALETTES[settings.paletteId];
    const speedFactor = settings.speed;
    const brightness = settings.brightness;
    const lowPower = settings.lowPowerMode;

    this.phase += dt * speedFactor;

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    // Subtle studio backdrop
    ctx.fillStyle = '#07090D';
    ctx.fillRect(0, 0, width, height);

    if (settings.mode !== 'minimal') {
      this.drawStudioGrid(ctx, width, height, palette.primary, brightness);
    }

    switch (settings.mode) {
      case 'bars':
        this.drawFrequencyBars(ctx, width, height, frame, settings, palette, dt);
        break;
      case 'waveform':
        this.drawWaveform(ctx, width, height, frame, settings, palette);
        break;
      case 'circular':
        this.drawCircularSpectrum(ctx, width, height, frame, settings, palette);
        break;
      case 'particles':
        this.drawParticles(
          ctx,
          width,
          height,
          frame,
          settings,
          palette,
          dt,
          lowPower ? 48 : 130
        );
        break;
      case 'minimal':
        this.drawMinimalStudio(ctx, width, height, frame, settings, palette);
        break;
      default:
        this.drawFrequencyBars(ctx, width, height, frame, settings, palette, dt);
        break;
    }

    ctx.restore();
  }

  private drawStudioGrid(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    accentHex: string,
    brightness: number
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;

    const hLines = 5;
    for (let i = 1; i < hLines; i++) {
      const y = Math.round((height / hLines) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const vLines = 8;
    for (let i = 1; i < vLines; i++) {
      const x = Math.round((width / vLines) * i) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Subtle radial ambient glow
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.55,
      10,
      width * 0.5,
      height * 0.55,
      Math.max(width, height) * 0.52
    );
    grad.addColorStop(0, this.hexToRgba(accentHex, 0.06 * brightness));
    grad.addColorStop(1, 'rgba(7, 9, 13, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  private sampleLogBin(
    frame: AudioFrameData,
    barIndex: number,
    barCount: number,
    sensitivity: number
  ): number {
    const { frequencyData, binStart, binEnd } = frame;
    const span = Math.max(1, binEnd - binStart);
    const t0 = barIndex / barCount;
    const t1 = (barIndex + 1) / barCount;
    // Logarithmic weighting favors lower/mid musical resolution
    const idx0 = binStart + Math.floor(Math.pow(t0, 1.45) * span);
    const idx1 = Math.max(
      idx0 + 1,
      binStart + Math.floor(Math.pow(t1, 1.45) * span)
    );

    let sum = 0;
    let count = 0;
    for (let i = idx0; i <= Math.min(binEnd, idx1); i++) {
      sum += frequencyData[i];
      count++;
    }
    const avg = count > 0 ? sum / count : 0;
    return Math.min(1, (avg / 255) * sensitivity);
  }

  private drawFrequencyBars(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    palette: (typeof COLOR_PALETTES)['cyan'],
    dt: number
  ): void {
    const barCount = settings.lowPowerMode ? 48 : width < 640 ? 44 : 84;
    const padX = Math.max(20, width * 0.04);
    const usableW = width - padX * 2;
    const stepW = usableW / barCount;
    const barW = Math.max(2, stepW * 0.68);
    const baseY = height * 0.84;
    const maxBarH = height * 0.66;

    const grad = ctx.createLinearGradient(0, baseY - maxBarH, 0, baseY);
    grad.addColorStop(0, palette.accent);
    grad.addColorStop(0.55, palette.primary);
    grad.addColorStop(1, palette.secondary);

    ctx.save();
    if (!settings.lowPowerMode) {
      ctx.shadowColor = this.hexToRgba(
        palette.primary,
        0.45 * settings.brightness
      );
      ctx.shadowBlur = 14 * settings.brightness;
    }

    const lerpRate = Math.min(1, dt * 14 * settings.speed);

    for (let i = 0; i < barCount; i++) {
      const target = this.sampleLogBin(frame, i, barCount, settings.sensitivity);
      this.smoothedBars[i] += (target - this.smoothedBars[i]) * lerpRate;
      const val = this.smoothedBars[i];

      if (val > this.peakCaps[i]) {
        this.peakCaps[i] = val;
      } else {
        this.peakCaps[i] = Math.max(
          0,
          this.peakCaps[i] - dt * 0.36 * settings.speed
        );
      }

      const barH = Math.max(3, val * maxBarH);
      const x = padX + i * stepW + (stepW - barW) * 0.5;
      const y = baseY - barH;

      ctx.fillStyle = grad;
      ctx.globalAlpha = Math.min(1, 0.35 + val * 0.65 * settings.brightness);
      this.fillRoundedRect(ctx, x, y, barW, barH, Math.min(3, barW * 0.4));

      // Mirror reflection below baseline
      if (!settings.lowPowerMode) {
        ctx.globalAlpha = Math.min(0.22, val * 0.22 * settings.brightness);
        this.fillRoundedRect(ctx, x, baseY + 4, barW, barH * 0.24, 2);
      }

      // Peak hold indicator cap
      const capY = baseY - Math.max(4, this.peakCaps[i] * maxBarH) - 4;
      ctx.globalAlpha = Math.min(1, 0.85 * settings.brightness);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x, capY, barW, 2);
    }

    // Baseline hairline
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(padX, baseY + 1, usableW, 1);
    ctx.restore();
  }

  private drawWaveform(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    palette: (typeof COLOR_PALETTES)['cyan']
  ): void {
    const { timeDomainData } = frame;
    const midY = height * 0.5;
    const ampScale = height * 0.34 * settings.sensitivity;
    const samples = timeDomainData.length;

    // Find rising zero-crossing near start to stabilize oscilloscope phase
    let startOffset = 0;
    for (let i = 1; i < Math.min(samples / 2, 512); i++) {
      if (timeDomainData[i - 1] < 128 && timeDomainData[i] >= 128) {
        startOffset = i;
        break;
      }
    }

    const drawCount = Math.min(samples - startOffset, settings.lowPowerMode ? 512 : 1024);
    const stepX = width / Math.max(1, drawCount - 1);

    ctx.save();

    // Subtle secondary echo trace
    if (!settings.lowPowerMode) {
      ctx.beginPath();
      for (let i = 0; i < drawCount; i += 2) {
        const v = (timeDomainData[startOffset + i] - 128) / 128;
        const x = i * stepX;
        const y =
          midY +
          v * ampScale * 0.7 +
          Math.sin(i * 0.03 + this.phase * 3) * frame.telemetry.bass * 12;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = this.hexToRgba(
        palette.secondary,
        0.35 * settings.brightness
      );
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Primary oscilloscope trace
    ctx.beginPath();
    for (let i = 0; i < drawCount; i++) {
      const v = (timeDomainData[startOffset + i] - 128) / 128;
      const x = i * stepX;
      const y = midY + v * ampScale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    if (!settings.lowPowerMode) {
      ctx.shadowColor = this.hexToRgba(
        palette.primary,
        0.7 * settings.brightness
      );
      ctx.shadowBlur = 16 * settings.brightness;
    }
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Area fill under waveform to center axis
    ctx.shadowBlur = 0;
    ctx.lineTo(width, midY);
    ctx.lineTo(0, midY);
    ctx.closePath();
    const fillGrad = ctx.createLinearGradient(0, midY - ampScale, 0, midY + ampScale);
    fillGrad.addColorStop(0, this.hexToRgba(palette.primary, 0.22 * settings.brightness));
    fillGrad.addColorStop(0.5, this.hexToRgba(palette.primary, 0.02));
    fillGrad.addColorStop(1, this.hexToRgba(palette.secondary, 0.22 * settings.brightness));
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Center 0 dB reference line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    ctx.restore();
  }

  private drawCircularSpectrum(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    palette: (typeof COLOR_PALETTES)['cyan']
  ): void {
    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const baseRadius = minDim * 0.2 + frame.telemetry.bass * minDim * 0.055;
    const maxRay = minDim * 0.24;
    const barCount = settings.lowPowerMode ? 64 : 108;

    ctx.save();

    // Outer calibrated rings
    ctx.strokeStyle = this.hexToRgba(palette.primary, 0.18 * settings.brightness);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.84, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius + maxRay * 0.92, 0, Math.PI * 2);
    ctx.stroke();

    if (!settings.lowPowerMode) {
      ctx.shadowColor = this.hexToRgba(
        palette.primary,
        0.55 * settings.brightness
      );
      ctx.shadowBlur = 14 * settings.brightness;
    }

    // Symmetric radial bars
    const rot = this.phase * 0.35;
    for (let i = 0; i < barCount; i++) {
      const mirrorIdx = i < barCount / 2 ? i * 2 : (barCount - i) * 2;
      const val = this.sampleLogBin(
        frame,
        Math.min(barCount - 1, mirrorIdx),
        barCount,
        settings.sensitivity
      );
      const angle = (i / barCount) * Math.PI * 2 + rot;
      const rayLen = 4 + val * maxRay;

      const x1 = cx + Math.cos(angle) * baseRadius;
      const y1 = cy + Math.sin(angle) * baseRadius;
      const x2 = cx + Math.cos(angle) * (baseRadius + rayLen);
      const y2 = cy + Math.sin(angle) * (baseRadius + rayLen);

      ctx.strokeStyle = val > 0.62 ? palette.accent : palette.primary;
      ctx.globalAlpha = Math.min(1, 0.35 + val * 0.65 * settings.brightness);
      ctx.lineWidth = Math.max(2, (minDim / barCount) * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Inner waveform loop
    ctx.shadowBlur = 0;
    ctx.globalAlpha = Math.min(1, 0.85 * settings.brightness);
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const wfPoints = 96;
    for (let i = 0; i <= wfPoints; i++) {
      const idx = Math.floor(
        ((i % wfPoints) / wfPoints) * frame.timeDomainData.length
      );
      const sample = (frame.timeDomainData[idx] - 128) / 128;
      const angle = (i / wfPoints) * Math.PI * 2 - rot * 0.5;
      const r = baseRadius * 0.72 + sample * minDim * 0.06 * settings.sensitivity;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    palette: (typeof COLOR_PALETTES)['cyan'],
    dt: number,
    count: number
  ): void {
    this.ensureParticles(width, height, count);
    const { bass, mid, treble, beatPulse } = frame.telemetry;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const speedMult = (0.4 + frame.telemetry.energy * 3.2) * settings.speed;

    ctx.save();

    // Central shockwave halo on beat transient
    if (beatPulse > 0.15) {
      ctx.strokeStyle = this.hexToRgba(
        palette.accent,
        beatPulse * 0.45 * settings.brightness
      );
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        Math.min(width, height) * (0.12 + beatPulse * 0.25),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const bandForce =
        p.band === 'bass' ? bass : p.band === 'mid' ? mid : treble;

      // Gentle radial push + orbital curl
      const dx = p.x - cx;
      const dy = p.y - cy;
      const dist = Math.max(24, Math.hypot(dx, dy));
      const nx = dx / dist;
      const ny = dy / dist;

      p.vx += (nx * beatPulse * 18 - ny * bandForce * 8) * dt * settings.speed;
      p.vy += (ny * beatPulse * 18 + nx * bandForce * 8) * dt * settings.speed;

      // Damping + soft centering pull
      p.vx = p.vx * 0.97 - nx * 4 * dt;
      p.vy = p.vy * 0.97 - ny * 4 * dt;

      p.x += p.vx * speedMult * 42 * dt;
      p.y += p.vy * speedMult * 42 * dt;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;

      const r = p.radius * (1 + bandForce * 1.8 * settings.sensitivity);
      const color =
        p.band === 'bass'
          ? palette.primary
          : p.band === 'mid'
          ? palette.accent
          : palette.secondary;

      ctx.globalAlpha = Math.min(
        1,
        (p.alpha * 0.55 + bandForce * 0.6) * settings.brightness
      );
      if (!settings.lowPowerMode) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10 * settings.brightness;
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Harmonic connection web (disabled in lowPowerMode)
    if (!settings.lowPowerMode) {
      ctx.shadowBlur = 0;
      const threshold = 95;
      ctx.lineWidth = 1;
      for (let i = 0; i < this.particles.length; i++) {
        const a = this.particles[i];
        for (let j = i + 1; j < Math.min(i + 10, this.particles.length); j++) {
          const b = this.particles[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < threshold) {
            ctx.strokeStyle = this.hexToRgba(
              palette.primary,
              (1 - d / threshold) * (0.14 + treble * 0.3) * settings.brightness
            );
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
    }

    ctx.restore();
  }

  private drawMinimalStudio(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioFrameData,
    settings: VisualizerSettings,
    palette: (typeof COLOR_PALETTES)['cyan']
  ): void {
    const barCount = 48;
    const padX = Math.max(24, width * 0.08);
    const usableW = width - padX * 2;
    const stepW = usableW / barCount;
    const barW = Math.max(2, stepW * 0.52);
    const centerY = height * 0.5;
    const maxHalfH = height * 0.28;

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, centerY);
    ctx.lineTo(width - padX, centerY);
    ctx.stroke();

    for (let i = 0; i < barCount; i++) {
      const val = this.sampleLogBin(frame, i, barCount, settings.sensitivity);
      const halfH = Math.max(2, val * maxHalfH);
      const x = padX + i * stepW + (stepW - barW) * 0.5;
      ctx.fillStyle = val > 0.65 ? palette.accent : palette.primary;
      ctx.globalAlpha = Math.min(1, 0.35 + val * 0.65 * settings.brightness);
      ctx.fillRect(x, centerY - halfH, barW, halfH * 2);
    }
    ctx.restore();
  }

  private fillRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    if (h < r * 2) {
      ctx.fillRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
  }

  private hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
  }
}
