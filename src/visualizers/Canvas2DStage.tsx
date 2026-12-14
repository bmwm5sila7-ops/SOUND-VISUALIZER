import React, { useEffect, useRef } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import { AudioTelemetry, VisualizerSettings } from '../types/visualizer';
import { Canvas2DRenderer } from './Canvas2DVisualizers';

interface Canvas2DStageProps {
  audioEngine: AudioEngine;
  settings: VisualizerSettings;
  onTelemetry: (telemetry: AudioTelemetry, fps: number) => void;
}

export const Canvas2DStage: React.FC<Canvas2DStageProps> = ({
  audioEngine,
  settings,
  onTelemetry,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Canvas2DRenderer | null>(null);
  const settingsRef = useRef<VisualizerSettings>(settings);
  const onTelemetryRef = useRef(onTelemetry);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!rendererRef.current) {
      rendererRef.current = new Canvas2DRenderer();
    }

    let rafId = 0;
    let lastTime = performance.now();
    let fpsCounter = 0;
    let fpsAccumulator = 0;
    let currentFps = 60;
    let lastTelemetryPush = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = settingsRef.current.lowPowerMode
        ? 1
        : Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) {
      observer.observe(canvas.parentElement);
    }

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);

      // Throttle/skip heavy work when tab is hidden
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      fpsCounter++;
      fpsAccumulator += dt;
      if (fpsAccumulator >= 0.5) {
        currentFps = Math.round(fpsCounter / fpsAccumulator);
        fpsCounter = 0;
        fpsAccumulator = 0;
      }

      const s = settingsRef.current;
      const frame = audioEngine.getAnalysisData(s.frequencyRange, s.sensitivity);
      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 450;

      rendererRef.current?.render(ctx, w, h, frame, s, dt);

      if (now - lastTelemetryPush >= 85) {
        lastTelemetryPush = now;
        onTelemetryRef.current(frame.telemetry, currentFps);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      rendererRef.current?.reset();
    };
  }, [audioEngine]);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full"
      aria-label="Audio vizualizatsiya maydoni"
    />
  );
};
