import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioEngine } from '../audio/AudioEngine';
import {
  AudioTelemetry,
  COLOR_PALETTES,
  VisualizerSettings,
} from '../types/visualizer';

// Reusable math objects outside render loop to guarantee zero per-frame GC
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _baseColor = new THREE.Color();
const _accentColor = new THREE.Color();

interface ThreeSceneVisualizerProps {
  audioEngine: AudioEngine;
  settings: VisualizerSettings;
  onTelemetry: (telemetry: AudioTelemetry, fps: number) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createStageGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Concentric acoustic calibration rings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    [90, 160, 230].forEach((r) => {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      8,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.25)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export const ThreeSceneVisualizer: React.FC<ThreeSceneVisualizerProps> = ({
  audioEngine,
  settings,
  onTelemetry,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<VisualizerSettings>(settings);
  const onTelemetryRef = useRef(onTelemetry);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07090D');
    scene.fog = new THREE.FogExp2('#07090D', 0.042);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 120);
    camera.position.set(0, 4.4, 9.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    // Mandatory studio environment reflection map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x9ec5ff, 0x0b0f17, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(6, 9, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    rimLight.position.set(-6, 4, -6);
    scene.add(rimLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.2, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 18;
    controls.maxPolarAngle = Math.PI * 0.49;

    // Grounded Acoustic Stage Platform
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const gridTex = createStageGridTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    const stageGeo = new THREE.CylinderGeometry(6.2, 6.5, 0.24, 64);
    const stageMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.72,
      metalness: 0.35,
    });
    const stageMesh = new THREE.Mesh(stageGeo, stageMat);
    stageMesh.position.y = -0.12;
    stageMesh.receiveShadow = !isSoftwareGl;
    scene.add(stageMesh);

    const contactShadowGeo = new THREE.PlaneGeometry(5.2, 5.2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02; // Offset >= 0.02 to avoid Z-fighting
    scene.add(contactShadow);

    // Composite Multi-Part Procedural Acoustic Resonator (THREE.Group)
    const resonatorGroup = new THREE.Group();
    resonatorGroup.position.set(0, 1.75, 0);
    scene.add(resonatorGroup);

    // Part 1: Brushed dark titanium pedestal base
    const pedestalGeo = new THREE.CylinderGeometry(0.65, 1.05, 0.5, 32);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x161c28,
      metalness: 0.85,
      roughness: 0.28,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -1.5;
    pedestal.castShadow = !isSoftwareGl;
    pedestal.receiveShadow = !isSoftwareGl;
    resonatorGroup.add(pedestal);

    // Part 2: Outer machined stator ring
    const outerRingGeo = new THREE.TorusGeometry(1.75, 0.085, 24, 96);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0x263145,
      metalness: 0.9,
      roughness: 0.2,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.castShadow = !isSoftwareGl;
    resonatorGroup.add(outerRing);

    // Part 3: Inner gimbal harmonic ring
    const innerRingGeo = new THREE.TorusGeometry(1.32, 0.055, 20, 72);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.45,
      metalness: 0.65,
      roughness: 0.3,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = Math.PI * 0.32;
    resonatorGroup.add(innerRing);

    // Part 4: Central polyhedral core
    const coreGeo = new THREE.IcosahedronGeometry(0.76, 1);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.35,
      metalness: 0.45,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.castShadow = !isSoftwareGl;
    resonatorGroup.add(coreMesh);

    // Part 5: 4 calibrated mounting clamps on outer ring
    const clampGeo = new THREE.BoxGeometry(0.22, 0.26, 0.22);
    const clampMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.92,
      roughness: 0.22,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const clamp = new THREE.Mesh(clampGeo, clampMat);
      clamp.position.set(Math.cos(a) * 1.75, Math.sin(a) * 1.75, 0);
      clamp.rotation.z = a;
      resonatorGroup.add(clamp);
    }

    // 64 Instanced Spectrum Monoliths arranged in a precision radial array
    const BAR_COUNT = 64;
    const barGeo = new THREE.BoxGeometry(0.14, 1, 0.24);
    barGeo.translate(0, 0.5, 0); // Pivot at bottom center
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.25,
      metalness: 0.72,
    });
    const instancedBars = new THREE.InstancedMesh(barGeo, barMat, BAR_COUNT);
    instancedBars.frustumCulled = false;
    instancedBars.castShadow = !isSoftwareGl;
    scene.add(instancedBars);

    // Initialize instance matrices once
    for (let i = 0; i < BAR_COUNT; i++) {
      const angle = (i / BAR_COUNT) * Math.PI * 2;
      const radius = 3.5;
      _dummy.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      _dummy.rotation.set(0, -angle, 0);
      _dummy.scale.set(1, 0.2, 1);
      _dummy.updateMatrix();
      instancedBars.setMatrixAt(i, _dummy.matrix);
    }
    instancedBars.instanceMatrix.needsUpdate = true;
    instancedBars.computeBoundingSphere();

