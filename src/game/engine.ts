import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { computeAiInput } from './ai';
import { DriftAudio } from './audio';
import { buildCarRig } from './carMesh';
import {
  CAR_SPECS,
  getCarSpec,
  getPaintFinish,
  getTrackConfig,
  getUnderglow,
  PAINT_FINISHES,
  RIVAL_NAMES,
} from './catalog';
import { DriftEffects } from './effects';
import {
  type CarEntity,
  createCarEntity,
  DRIFT_GRACE_SECONDS,
  placeCarOnTrack,
  resetCarRaceState,
  SPEED_TO_KMH,
  stepCarPhysics,
} from './physics';
import { bakeTrackEnvironment } from './textures';
import { TrackSpline } from './trackMath';
import { type BuiltTrack, buildTrackWorld } from './trackMesh';
import type {
  CameraMode,
  CarId,
  CarTuning,
  CarUpgrades,
  CheatState,
  ComputedCarPerf,
  DriftCallout,
  DriftRank,
  GameMode,
  GamePhase,
  GraphicsQuality,
  HudSnapshot,
  InputState,
  MinimapCar,
  MusicTrackId,
  RaceRewardSummary,
  StandingEntry,
  TrackConfig,
  TrackId,
} from './types';
import { computeUpgradedCar, countActiveCheats, createDefaultCheats, createEmptyUpgrades } from './upgrades';

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onHud: (snapshot: HudSnapshot) => void;
  onTrackLoaded: (info: { minimapPath: string; track: TrackConfig }) => void;
  onRaceComplete: (result: {
    trackId: TrackId;
    mode: GameMode;
    carId: CarId;
    driftScore: number;
    bestCombo: number;
    clipsHit: number;
    raceTime: number;
    position: number;
    rank: DriftRank;
    cheated: boolean;
  }) => RaceRewardSummary;
  onCameraChanged: (mode: CameraMode) => void;
  onMuteChanged: (muted: boolean) => void;
  onContextError: () => void;
}

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSpeed: { value: 0 },
    uBoost: { value: 0 },
    uBeat: { value: 0 },
    uNight: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSpeed;
    uniform float uBoost;
    uniform float uBeat;
    uniform float uNight;
    uniform float uTime;
    varying vec2 vUv;
    void main() {
      vec2 p = vUv - 0.5;
      float r = length(p);

      // Subtle edge-only chromatic aberration scaled by nitro & high speed
      float ca = (uBoost * 0.0048 + max(uSpeed - 0.68, 0.0) * 0.0038) * smoothstep(0.10, 0.72, r);
      vec3 col;
      if (ca > 0.00015) {
        vec2 dir = p / max(r, 0.0001);
        col.r = texture2D(tDiffuse, vUv + dir * ca).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv - dir * ca).b;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Gentle filmic S-curve contrast & selective vibrance lift
      col = clamp(col, 0.0, 1.0);
      vec3 scurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, scurve, mix(0.13, 0.20, uNight));
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
      float vib = (1.0 - sat) * mix(0.10, 0.16, uNight);
      col = mix(vec3(luma), col, 1.0 + vib);

      // Subtle cool-shadow / warm-highlight split-tone
      vec3 shadowTint = mix(vec3(0.97, 0.99, 1.03), vec3(0.92, 0.96, 1.08), uNight);
      vec3 highTint = mix(vec3(1.03, 1.00, 0.96), vec3(1.04, 0.98, 1.02), uNight);
      col *= mix(shadowTint, highTint, smoothstep(0.15, 0.85, luma));

      // Crisp faint radial speed lines near outer edges during top speed & nitro
      float lineAmt = clamp(max(uSpeed - 0.74, 0.0) * 1.35 + uBoost * 0.50, 0.0, 0.55);
      if (lineAmt > 0.01 && r > 0.36) {
        float ang = atan(p.y, p.x);
        float spoke = fract(sin(floor(ang * 44.0) * 127.1 + floor(uTime * 18.0) * 19.7) * 43758.5453);
        float mask = smoothstep(0.36, 0.72, r) * smoothstep(0.84, 0.98, spoke);
        vec3 lineCol = mix(vec3(0.92, 0.96, 1.0), vec3(0.55, 0.88, 1.0), uBoost);
        col = mix(col, lineCol, mask * lineAmt * 0.32);
      }

      // Soft cinematic vignette with tiny subtle kick-beat pulse
      float vig = smoothstep(0.94, 0.22, r * (1.06 + uBoost * 0.09 + uBeat * 0.022));
      col *= mix(1.0 - mix(0.24, 0.32, uNight) - uBoost * 0.05, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpCol = new THREE.Color();
const _aiInput: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  nitro: false,
};
const _combinedInput: InputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
  nitro: false,
};