    // Audio-reactive Orbital Particle Cloud
    const PARTICLE_COUNT = 360;
    const pPositions = new Float32Array(PARTICLE_COUNT * 3);
    const pBaseAngles = new Float32Array(PARTICLE_COUNT);
    const pRadii = new Float32Array(PARTICLE_COUNT);
    const pHeights = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.6 + Math.random() * 4.2;
      const y = 0.2 + Math.random() * 3.8;
      pBaseAngles[i] = a;
      pRadii[i] = r;
      pHeights[i] = y;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = y;
      pPositions[i * 3 + 2] = Math.sin(a) * r;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0x22d3ee,
      size: 0.075,
      transparent: true,
      opacity: 0.75,
      sizeAttenuation: true,
      depthWrite: false,
    });
    const particleCloud = new THREE.Points(particleGeo, particleMat);
    scene.add(particleCloud);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let fpsCounter = 0;
    let fpsAccum = 0;
    let currentFps = 60;
    let lastTelemetryPush = 0;

    // Smoothed state variables using exponential damping
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    const smoothBins = new Float32Array(BAR_COUNT);

    const handleResize = () => {
      if (!mount || disposed) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mount);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!document.hidden) {
        const s = settingsRef.current;
        const palette = COLOR_PALETTES[s.paletteId];
        elapsed += dt * s.speed;

        fpsCounter++;
        fpsAccum += dt;
        if (fpsAccum >= 0.5) {
          currentFps = Math.round(fpsCounter / fpsAccum);
          fpsCounter = 0;
          fpsAccum = 0;
        }

        const frame = audioEngine.getAnalysisData(s.frequencyRange, s.sensitivity);
        const { bass, mid, treble, beatPulse, energy } = frame.telemetry;

        // Smooth exponential damping
        smoothBass = THREE.MathUtils.damp(smoothBass, bass, 12, dt);
        smoothMid = THREE.MathUtils.damp(smoothMid, mid, 10, dt);
        smoothTreble = THREE.MathUtils.damp(smoothTreble, treble, 14, dt);

        _baseColor.set(palette.primary);
        _accentColor.set(palette.accent);
        rimLight.color.copy(_baseColor);

        // Animate composite resonator group
        const coreScale = 1 + smoothBass * 0.42 + beatPulse * 0.14;
        coreMesh.scale.setScalar(coreScale);
        coreMesh.rotation.y += dt * (0.45 + smoothMid * 1.4) * s.speed;
        coreMesh.rotation.x += dt * (0.22 + smoothTreble * 0.9) * s.speed;
        coreMat.emissive.copy(_baseColor);
        coreMat.emissiveIntensity =
          (0.25 + energy * 1.45) * s.brightness;

        outerRing.rotation.z = elapsed * 0.25;
        outerRing.rotation.x = Math.sin(elapsed * 0.4) * 0.18;
        innerRing.rotation.y = -elapsed * 0.65;
        innerRing.rotation.z = Math.cos(elapsed * 0.5) * 0.35;
        innerRingMat.color.copy(_accentColor);
        innerRingMat.emissive.copy(_accentColor);
        innerRingMat.emissiveIntensity = (0.35 + smoothMid * 1.3) * s.brightness;

        // Update 64 Instanced Spectrum Monoliths
        const span = Math.max(1, frame.binEnd - frame.binStart);
        const radius = 3.5;
        for (let i = 0; i < BAR_COUNT; i++) {
          const mirrorIdx = i < BAR_COUNT / 2 ? i : BAR_COUNT - 1 - i;
          const t = mirrorIdx / (BAR_COUNT / 2);
          const binIdx = Math.min(
            frame.binEnd,
            frame.binStart + Math.floor(Math.pow(t, 1.4) * span)
          );
          const rawVal = Math.min(
            1,
            (frame.frequencyData[binIdx] / 255) * s.sensitivity
          );
          smoothBins[i] = THREE.MathUtils.damp(smoothBins[i], rawVal, 15, dt);

          const h = 0.18 + smoothBins[i] * 2.85;
          const angle = (i / BAR_COUNT) * Math.PI * 2 + elapsed * 0.08;

          _dummy.position.set(
            Math.cos(angle) * radius,
            0,
            Math.sin(angle) * radius
          );
          _dummy.rotation.set(0, -angle, 0);
          _dummy.scale.set(1, h, 1);
          _dummy.updateMatrix();
          instancedBars.setMatrixAt(i, _dummy.matrix);

          _color.copy(_baseColor).lerp(_accentColor, smoothBins[i]);
          _color.multiplyScalar(0.55 + smoothBins[i] * 0.8 * s.brightness);
          instancedBars.setColorAt(i, _color);
        }
        instancedBars.instanceMatrix.needsUpdate = true;
        if (instancedBars.instanceColor) {
          instancedBars.instanceColor.needsUpdate = true;
        }

        // Update orbital particle positions
        const posAttr = particleGeo.getAttribute(
          'position'
        ) as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const visibleParticles = s.lowPowerMode ? 120 : PARTICLE_COUNT;
        particleGeo.setDrawRange(0, visibleParticles);
        particleMat.color.copy(_accentColor);
        particleMat.opacity = Math.min(1, (0.45 + smoothTreble * 0.5) * s.brightness);

        for (let i = 0; i < visibleParticles; i++) {
          const a = pBaseAngles[i] + elapsed * (0.12 + (i % 5) * 0.02);
          const r = pRadii[i] + smoothBass * 0.45;
          const y =
            pHeights[i] +
            Math.sin(elapsed * 1.4 + i) * (0.12 + smoothTreble * 0.35);
          arr[i * 3] = Math.cos(a) * r;
          arr[i * 3 + 1] = y;
          arr[i * 3 + 2] = Math.sin(a) * r;
        }
        posAttr.needsUpdate = true;

        controls.update();
        renderer.render(scene, camera);

        if (now - lastTelemetryPush >= 85) {
          lastTelemetryPush = now;
          onTelemetryRef.current(frame.telemetry, currentFps);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();

      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });

      gridTex.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [audioEngine]);

  return (
    <div className="relative h-full w-full">
      <div ref={mountRef} className="h-full w-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07090D]/90 p-6 text-center">
          <div className="max-w-sm border border-slate-800 bg-[#0E1219] p-5">
            <p className="text-sm font-medium text-slate-200">
              WebGL 3D konteksti vaqtincha to‘xtatildi. Brauzer grafik xotirani tiklamoqda.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