export class DriftGameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly isTouchDevice: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private composerRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private baseBloomStrength = 0.24;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly showStripLight: THREE.RectAreaLight | null = null;
  private readonly showAccentLight: THREE.RectAreaLight | null = null;
  private readonly headPointLight: THREE.PointLight;
  private readonly tailPointLight: THREE.PointLight;
  private readonly sunDir = new THREE.Vector3(0.5, 0.5, -0.5);
  private readonly effects: DriftEffects;
  private readonly audio: DriftAudio;

  private trackConfig: TrackConfig;
  private spline!: TrackSpline;
  private builtTrack: BuiltTrack | null = null;

  private carId: CarId;
  private paintId: string;
  private tuning: CarTuning;
  private upgrades: CarUpgrades = createEmptyUpgrades();
  private playerPerf: ComputedCarPerf;
  private cheats: CheatState = createDefaultCheats();
  private cheatsUsedThisRun = false;
  private mode: GameMode;
  private cameraMode: CameraMode;
  private muted: boolean;
  private autoThrottle: boolean;
  private graphicsQuality: GraphicsQuality;
  private phase: GamePhase = 'menu';

  private player!: CarEntity;
  private rivals: CarEntity[] = [];
  private allCars: CarEntity[] = [];

  private readonly keyInput: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };
  private readonly touchInput: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  };
  private touchSteerAxis: number | null = null;

  private frameId = 0;
  private resizeTimer = 0;
  private disposed = false;
  private lastNow = 0;
  private elapsed = 0;
  private hudAccum = 0;
  private countdownTimer = 0;
  private lastCountdownBeep = 4;
  private raceTime = 0;
  private shakeIntensity = 0;
  private camHeading = 0;
  private camRoll = 0;
  private camLatOffset = 0;
  private camLookCur = new THREE.Vector3();
  private shadowHalfSize = 30;
  private viewWidth = 1280;
  private viewHeight = 720;
  private menuDragYaw = 0;
  private menuDragVel = 0;
  private menuDragPitch = 0;
  private menuDragPitchVel = 0;
  private menuDragPointerId: number | null = null;
  private menuDragLastX = 0;
  private menuDragLastY = 0;
  private prevThrottle = false;
  private prevBackfire = 0;
  private callout: DriftCallout | null = null;
  private calloutTimer = 0;
  private calloutSeq = 1;
  private isNewBestScore = false;
  private isNewBestTime = false;
  private finishRank: DriftRank = 'C';
  private lastReward: RaceRewardSummary | null = null;
  private clipFlashTimers = new Map<number, number>();
  private reducedMotion = false;
  private smoothBoost = 0;
  private smoothSpeed = 0;
  private unlockedOnce = false;

  constructor(
    container: HTMLElement,
    initial: {
      trackId: TrackId;
      carId: CarId;
      paintId: string;
      tuning: CarTuning;
      upgrades: CarUpgrades;
      mode: GameMode;
      cameraMode: CameraMode;
      muted: boolean;
      autoThrottle: boolean;
      musicEnabled: boolean;
      musicTrackId: MusicTrackId;
      graphicsQuality: GraphicsQuality;
    },
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.trackConfig = getTrackConfig(initial.trackId);
    this.carId = initial.carId;
    this.paintId = initial.paintId;
    this.tuning = { ...initial.tuning };
    this.upgrades = { ...initial.upgrades };
    this.playerPerf = computeUpgradedCar(getCarSpec(initial.carId), this.upgrades);
    this.mode = initial.mode;
    this.cameraMode = initial.cameraMode;
    this.muted = initial.muted;
    this.autoThrottle = initial.autoThrottle;
    this.graphicsQuality = initial.graphicsQuality;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isTouchDevice =
      (window.matchMedia?.('(pointer: coarse)').matches ?? false) || (navigator.maxTouchPoints ?? 0) > 0;
    this.audio = new DriftAudio(initial.muted, initial.musicEnabled, initial.musicTrackId);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.viewWidth = w;
    this.viewHeight = h;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.getTargetDpr());
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.16, 1200);

    // 3-point outdoor lighting rig (per-track PMREM env map is baked in loadTrack)
    this.hemiLight = new THREE.HemisphereLight('#9CC0DF', '#4A4336', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFD6A1', 2.3);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowRes = this.isTouchDevice ? 1536 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    const sd = this.shadowHalfSize;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 150;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.028;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight('#9CC4E8', 0.55);
    this.scene.add(this.rimLight);

    // Dual showroom softbox strips for crisp glossy reflection bands in the garage (GPU only)
    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      this.showStripLight = new THREE.RectAreaLight('#FFFFFF', 0, 7.6, 1.15);
      this.scene.add(this.showStripLight);
      this.showAccentLight = new THREE.RectAreaLight('#38BDF8', 0, 5.4, 0.85);
      this.scene.add(this.showAccentLight);
    }

    // Dynamic player night lights (real specular illumination on guardrails, curbs & rivals)
    this.headPointLight = new THREE.PointLight('#E0F2FE', 0, 22, 1.6);
    this.tailPointLight = new THREE.PointLight('#FF2B24', 0, 10, 1.8);
    this.scene.add(this.headPointLight, this.tailPointLight);

    // HDR HalfFloat post-processing pipeline (RenderPass -> half-res UnrealBloom -> OutputPass -> CinematicGrade)
    if (!this.isSoftwareGl) {
      const dpr = this.renderer.getPixelRatio();
      this.composerRT = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(w * dpr)),
        Math.max(1, Math.floor(h * dpr)),
        { type: THREE.HalfFloatType, samples: this.isTouchDevice ? 0 : 4 },
      );
      this.composer = new EffectComposer(this.renderer, this.composerRT);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr))),
        0.24,
        0.42,
        0.96,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.gradePass = new ShaderPass(CinematicGradeShader);
      this.composer.addPass(this.gradePass);
    }

    this.effects = new DriftEffects();
    this.scene.add(this.effects.group);

    this.loadTrack(this.trackConfig.id);
    this.rebuildCars();
    this.enterMenuPose(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();

    this.lastNow = performance.now();
    this.tick();
  }

  private getTargetDpr(): number {
    if (this.isSoftwareGl) return 1;
    const maxDpr =
      this.graphicsQuality === 'ultra' ? (this.isTouchDevice ? 1.5 : 2) : this.isTouchDevice ? 1.25 : 1.5;
    return Math.min(window.devicePixelRatio || 1, maxDpr);
  }

  private handleFirstGesture = (): void => {
    if (this.unlockedOnce) return;
    this.unlockedOnce = true;
    this.audio.unlock();
    window.removeEventListener('pointerdown', this.handleFirstGesture);
  };

  private bindEvents(): void {
    window.addEventListener('pointerdown', this.handleFirstGesture, { passive: true });
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
    dom.addEventListener('pointerdown', this.handleCanvasPointerDown);
    dom.addEventListener('pointermove', this.handleCanvasPointerMove);
    dom.addEventListener('pointerup', this.handleCanvasPointerUp);
    dom.addEventListener('pointercancel', this.handleCanvasPointerUp);
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.phase === 'menu' && this.menuDragPointerId === null) {
      this.menuDragPointerId = e.pointerId;
      this.menuDragLastX = e.clientX;
      this.menuDragLastY = e.clientY;
      this.menuDragVel = 0;
      this.menuDragPitchVel = 0;
    }
  };

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (this.phase === 'menu' && e.pointerId === this.menuDragPointerId) {
      const dx = e.clientX - this.menuDragLastX;
      const dy = e.clientY - this.menuDragLastY;
      this.menuDragLastX = e.clientX;
      this.menuDragLastY = e.clientY;
      this.menuDragYaw -= dx * 0.0085;
      this.menuDragVel = -dx * 0.35;
      this.menuDragPitch = THREE.MathUtils.clamp(this.menuDragPitch + dy * 0.0042, -0.18, 0.42);
      this.menuDragPitchVel = dy * 0.16;
    }
  };

  private handleCanvasPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.menuDragPointerId) {
      this.menuDragPointerId = null;
    }
  };

  private handleOrientationChange = (): void => {
    this.handleResize();
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(this.handleResize, 160);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAllInputs();
      if (this.phase === 'racing') this.togglePause();
      this.audio.setSuspended(true);
    } else {
      this.audio.setSuspended(false);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onContextError();
  };

  private handleContextRestored = (): void => {
    this.handleResize();
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.viewWidth = w;
    this.viewHeight = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = this.getTargetDpr();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    if (this.phase === 'menu') {
      this.updateMenuCamera(0.016, true);
    }
  };

  private handleBlur = (): void => {
    this.clearAllInputs();
    if (this.phase === 'racing' && !this.isTouchDevice) {
      this.togglePause();
    }
  };

  private clearAllInputs(): void {
    this.keyInput.throttle = false;
    this.keyInput.brake = false;
    this.keyInput.left = false;
    this.keyInput.right = false;
    this.keyInput.handbrake = false;
    this.keyInput.nitro = false;
    this.touchInput.throttle = false;
    this.touchInput.brake = false;
    this.touchInput.left = false;
    this.touchInput.right = false;
    this.touchInput.handbrake = false;
    this.touchInput.nitro = false;
    this.touchSteerAxis = null;
  }

  private clearKeyInput(): void {
    this.clearAllInputs();
  }

  private vibrate(ms: number): void {
    if (this.muted || !this.isTouchDevice) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore vibration errors on unsupported browsers
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return;
    }
    this.audio.unlock();
    const code = e.code;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) &&
      (this.phase === 'racing' || this.phase === 'countdown')
    ) {
      e.preventDefault();
    }
    if (code === 'KeyW' || code === 'ArrowUp') this.keyInput.throttle = true;
    if (code === 'KeyS' || code === 'ArrowDown') this.keyInput.brake = true;
    if (code === 'KeyA' || code === 'ArrowLeft') this.keyInput.left = true;
    if (code === 'KeyD' || code === 'ArrowRight') this.keyInput.right = true;
    if (code === 'Space') this.keyInput.handbrake = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.keyInput.nitro = true;

    if (!e.repeat) {
      if ((code === 'Escape' || code === 'KeyP') && (this.phase === 'racing' || this.phase === 'paused')) {
        this.togglePause();
      } else if (code === 'KeyC' && this.phase !== 'menu') {
        const next: CameraMode =
          this.cameraMode === 'chase' ? 'hood' : this.cameraMode === 'hood' ? 'elevated' : 'chase';
        this.setCameraMode(next);
      } else if (code === 'KeyR' && this.phase === 'racing') {
        this.respawnPlayer();
      } else if (code === 'KeyM') {
        this.setMuted(!this.muted);
      } else if (code === 'Enter' && this.phase === 'menu') {
        this.startRace();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') this.keyInput.throttle = false;
    if (code === 'KeyS' || code === 'ArrowDown') this.keyInput.brake = false;
    if (code === 'KeyA' || code === 'ArrowLeft') this.keyInput.left = false;
    if (code === 'KeyD' || code === 'ArrowRight') this.keyInput.right = false;
    if (code === 'Space') this.keyInput.handbrake = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') this.keyInput.nitro = false;
  };

  private loadTrack(trackId: TrackId): void {
    if (this.builtTrack) {
      this.scene.remove(this.builtTrack.group);
      this.builtTrack.dispose();
      this.builtTrack = null;
    }
    this.trackConfig = getTrackConfig(trackId);
    this.spline = new TrackSpline(this.trackConfig, 380);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.builtTrack = buildTrackWorld(this.spline, maxAniso);
    this.scene.add(this.builtTrack.group);
    this.clipFlashTimers.clear();

    const t = this.trackConfig.theme;
    const isNight = Boolean(t.isNight);
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.envRT = bakeTrackEnvironment(this.renderer, t);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = isNight ? 1.15 : 0.96;
    this.renderer.toneMappingExposure = isNight ? 1.2 : 1.08;

    this.scene.background = new THREE.Color(t.fogColor);
    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);
    this.sunDir.set(...t.sunDirection).normalize();
    this.sunLight.color.set(t.sunColor);
    this.sunLight.intensity = t.sunIntensity;
    this.hemiLight.color.set(t.hemiSky);
    this.hemiLight.groundColor.set(t.hemiGround);
    this.hemiLight.intensity = t.hemiIntensity;
    this.rimLight.color.set(t.rimColor);
    this.rimLight.intensity = t.rimIntensity;
    _tmpVec.copy(this.sunDir).multiplyScalar(-80).add(THREE.Object3D.DEFAULT_UP.clone().multiplyScalar(35));
    this.rimLight.position.copy(_tmpVec);

    for (const c of this.allCars) {
      c.rig.setNightMode(isNight);
    }

    this.baseBloomStrength = isNight ? 0.54 : 0.24;
    if (this.bloomPass) {
      this.bloomPass.strength = this.baseBloomStrength;
      this.bloomPass.radius = isNight ? 0.5 : 0.42;
      this.bloomPass.threshold = isNight ? 0.78 : 0.96;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uNight.value = isNight ? 1.0 : 0.0;
    }

    this.effects.setThemeColors(t.shoulderColor, t.fogColor, {
      isNight,
      isWet: Boolean(t.wetAsphalt),
      terrainKind: t.terrainKind,
    });
    this.effects.clear();

    this.callbacks.onTrackLoaded({
      minimapPath: this.spline.minimapPath,
      track: this.trackConfig,
    });
  }

  private updateShadowFrustum(halfSize: number): void {
    if (Math.abs(halfSize - this.shadowHalfSize) < 0.01) return;
    this.shadowHalfSize = halfSize;
    this.sunLight.shadow.camera.left = -halfSize;
    this.sunLight.shadow.camera.right = halfSize;
    this.sunLight.shadow.camera.top = halfSize;
    this.sunLight.shadow.camera.bottom = -halfSize;
    this.sunLight.shadow.camera.updateProjectionMatrix();
  }

  private rebuildCars(): void {
    for (const c of this.allCars) {
      this.scene.remove(c.rig.root);
      c.rig.dispose();
    }
    this.rivals = [];
    this.allCars = [];

    const isNight = Boolean(this.trackConfig.theme.isNight);
    const playerSpec = getCarSpec(this.carId);
    this.playerPerf = computeUpgradedCar(playerSpec, this.upgrades);
    const playerPaint = getPaintFinish(this.paintId);
    const playerRig = buildCarRig(playerSpec, playerPaint, this.tuning);
    playerRig.setNightMode(isNight);
    playerRig.setRideDrop(this.playerPerf.rideDrop);
    this.player = createCarEntity({
      id: 'player',
      name: 'Вы',
      isPlayer: true,
      spec: playerSpec,
      perf: this.playerPerf,
      color: playerPaint.hex,
      rig: playerRig,
    });
    this.scene.add(playerRig.root);
    this.allCars.push(this.player);

    // 3 rival cars using 3 distinct models & distinct colors from the 6-car roster
    const otherSpecs = CAR_SPECS.filter((s) => s.id !== this.carId).slice(0, 3);
    const usedPaints = new Set<string>([this.paintId]);
    const fallbackPaintIds = PAINT_FINISHES.map((p) => p.id);

    otherSpecs.forEach((spec, idx) => {
      let pid = spec.defaultPaintId;
      if (usedPaints.has(pid)) {
        pid = fallbackPaintIds.find((p) => !usedPaints.has(p)) ?? fallbackPaintIds[0];
      }
      usedPaints.add(pid);
      const paint = getPaintFinish(pid);
      const rig = buildCarRig(spec, paint, {
        rimStyle: spec.defaultRimStyle,
        rimColorId: spec.defaultRimColorId,
        spoilerStyle: 'stock',
        underglowId: 'none',
      });
      rig.setNightMode(isNight);
      const rival = createCarEntity({
        id: `rival-${idx}`,
        name: RIVAL_NAMES[idx],
        isPlayer: false,
        spec,
        color: paint.hex,
        rig,
        aiIndex: idx,
      });
      this.scene.add(rig.root);
      this.rivals.push(rival);
      this.allCars.push(rival);
    });
  }

  private updateSunFollow(x: number, z: number): void {
    this.sunLight.target.position.set(x, 0, z);
    this.sunLight.position.set(
      x + this.sunDir.x * 72,
      Math.max(22, this.sunDir.y * 72),
      z + this.sunDir.z * 72,
    );
  }

  private setStartLamps(litRed: number, green: boolean): void {
    if (!this.builtTrack) return;
    this.builtTrack.startLampMaterials.forEach((mat, idx) => {
      if (green) {
        mat.color.set('#22C55E');
        mat.emissive.set('#22C55E');
        mat.emissiveIntensity = 2.6;
      } else if (idx < litRed) {
        mat.color.set('#EF4444');
        mat.emissive.set('#EF4444');
        mat.emissiveIntensity = 2.4;
      } else {
        mat.color.set('#2B2F36');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    });
  }

  private enterMenuPose(snapCamera: boolean): void {
    this.phase = 'menu';
    this.callout = null;
    this.calloutTimer = 0;
    this.effects.clear();
    this.setStartLamps(0, false);

    // Park player car just past the start/finish gantry so the front-3/4 camera frames the banner behind it
    const showS = 13;
    placeCarOnTrack(this.player, this.spline, showS, 0.0);
    this.player.heading -= 0.24;
    this.player.rig.root.rotation.y = this.player.heading;
    this.player.rig.updateVisuals({
      steerVisual: 0.36,
      wheelSpin: 0,
      roll: 0,
      pitch: 0,
      braking: false,
      drifting: false,
      boosting: false,
      backfire: 0,
      time: 0,
    });

    for (const r of this.rivals) {
      r.rig.root.visible = false;
    }

    this.updateShadowFrustum(9);
    this.updateSunFollow(this.player.x, this.player.z);
    if (this.showStripLight || this.showAccentLight) {
      const fx = -Math.sin(this.player.heading);
      const fz = -Math.cos(this.player.heading);
      const rx = Math.cos(this.player.heading);
      const rz = -Math.sin(this.player.heading);
      const isNight = Boolean(this.trackConfig.theme.isNight);
      if (this.showStripLight) {
        this.showStripLight.color.set(isNight ? '#DCEEFF' : '#FFFFFF');
        this.showStripLight.intensity = isNight ? 4.4 : 2.6;
        this.showStripLight.position.set(
          this.player.x + fx * 1.4 - rx * 1.8,
          4.35,
          this.player.z + fz * 1.4 - rz * 1.8,
        );
        this.showStripLight.lookAt(this.player.x, 0.72, this.player.z);
      }
      if (this.showAccentLight) {
        this.showAccentLight.color.set(isNight ? '#38BDF8' : '#FFD29D');
        this.showAccentLight.intensity = isNight ? 3.4 : 1.9;
        this.showAccentLight.position.set(
          this.player.x + fx * 0.4 + rx * 3.1,
          1.45,
          this.player.z + fz * 0.4 + rz * 3.1,
        );
        this.showAccentLight.lookAt(this.player.x, 0.65, this.player.z);
      }
    }
    this.updatePlayerDynamicLights();
    if (snapCamera) {
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.updateMenuCamera(1, true);
    }
    this.emitHud();
  }

  private positionStartingGrid(): void {
    const L = this.spline.totalLength;
    this.effects.clear();
    this.callout = null;
    this.calloutTimer = 0;
    this.isNewBestScore = false;
    this.isNewBestTime = false;
    this.raceTime = 0;

    if (this.showStripLight) this.showStripLight.intensity = 0;
    if (this.showAccentLight) this.showAccentLight.intensity = 0;
    this.updateShadowFrustum(30);

    if (this.mode === 'race') {
      // 2×2 staggered motorsport grid behind start line (player starts P4 for exciting overtakes)
      resetCarRaceState(this.rivals[0], this.spline, L - 9, -3.1);
      resetCarRaceState(this.rivals[1], this.spline, L - 14, 3.1);
      resetCarRaceState(this.rivals[2], this.spline, L - 19, -3.1);
      resetCarRaceState(this.player, this.spline, L - 24, 3.1);
      for (const r of this.rivals) r.rig.root.visible = true;
    } else {
      resetCarRaceState(this.player, this.spline, L - 12, 0);
      for (const r of this.rivals) {
        r.rig.root.visible = false;
      }
    }

    this.camHeading = this.player.heading;
    this.camRoll = 0;
    this.camLatOffset = 0;
    this.updateSunFollow(this.player.x, this.player.z);
    this.camera.fov = this.cameraMode === 'elevated' ? 50 : this.cameraMode === 'hood' ? 66 : 58;
    this.camera.updateProjectionMatrix();
    this.updateRaceCamera(0.016, true);
  }

  private pushCallout(text: string, tone: DriftCallout['tone'], subtext?: string): void {
    this.callout = { id: this.calloutSeq++, text, subtext, tone };
    this.calloutTimer = 1.45;
  }

  private computeRank(score: number): DriftRank {
    const th = this.trackConfig.rankThresholds;
    // Scale slightly when playing 3-lap race vs 2-lap drift
    const mult = this.mode === 'race' ? 1.15 : 1.0;
    if (score >= th.S * mult) return 'S';
    if (score >= th.A * mult) return 'A';
    if (score >= th.B * mult) return 'B';
    return 'C';
  }

  private activeCars(): CarEntity[] {
    return this.mode === 'race' ? this.allCars : [this.player];
  }

  private resolveCarCollisions(): void {
    const cars = this.activeCars();
    const minDist = 2.65;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0001 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          const overlap = (minDist - d) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const sep = rvx * nx + rvz * nz;
          if (sep < 0) {
            const impulse = -sep * 0.62;
            a.vx -= nx * impulse;
            a.vz -= nz * impulse;
            b.vx += nx * impulse;
            b.vz += nz * impulse;
            if (Math.abs(sep) > 3.5) {
              this.effects.spawnSparks((a.x + b.x) * 0.5, 0.55, (a.z + b.z) * 0.5, nx, nz, 6);
              if (a.isPlayer || b.isPlayer) {
                this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
                this.audio.playCrash(Math.min(0.8, Math.abs(sep) / 14));
              }
            }
          }
        }
      }
    }
  }

  private emitCarTireEffects(car: CarEntity, dt: number): void {
    const fx = -Math.sin(car.heading);
    const fz = -Math.cos(car.heading);
    const rx = Math.cos(car.heading);
    const rz = -Math.sin(car.heading);
    const rearOffset = 1.3;
    const halfTrack = 0.92;

    const rlx = car.x - fx * rearOffset - rx * halfTrack;
    const rlz = car.z - fz * rearOffset - rz * halfTrack;
    const rrx = car.x - fx * rearOffset + rx * halfTrack;
    const rrz = car.z - fz * rearOffset + rz * halfTrack;

    const slipDeg = THREE.MathUtils.radToDeg(Math.abs(car.slipAngle));
    const leaveMarks = car.speed > 10 && (slipDeg > 11 || (car.braking && car.driftFactor > 0.35));

    if (leaveMarks) {
      this.effects.addSkidPoint(`${car.id}-L`, rlx, rlz, rx, rz, car.onShoulder);
      this.effects.addSkidPoint(`${car.id}-R`, rrx, rrz, rx, rz, car.onShoulder);

      const intensity = THREE.MathUtils.clamp((slipDeg - 10) / 36, 0.2, 1.0);
      const rate = car.isPlayer ? 28 + intensity * 26 : 14 + intensity * 12;
      let smokeTint: number | undefined;
      if (car.isPlayer && this.trackConfig.theme.isNight) {
        const ugHex = getUnderglow(this.tuning.underglowId).hex;
        if (ugHex) smokeTint = _tmpCol.set(ugHex).getHex();
        else if (car.braking) smokeTint = 0xff3b30;
      }
      car.smokeAccum += rate * dt;
      while (car.smokeAccum >= 1) {
        car.smokeAccum -= 1;
        this.effects.spawnSmoke(rlx, rlz, car.vx, car.vz, intensity, car.onShoulder, smokeTint);
        this.effects.spawnSmoke(rrx, rrz, car.vx, car.vz, intensity, car.onShoulder, smokeTint);
      }
    } else {
      this.effects.breakSkid(`${car.id}-L`);
      this.effects.breakSkid(`${car.id}-R`);
      car.smokeAccum = 0;
    }
  }

  private updatePlayerDynamicLights(): void {
    const isNight = Boolean(this.trackConfig.theme.isNight);
    if (!isNight || !this.player) {
      this.headPointLight.intensity = 0;
      this.tailPointLight.intensity = 0;
      return;
    }
    const p = this.player;
    const fx = -Math.sin(p.heading);
    const fz = -Math.cos(p.heading);
    this.headPointLight.position.set(p.x + fx * 2.9, 0.88, p.z + fz * 2.9);
    this.headPointLight.color.set(p.spec.bodyStyle === 'ae86' ? '#FFE2B0' : '#DCEEFF');
    this.headPointLight.intensity = this.phase === 'menu' ? 7.5 : 11.5;

    this.tailPointLight.position.set(p.x - fx * 1.65, 0.62, p.z - fz * 1.65);
    const ugHex = getUnderglow(this.tuning.underglowId).hex;
    if (p.braking || !ugHex) {
      this.tailPointLight.color.set('#FF261E');
    } else {
      this.tailPointLight.color.set('#FF261E').lerp(_tmpCol.set(ugHex), p.isDrifting ? 0.42 : 0.62);
    }
    this.tailPointLight.intensity = p.braking ? 9.5 : p.isDrifting ? 6.8 : 4.2;
  }

  private updatePostUniforms(dt: number, speedRatio: number, boosting: boolean): void {
    this.smoothSpeed = THREE.MathUtils.damp(this.smoothSpeed, speedRatio, 6.5, dt);
    this.smoothBoost = THREE.MathUtils.damp(this.smoothBoost, boosting ? 1 : 0, 8.0, dt);
    const beat = this.reducedMotion ? 0 : this.audio.getBeatPulse();
    if (this.bloomPass) {
      this.bloomPass.strength = this.baseBloomStrength + this.smoothBoost * 0.16 + beat * 0.055;
    }
    if (this.gradePass) {
      const u = this.gradePass.uniforms;
      u.uSpeed.value = this.reducedMotion ? 0 : this.smoothSpeed;
      u.uBoost.value = this.reducedMotion ? 0 : this.smoothBoost;
      u.uBeat.value = beat;
      u.uTime.value = this.elapsed;
    }
  }

  private getPortraitFactor(): number {
    const aspect = this.viewWidth / Math.max(1, this.viewHeight);
    return THREE.MathUtils.clamp((1.05 - aspect) / 0.58, 0, 1);
  }

  private updateMenuCamera(dt: number, snap = false): void {
    if (this.menuDragPointerId === null) {
      const decay = Math.exp(-5.0 * dt);
      this.menuDragYaw += this.menuDragVel * dt;
      this.menuDragVel *= decay;
      this.menuDragPitch = THREE.MathUtils.clamp(
        this.menuDragPitch + this.menuDragPitchVel * dt,
        -0.18,
        0.42,
      );
      this.menuDragPitchVel *= decay;
    }
    const portrait = this.getPortraitFactor();
    const isShortLandscape = this.viewHeight < 490 && this.viewWidth > this.viewHeight;
    const idleSway = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.22) * 0.26;
    const angle = this.player.heading + Math.PI - 0.4 + idleSway + this.menuDragYaw;
    const dist = THREE.MathUtils.lerp(isShortLandscape ? 6.5 : 5.9, 8.9, portrait);
    const baseHeight = THREE.MathUtils.lerp(isShortLandscape ? 1.5 : 1.56, 2.08, portrait);
    const height = THREE.MathUtils.clamp(baseHeight + this.menuDragPitch * dist * 0.72, 0.72, 4.6);

    _camTarget.set(
      this.player.x + Math.sin(angle) * dist,
      height,
      this.player.z + Math.cos(angle) * dist,
    );
    // Keep hero car centered in the unobstructed upper-middle band above the dock
    const lookY = THREE.MathUtils.lerp(isShortLandscape ? 0.56 : 0.5, -0.08, portrait);
    _camLook.set(this.player.x, lookY, this.player.z + 0.15);

    const targetFov = THREE.MathUtils.lerp(42, 49, portrait);
    if (Math.abs(targetFov - this.camera.fov) > 0.05) {
      this.camera.fov = snap ? targetFov : THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    if (snap) {
      this.camera.position.copy(_camTarget);
      this.camLookCur.copy(_camLook);
    } else {
      const k = 1 - Math.exp(-5.2 * dt);
      this.camera.position.lerp(_camTarget, k);
      this.camLookCur.lerp(_camLook, k);
    }
    this.camera.lookAt(this.camLookCur);
  }

  private updateRaceCamera(dt: number, snap = false): void {
    const p = this.player;
    const aspect = this.viewWidth / Math.max(1, this.viewHeight);
    const portrait = this.getPortraitFactor();
    const isShortLandscape = this.viewHeight < 490 && this.viewWidth > this.viewHeight;

    // Immersive first-person hood camera
    if (this.cameraMode === 'hood') {
      const fx = -Math.sin(p.heading);
      const fz = -Math.cos(p.heading);
      const off = p.rig.hoodCamOffset;
      // Car forward is -Z in local space; world point for (0, off.y, off.z) is (p.x - fx * off.z, off.y, p.z - fz * off.z)
      _camTarget.set(p.x - fx * off.z, off.y + p.pitch * 0.55, p.z - fz * off.z);
      _camLook.set(p.x + fx * 38, off.y - 0.52 - p.pitch * 3.2, p.z + fz * 38);
      this.camera.position.copy(_camTarget);
      this.camLookCur.copy(_camLook);
      this.camHeading = p.heading;

      const boostShake = p.isBoosting ? 0.018 : 0;
      const totalShake = this.reducedMotion ? 0 : this.shakeIntensity * 0.34 + boostShake;
      if (totalShake > 0.001) {
        this.camera.position.x += (Math.random() - 0.5) * totalShake;
        this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.6;
      }
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);

      let baseFov = 66;
      if (aspect < 1.05) {
        const desiredHFovRad = THREE.MathUtils.degToRad(74);
        const derivedVFov = THREE.MathUtils.radToDeg(
          2 * Math.atan(Math.tan(desiredHFovRad / 2) / Math.max(aspect, 0.42)),
        );
        baseFov = THREE.MathUtils.clamp(derivedVFov, 64, 90);
      }
      const targetFov = baseFov + (p.speed / 58) * 8.5 + (p.isBoosting ? 8.0 : 0);
      const nextFov = snap ? targetFov : THREE.MathUtils.damp(this.camera.fov, targetFov, 7.5, dt);
      if (Math.abs(nextFov - this.camera.fov) > 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.lookAt(this.camLookCur);
      const targetRoll = this.reducedMotion ? 0 : p.roll * 0.45;
      this.camRoll = snap ? targetRoll : THREE.MathUtils.damp(this.camRoll, targetRoll, 9, dt);
      if (Math.abs(this.camRoll) > 0.0004) this.camera.rotateZ(this.camRoll);
      return;
    }

    const velHeading = p.speed > 5 ? Math.atan2(-p.vx, -p.vz) : p.heading;
    // Blend velocity heading & car nose so during deep drifts we see both car profile and corner exit
    const diff = Math.atan2(Math.sin(velHeading - p.heading), Math.cos(velHeading - p.heading));
    const blendHeading = p.heading + diff * 0.56;

    if (snap) {
      this.camHeading = p.heading;
    } else {
      const hDiff = Math.atan2(Math.sin(blendHeading - this.camHeading), Math.cos(blendHeading - this.camHeading));
      this.camHeading += hDiff * (1 - Math.exp(-7.2 * dt));
    }

    const fx = -Math.sin(this.camHeading);
    const fz = -Math.cos(this.camHeading);
    const rx = -fz;
    const rz = fx;
    const isElevated = this.cameraMode === 'elevated';
    const baseDist = (isElevated ? 13.8 : 7.5) + portrait * (isElevated ? 3.2 : 2.1);
    const baseHeight = (isElevated ? 10.6 : isShortLandscape ? 2.9 : 3.15) + portrait * (isElevated ? 2.8 : 1.4);
    const speedExtra = THREE.MathUtils.clamp(p.speed / 60, 0, 1) * (isElevated ? 2.1 : 1.25);

    const speedFactor = THREE.MathUtils.clamp(p.speed / 22, 0, 1);
    const targetLat =
      isElevated || this.reducedMotion ? 0 : THREE.MathUtils.clamp(-diff * 1.15, -0.68, 0.68) * speedFactor;
    this.camLatOffset = snap ? 0 : THREE.MathUtils.damp(this.camLatOffset, targetLat, 5.5, dt);

    _camTarget.set(
      p.x - fx * (baseDist + speedExtra) + rx * this.camLatOffset,
      baseHeight + (p.isBoosting ? -0.18 : 0),
      p.z - fz * (baseDist + speedExtra) + rz * this.camLatOffset,
    );
    const lookAhead = (isElevated ? 6.6 : 5.4) + portrait * 1.8;
    // On portrait phones look slightly lower so the car rises clearly above the bottom thumb controls
    const lookY = isElevated ? 1.0 - portrait * 0.55 : 0.9 - portrait * 0.42;
    _camLook.set(p.x + fx * lookAhead, lookY, p.z + fz * lookAhead);

    if (snap) {
      this.camera.position.copy(_camTarget);
      this.camLookCur.copy(_camLook);
    } else {
      const posK = 1 - Math.exp(-10.5 * dt);
      const lookK = 1 - Math.exp(-13.0 * dt);
      this.camera.position.lerp(_camTarget, posK);
      this.camLookCur.lerp(_camLook, lookK);
    }

    // Subtle micro-shake on nitro & wall hits
    const boostShake = p.isBoosting ? 0.045 : 0;
    const totalShake = this.reducedMotion ? 0 : this.shakeIntensity + boostShake;
    if (totalShake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * totalShake * 0.75;
      this.camera.position.y += (Math.random() - 0.5) * totalShake * 0.48;
    }
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.9);

    // Dynamic FOV preserving wide horizontal corner visibility on narrow portrait phones
    let baseFov = isElevated ? 50 : 58;
    if (aspect < 1.05) {
      const desiredHFovRad = THREE.MathUtils.degToRad(isElevated ? 66 : 68);
      const derivedVFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(desiredHFovRad / 2) / Math.max(aspect, 0.42)));
      baseFov = THREE.MathUtils.clamp(derivedVFov, baseFov, isElevated ? 74 : 84);
    }
    const targetFov = baseFov + (p.speed / 58) * 6.5 + (p.isBoosting ? 7.0 : 0);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6.5, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.camLookCur);
    const targetRoll =
      isElevated || this.reducedMotion ? 0 : THREE.MathUtils.clamp(-diff * 0.085, -0.048, 0.048) * speedFactor;
    this.camRoll = snap ? 0 : THREE.MathUtils.damp(this.camRoll, targetRoll, 5.5, dt);
    if (Math.abs(this.camRoll) > 0.0004) this.camera.rotateZ(this.camRoll);
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;
    const isNight = Boolean(this.trackConfig.theme.isNight);
    const isWet = Boolean(this.trackConfig.theme.wetAsphalt);
    const pFx = -Math.sin(this.player.heading);
    const pFz = -Math.cos(this.player.heading);
    const glowHex = getUnderglow(this.tuning.underglowId).hex;
    const tailInt = this.player.braking ? 1.55 : this.player.isDrifting ? 1.15 : 0.65;

    if (this.phase !== 'paused') {
      this.builtTrack?.update?.(this.elapsed, {
        x: this.player.x,
        z: this.player.z,
        fx: pFx,
        fz: pFz,
        tailIntensity: tailInt,
        glowHex,
      });
    }

    // Fade active clipping zone flashes
    if (this.builtTrack && this.clipFlashTimers.size > 0) {
      for (const [id, rem] of this.clipFlashTimers.entries()) {
        const next = rem - dt;
        const mat = this.builtTrack.clippingMaterials.get(id);
        if (next <= 0) {
          this.clipFlashTimers.delete(id);
          if (mat) {
            mat.color.set('#FFFFFF');
            mat.opacity = 0.88;
          }
        } else {
          this.clipFlashTimers.set(id, next);
          if (mat) {
            mat.color.set('#86EFAC');
            mat.opacity = 0.96;
          }
        }
      }
    }

    if (this.calloutTimer > 0) {
      this.calloutTimer -= dt;
      if (this.calloutTimer <= 0) {
        this.callout = null;
        this.emitHud();
      }
    }

    if (this.phase === 'menu') {
      this.updateMenuCamera(dt);
      this.effects.update(dt, this.player.x, this.player.z);
      this.updatePlayerDynamicLights();
      this.updatePostUniforms(dt, 0, false);
      this.audio.setMusicIntensity(0.38);
      this.audio.updateContinuous({
        active: false,
        rpmRatio: 0.15,
        throttle: false,
        engineTone: 1,
        driftIntensity: 0,
        onShoulder: false,
        isWet,
        boosting: false,
      });
      return;
    }

    if (this.phase === 'paused') {
      this.audio.setMusicIntensity(0.05);
      this.audio.updateContinuous({
        active: false,
        rpmRatio: 0.15,
        throttle: false,
        engineTone: 1,
        driftIntensity: 0,
        onShoulder: false,
        isWet,
        boosting: false,
      });
      return;
    }

    const totalLaps = this.mode === 'race' ? this.trackConfig.lapsRace : this.trackConfig.lapsDrift;

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const num = Math.ceil(this.countdownTimer);
      if (num < this.lastCountdownBeep && num >= 1 && num <= 3) {
        this.lastCountdownBeep = num;
        this.setStartLamps(4 - num, false);
        this.audio.playCountdown(false);
        this.emitHud();
      }
      // Allow subtle revving sound while on the grid
      const rev = this.keyInput.throttle || this.touchInput.throttle;
      this.player.rpmRatio = THREE.MathUtils.damp(this.player.rpmRatio, rev ? 0.72 : 0.19, 8, dt);
      const steerPreview =
        this.keyInput.left || this.keyInput.right
          ? (this.keyInput.left ? 1 : 0) - (this.keyInput.right ? 1 : 0)
          : this.touchSteerAxis !== null
            ? this.touchSteerAxis
            : (this.touchInput.left ? 1 : 0) - (this.touchInput.right ? 1 : 0);
      this.player.rig.updateVisuals({
        steerVisual: steerPreview * 0.32,
        wheelSpin: 0,
        roll: 0,
        pitch: rev ? 0.015 : 0,
        braking: true,
        drifting: false,
        boosting: false,
        backfire: 0,
        time: this.elapsed,
      });
      this.effects.update(dt, this.player.x, this.player.z);
      this.updatePlayerDynamicLights();
      this.updatePostUniforms(dt, 0, false);
      this.audio.setMusicIntensity(0.78);
      this.audio.updateContinuous({
        active: true,
        rpmRatio: this.player.rpmRatio,
        speedRatio: 0,
        throttle: rev,
        engineTone: this.player.spec.engineTone,
        engineKind: this.player.spec.engineKind,
        isTurbo: this.playerPerf.isTurbo,
        driftIntensity: 0,
        onShoulder: false,
        isWet,
        boosting: false,
      });

      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.setStartLamps(3, true);
        this.audio.playCountdown(true);
        this.audio.triggerMusicDrop();
        this.pushCallout('СТАРТ!', 'bank');
        this.emitHud();
      }
      this.updateRaceCamera(dt);
      return;
    }

    if (this.phase === 'racing' || this.phase === 'finished') {
      const activeCheatCount = countActiveCheats(this.cheats);
      if (this.phase === 'racing' && activeCheatCount > 0) {
        this.cheatsUsedThisRun = true;
      }
      const simDt = this.phase === 'racing' && this.cheats.slowMotion ? dt * 0.55 : dt;

      if (this.phase === 'racing') {
        this.raceTime += simDt;
        // Dim start lights 2.5s after launch
        if (this.raceTime > 2.5 && this.raceTime < 2.7) {
          this.setStartLamps(0, false);
        }
      }

      const subSteps = simDt > 0.025 ? 2 : 1;
      const subDt = simDt / subSteps;

      for (let step = 0; step < subSteps; step++) {
        // Player input (or gentle AI coast after crossing finish)
        if (this.phase === 'finished') {
          _combinedInput.steerAxis = null;
          computeAiInput(this.player, this.spline, null, _combinedInput);
        } else {
          const braking = this.keyInput.brake || this.touchInput.brake;
          _combinedInput.brake = braking;
          _combinedInput.throttle =
            this.keyInput.throttle || this.touchInput.throttle || (this.autoThrottle && !braking);
          _combinedInput.left = this.keyInput.left || this.touchInput.left;
          _combinedInput.right = this.keyInput.right || this.touchInput.right;
          _combinedInput.handbrake = this.keyInput.handbrake || this.touchInput.handbrake;
          _combinedInput.nitro = this.keyInput.nitro || this.touchInput.nitro;
          _combinedInput.steerAxis =
            this.keyInput.left || this.keyInput.right ? null : this.touchSteerAxis;
        }

        const pEvents = stepCarPhysics(
          this.player,
          _combinedInput,
          this.spline,
          subDt,
          this.raceTime,
          totalLaps,
          this.phase === 'finished' ? 0.55 : 1.0,
          this.phase === 'racing' ? this.cheats : null,
        );
        this.handlePlayerEvents(pEvents, totalLaps);

        if (this.mode === 'race') {
          const frozen = this.phase === 'racing' && this.cheats.freezeRivals;
          for (const rival of this.rivals) {
            if (frozen) {
              const damp = Math.exp(-12 * subDt);
              rival.vx *= damp;
              rival.vz *= damp;
              rival.speed = Math.hypot(rival.vx, rival.vz);
              rival.vForward = 0;
              rival.vRight = 0;
              rival.isDrifting = false;
              rival.isBoosting = false;
              continue;
            }
            const { speedScale } = computeAiInput(
              rival,
              this.spline,
              this.player.totalProgress,
              _aiInput,
            );
            const rEvents = stepCarPhysics(
              rival,
              _aiInput,
              this.spline,
              subDt,
              this.raceTime,
              totalLaps,
              speedScale,
            );
            if (rEvents.wallImpact) {
              const wi = rEvents.wallImpact;
              this.effects.spawnSparks(wi.x, 0.5, wi.z, wi.nx, wi.nz, wi.hard ? 8 : 4);
            }
          }
        }
        this.resolveCarCollisions();
      }

      // Sync 3D car rigs and tire effects
      for (const car of this.activeCars()) {
        car.rig.root.position.set(car.x, 0, car.z);
        car.rig.root.rotation.y = car.heading;
        car.rig.updateVisuals({
          steerVisual: car.steerVisual,
          wheelSpin: car.wheelSpin,
          roll: car.roll,
          pitch: car.pitch,
          braking: car.braking,
          drifting: car.isDrifting,
          boosting: car.isBoosting,
          backfire: car.backfire,
          time: this.elapsed,
        });
        this.emitCarTireEffects(car, dt);
      }

      // Twin glowing taillight light-streak ribbons on nitro, braking, or fast night drifts
      const p = this.player;
      const wantTrails =
        this.phase === 'racing' &&
        (p.isBoosting || (isNight && p.speed > 18 && (p.braking || (p.isDrifting && p.speed > 26))));
      if (wantTrails) {
        const fx = -Math.sin(p.heading);
        const fz = -Math.cos(p.heading);
        const rx = Math.cos(p.heading);
        const rz = -Math.sin(p.heading);
        const off = p.rig.tailOffsets;
        const ty = off.y + Math.abs(p.roll) * 0.1;
        const trailCol = p.isBoosting ? 0xff4d28 : 0xff2218;
        const str = p.isBoosting ? 1.15 : p.braking ? 1.05 : 0.72;
        this.effects.pushTailTrail(
          'player-tailL',
          p.x - fx * off.z - rx * off.x,
          ty,
          p.z - fz * off.z - rz * off.x,
          trailCol,
          str,
        );
        this.effects.pushTailTrail(
          'player-tailR',
          p.x - fx * off.z + rx * off.x,
          ty,
          p.z - fz * off.z + rz * off.x,
          trailCol,
          str,
        );
      } else {
        this.effects.breakTailTrail('player-tailL');
        this.effects.breakTailTrail('player-tailR');
      }

      this.effects.update(dt, p.x, p.z);
      this.updateSunFollow(p.x, p.z);
      this.updatePlayerDynamicLights();
      this.updateRaceCamera(dt);

      const effMaxSpeed = this.playerPerf.physics.maxSpeed * Math.max(1, this.cheats.speedMultiplier);
      const speedRatio = THREE.MathUtils.clamp(p.speed / effMaxSpeed, 0, 1.2);
      this.updatePostUniforms(dt, speedRatio, p.isBoosting);

      const isTurbo = this.playerPerf.isTurbo;
      const popped = p.backfire > 0.55 && this.prevBackfire <= 0.55;
      if (this.phase === 'racing') {
        if (popped) {
          this.audio.playExhaustPop(p.isBoosting ? 0.9 : 0.78);
        }
        if (isTurbo) {
          const lifted = this.prevThrottle && !_combinedInput.throttle && p.rpmRatio > 0.68 && p.speed > 20;
          if (lifted || popped) {
            this.audio.playTurboFlutter(p.rpmRatio);
          }
        }
      }
      this.prevThrottle = _combinedInput.throttle;
      this.prevBackfire = p.backfire;

      this.audio.setMusicIntensity(
        this.phase === 'finished' ? 0.35 : 0.95 + (p.isBoosting ? 0.2 : 0) + (p.isDrifting ? 0.08 : 0),
      );
      const slipDeg = THREE.MathUtils.radToDeg(Math.abs(p.slipAngle));
      const driftInt = p.speed > 11 && slipDeg > 11 ? THREE.MathUtils.clamp((slipDeg - 10) / 34, 0, 1) : 0;
      this.audio.updateContinuous({
        active: this.phase === 'racing',
        rpmRatio: p.rpmRatio,
        speedRatio,
        throttle: _combinedInput.throttle,
        engineTone: p.spec.engineTone,
        engineKind: p.spec.engineKind,
        isTurbo,
        driftIntensity: driftInt,
        onShoulder: p.onShoulder,
        isWet,
        boosting: p.isBoosting,
      });
    }
  }

  private handlePlayerEvents(
    ev: ReturnType<typeof stepCarPhysics>,
    totalLaps: number,
  ): void {
    if (ev.wallImpact) {
      const wi = ev.wallImpact;
      this.effects.spawnSparks(wi.x, 0.52, wi.z, wi.nx, wi.nz, wi.hard ? 14 : 6);
      this.shakeIntensity = Math.max(this.shakeIntensity, wi.strength * 0.42);
      this.audio.playCrash(wi.strength);
      if (wi.hard) this.vibrate(22);
    }
    if (ev.comboLost) {
      this.pushCallout('Удар · серия сброшена', 'warn');
      this.emitHud();
    }
    if (ev.clipZoneHit !== null) {
      this.clipFlashTimers.set(ev.clipZoneHit, 0.9);
      this.audio.playClipping();
      this.vibrate(12);
      this.pushCallout('Клиппинг!', 'bonus', '+250 · множитель +1');
      this.emitHud();
    } else if (ev.transitioned) {
      this.audio.playTransition();
      this.vibrate(7);
      this.pushCallout('Перекладка!', 'bonus', '+140');
    }
    if (ev.bankedScore >= 250 && !ev.raceFinished) {
      this.audio.playBank(ev.bankedMultiplier);
      this.pushCallout(
        `+${ev.bankedScore.toLocaleString('ru-RU')}`,
        'bank',
        ev.bankedMultiplier > 1 ? `Серия ×${ev.bankedMultiplier}` : 'Засчитано',
      );
    }
    if (ev.lapCompleted) {
      this.pushCallout(`Круг ${this.player.lap} из ${totalLaps}`, 'bank');
      this.emitHud();
    }
    if (ev.raceFinished && this.phase === 'racing') {
      this.finishPlayerRace();
    }
  }

  private finishPlayerRace(): void {
    // Bank any trailing combo
    if (this.player.pendingDriftScore > 0) {
      const extra = Math.round(this.player.pendingDriftScore * this.player.driftMultiplier);
      this.player.totalDriftScore += extra;
      this.player.bestCombo = Math.max(this.player.bestCombo, extra);
      this.player.pendingDriftScore = 0;
      this.player.driftMultiplier = 1;
    }
    this.phase = 'finished';
    this.finishRank = this.computeRank(this.player.totalDriftScore);
    const active = this.activeCars();
    let position = 1;
    for (const c of active) {
      if (!c.isPlayer && c.totalProgress > this.player.totalProgress) position++;
    }
    const res = this.callbacks.onRaceComplete({
      trackId: this.trackConfig.id,
      mode: this.mode,
      carId: this.carId,
      driftScore: this.player.totalDriftScore,
      bestCombo: this.player.bestCombo,
      clipsHit: this.player.clipsHit,
      raceTime: this.player.finishTime || this.raceTime,
      position,
      rank: this.finishRank,
      cheated: this.cheatsUsedThisRun || countActiveCheats(this.cheats) > 0,
    });
    this.isNewBestScore = res.isNewBestScore;
    this.isNewBestTime = res.isNewBestTime;
    this.lastReward = res;
    this.audio.playFinish();
    this.emitHud();
  }

  private buildStandings(): StandingEntry[] {
    const totalLaps = this.mode === 'race' ? this.trackConfig.lapsRace : this.trackConfig.lapsDrift;
    const totalDist = totalLaps * this.spline.totalLength;
    const sorted = [...this.activeCars()].sort((a, b) => b.totalProgress - a.totalProgress);
    return sorted.map((c, idx) => {
      let estTime = c.finishTime;
      if (!c.finished) {
        const rem = Math.max(0, totalDist - Math.max(0, c.totalProgress));
        const avgSpd = Math.max(24, c.spec.physics.maxSpeed * c.aiSkill * 0.78);
        estTime = this.raceTime + rem / avgSpd;
      }
      return {
        id: c.id,
        name: c.name,
        carName: c.spec.shortName,
        color: c.color,
        isPlayer: c.isPlayer,
        position: idx + 1,
        finishTime: estTime,
        finished: c.finished,
        driftScore: c.totalDriftScore,
      };
    });
  }

  private emitHud(): void {
    const totalLaps = this.mode === 'race' ? this.trackConfig.lapsRace : this.trackConfig.lapsDrift;
    const standings = this.phase === 'finished' ? this.buildStandings() : [];
    const active = this.activeCars();
    let position = 1;
    for (const c of active) {
      if (!c.isPlayer && c.totalProgress > this.player.totalProgress) position++;
    }

    const minimapCars: MinimapCar[] = active.map((c) => {
      const m = this.spline.toMinimap(c.x, c.z);
      return {
        id: c.id,
        x: m.x,
        y: m.y,
        heading: c.heading,
        color: c.color,
        isPlayer: c.isPlayer,
      };
    });

    this.callbacks.onHud({
      phase: this.phase,
      mode: this.mode,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      speedKmh: Math.round(this.player.speed * SPEED_TO_KMH),
      gear: this.player.gear,
      rpmRatio: this.player.rpmRatio,
      nitro: this.player.nitro,
      isBoosting: this.player.isBoosting,
      lap: Math.min(totalLaps, this.player.lap),
      totalLaps,
      position,
      totalCars: active.length,
      raceTime: this.raceTime,
      totalDriftScore: this.player.totalDriftScore,
      pendingDriftScore: Math.round(this.player.pendingDriftScore),
      driftMultiplier: this.player.driftMultiplier,
      driftGraceRatio: THREE.MathUtils.clamp(this.player.driftGrace / DRIFT_GRACE_SECONDS, 0, 1),
      driftAngleDeg: Math.round(THREE.MathUtils.radToDeg(Math.abs(this.player.slipAngle))),
      isDrifting: this.player.isDrifting,
      bestCombo: this.player.bestCombo,
      clipsHit: this.player.clipsHit,
      wrongWay: this.player.wrongWayTimer > 0.9,
      cameraMode: this.cameraMode,
      callout: this.callout,
      minimapCars,
      standings,
      rank: this.phase === 'finished' ? this.finishRank : this.computeRank(this.player.totalDriftScore),
      isNewBestScore: this.isNewBestScore,
      isNewBestTime: this.isNewBestTime,
      lastReward: this.lastReward,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    if (!this.isSoftwareGl && this.graphicsQuality === 'ultra' && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.hudAccum += dt;
      if (this.hudAccum >= 0.036) {
        this.hudAccum = 0;
        this.emitHud();
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  // --- Public UI controls ---
  setTrack(trackId: TrackId): void {
    if (this.trackConfig.id === trackId) return;
    this.loadTrack(trackId);
    if (this.phase === 'menu') {
      this.enterMenuPose(true);
    } else {
      this.startRace();
    }
  }

  setCar(carId: CarId, paintId: string, tuning?: CarTuning, upgrades?: CarUpgrades): void {
    this.carId = carId;
    this.paintId = paintId;
    if (tuning) this.tuning = { ...tuning };
    if (upgrades) this.upgrades = { ...upgrades };
    this.rebuildCars();
    if (this.phase === 'menu') {
      this.enterMenuPose(false);
    } else {
      this.startRace();
    }
  }

  setUpgrades(upgrades: CarUpgrades, playSfx = false): void {
    this.upgrades = { ...upgrades };
    if (this.player) {
      this.playerPerf = computeUpgradedCar(this.player.spec, this.upgrades);
      this.player.perf = this.playerPerf;
      this.player.rig.setRideDrop(this.playerPerf.rideDrop);
    }
    if (playSfx) {
      this.audio.unlock();
      this.audio.playUpgrade();
    }
  }

  setCheats(cheats: CheatState): void {
    this.cheats = { ...cheats };
    if ((this.phase === 'racing' || this.phase === 'paused') && countActiveCheats(this.cheats) > 0) {
      this.cheatsUsedThisRun = true;
    }
    if (this.player && this.cheats.infiniteNitro) {
      this.player.nitro = 100;
    }
  }

  cheatBoostForward(distanceMeters = 150): void {
    if (this.phase !== 'racing' && this.phase !== 'paused') return;
    this.cheatsUsedThisRun = true;
    const p = this.player;
    const len = this.spline.totalLength;
    const prevFrac = p.s / len;
    const jump = Math.min(distanceMeters, len * 0.45);
    const nextS = (p.s + jump) % len;
    const nextFrac = nextS / len;
    const keepSpeed = Math.max(p.speed, this.playerPerf.physics.maxSpeed * 0.72);

    this.effects.breakSkid('player-L');
    this.effects.breakSkid('player-R');
    this.effects.breakTailTrail('player-tailL');
    this.effects.breakTailTrail('player-tailR');
    placeCarOnTrack(p, this.spline, nextS, 0);
    const fx = -Math.sin(p.heading);
    const fz = -Math.cos(p.heading);
    p.vx = fx * keepSpeed;
    p.vz = fz * keepSpeed;
    p.speed = keepSpeed;
    p.vForward = keepSpeed;

    // Advance passed checkpoints along the jumped segment without skipping lap 1 from the start grid
    const startedBehindLine = p.lap === 1 && p.checkpoint === 0 && prevFrac > 0.82;
    const wrapped = nextFrac < prevFrac;
    const crossed = (mark: number) =>
      wrapped ? prevFrac < mark || nextFrac >= mark : prevFrac < mark && nextFrac >= mark;

    if (startedBehindLine) {
      if (wrapped) {
        if (nextFrac >= 0.22) p.checkpoint = 1;
        if (nextFrac >= 0.45) p.checkpoint = 2;
        if (nextFrac >= 0.7) p.checkpoint = 3;
      }
    } else {
      if (p.checkpoint === 0 && crossed(0.22)) p.checkpoint = 1;
      if (p.checkpoint === 1 && crossed(0.45)) p.checkpoint = 2;
      if (p.checkpoint === 2 && crossed(0.7)) p.checkpoint = 3;
      if (wrapped && p.checkpoint >= 3) {
        const totalLaps = this.mode === 'race' ? this.trackConfig.lapsRace : this.trackConfig.lapsDrift;
        p.checkpoint = 0;
        p.hitClipsThisLap.clear();
        if (p.lap >= totalLaps) {
          p.finished = true;
          p.finishTime = Math.max(1, this.raceTime);
          p.totalProgress = totalLaps * len + (10000 - p.finishTime);
          this.finishPlayerRace();
          return;
        }
        p.lap += 1;
      }
    }
    p.totalProgress =
      p.lap === 1 && p.checkpoint === 0 && nextFrac > 0.82
        ? p.s - len
        : (p.lap - 1) * len + p.s;
    this.camHeading = p.heading;
    this.updateRaceCamera(0.016, true);
    this.pushCallout(`Рывок +${Math.round(jump)} м`, 'bonus');
    this.emitHud();
  }

  cheatAddDrift(points = 10000): void {
    if (this.phase !== 'racing' && this.phase !== 'paused') return;
    this.cheatsUsedThisRun = true;
    this.player.totalDriftScore += Math.round(points);
    this.player.bestCombo = Math.max(this.player.bestCombo, Math.round(points));
    this.pushCallout(`+${Math.round(points).toLocaleString('ru-RU')}`, 'bonus', 'Чит-бонус');
    this.emitHud();
  }

  cheatInstantWin(): void {
    if (this.phase !== 'racing' && this.phase !== 'paused') return;
    this.cheatsUsedThisRun = true;
    const totalLaps = this.mode === 'race' ? this.trackConfig.lapsRace : this.trackConfig.lapsDrift;
    const totalDist = totalLaps * this.spline.totalLength;
    const finishTime = Math.max(12, this.raceTime);
    this.player.lap = totalLaps;
    this.player.checkpoint = 3;
    this.player.finished = true;
    this.player.finishTime = finishTime;
    this.player.totalProgress = totalDist + (10000 - finishTime);
    for (let i = 0; i < this.rivals.length; i++) {
      const r = this.rivals[i];
      if (r.totalProgress >= this.player.totalProgress) {
        r.finishTime = finishTime + 1.8 + i * 1.4;
        r.totalProgress = totalDist + (10000 - r.finishTime);
      }
    }
    this.finishPlayerRace();
  }

  setPaint(paintId: string): void {
    this.paintId = paintId;
    const paint = getPaintFinish(paintId);
    this.player.color = paint.hex;
    this.player.rig.setPaint(paint);
  }

  setTuning(tuning: CarTuning): void {
    this.tuning = { ...tuning };
    this.player.rig.setTuning(this.tuning);
  }

  setMode(mode: GameMode): void {
    this.mode = mode;
    this.emitHud();
  }

  setCameraMode(mode: CameraMode): void {
    const prev = this.cameraMode;
    this.cameraMode = mode;
    if (
      (prev === 'hood' || mode === 'hood') &&
      (this.phase === 'racing' || this.phase === 'countdown')
    ) {
      this.updateRaceCamera(0.016, true);
    }
    if (this.phase === 'racing') {
      const label = mode === 'chase' ? 'Погоня' : mode === 'hood' ? 'Капот' : 'Обзор';
      this.pushCallout(`Камера · ${label}`, 'bank');
    }
    this.callbacks.onCameraChanged(mode);
    this.emitHud();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) this.audio.unlock();
    this.audio.setMuted(muted);
    this.callbacks.onMuteChanged(muted);
  }

  setMusicEnabled(enabled: boolean): void {
    this.audio.unlock();
    this.audio.setMusicEnabled(enabled);
  }

  setMusicTrack(trackId: MusicTrackId): void {
    this.audio.unlock();
    this.audio.setMusicTrack(trackId, this.phase === 'racing');
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    if (this.graphicsQuality === quality) return;
    this.graphicsQuality = quality;
    this.handleResize();
  }

  setTouchInput(key: Exclude<keyof InputState, 'steerAxis'>, pressed: boolean): void {
    this.audio.unlock();
    this.touchInput[key] = pressed;
  }

  setTouchSteer(axis: number | null): void {
    this.audio.unlock();
    this.touchSteerAxis = axis === null ? null : THREE.MathUtils.clamp(axis, -1, 1);
  }

  setAutoThrottle(enabled: boolean): void {
    this.autoThrottle = enabled;
  }

  startRace(): void {
    this.audio.unlock();
    this.clearAllInputs();
    this.menuDragPointerId = null;
    this.prevThrottle = false;
    this.prevBackfire = 0;
    this.cheatsUsedThisRun = countActiveCheats(this.cheats) > 0;
    this.lastReward = null;
    this.positionStartingGrid();
    this.phase = 'countdown';
    this.countdownTimer = 2.95;
    this.lastCountdownBeep = 4;
    this.setStartLamps(0, false);
    this.emitHud();
  }

  restart(): void {
    this.startRace();
  }

  togglePause(): void {
    if (this.phase === 'racing') {
      this.clearAllInputs();
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.resume();
    }
  }

  resume(): void {
    if (this.phase === 'paused') {
      this.lastNow = performance.now();
      this.phase = 'racing';
      this.emitHud();
    }
  }

  returnToMenu(): void {
    this.clearAllInputs();
    this.menuDragYaw = 0;
    this.menuDragVel = 0;
    this.menuDragPitch = 0;
    this.menuDragPitchVel = 0;
    this.camRoll = 0;
    this.camLatOffset = 0;
    this.enterMenuPose(true);
  }

  respawnPlayer(): void {
    if (this.phase !== 'racing') return;
    this.effects.breakSkid('player-L');
    this.effects.breakSkid('player-R');
    this.effects.breakTailTrail('player-tailL');
    this.effects.breakTailTrail('player-tailR');
    placeCarOnTrack(this.player, this.spline, this.player.s, 0);
    this.player.pendingDriftScore = 0;
    this.player.driftMultiplier = 1;
    this.player.driftGrace = 0;
    this.camHeading = this.player.heading;
    this.updateRaceCamera(0.016, true);
    this.emitHud();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.clearTimeout(this.resizeTimer);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    dom.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    dom.removeEventListener('pointermove', this.handleCanvasPointerMove);
    dom.removeEventListener('pointerup', this.handleCanvasPointerUp);
    dom.removeEventListener('pointercancel', this.handleCanvasPointerUp);

    this.audio.dispose();
    this.effects.dispose();
    if (this.builtTrack) this.builtTrack.dispose();
    for (const c of this.allCars) c.rig.dispose();
    this.envRT?.dispose();
    this.bloomPass?.dispose();
    this.gradePass?.dispose();
    this.composer?.dispose();
    this.composerRT?.dispose();
    this.showStripLight?.dispose();
    this.showAccentLight?.dispose();
    this.headPointLight.dispose();
    this.tailPointLight.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
