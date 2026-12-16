import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CAR_SPECS, getCarSpec, getTrackConfig } from './game/catalog';
import { DriftGameEngine } from './game/engine';
import { MUSIC_TRACKS } from './game/music';
import { buildGlobalLeaderboard, computeRaceRewards } from './game/ranking';
import {
  isLikelyTouchDevice,
  loadSavedState,
  persistSavedState,
  updateTrackRecord,
} from './game/storage';
import type {
  CameraMode,
  CarId,
  CarTuning,
  CarUpgradeKey,
  CarUpgrades,
  CheatState,
  GameMode,
  GraphicsQuality,
  HudSnapshot,
  InputState,
  RunHistoryEntry,
  SavedState,
  TouchControlScheme,
  TrackConfig,
  TrackId,
  UpgradeLevel,
} from './game/types';
import {
  computeUpgradedCar,
  countActiveCheats,
  createDefaultCheats,
  createEmptyUpgrades,
  createMaxUpgrades,
  getUpgradeCost,
} from './game/upgrades';
import { CheatModal } from './ui/CheatModal';
import { LeaderboardModal } from './ui/LeaderboardModal';
import { MenuOverlay } from './ui/MenuOverlay';
import { FinishModal, PauseModal, WebGlFallback } from './ui/Overlays';
import { RaceHud } from './ui/RaceHud';

type ButtonKey = Exclude<keyof InputState, 'steerAxis'>;

const INITIAL_HUD: HudSnapshot = {
  phase: 'menu',
  mode: 'race',
  countdownValue: 0,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.16,
  nitro: 50,
  isBoosting: false,
  lap: 1,
  totalLaps: 3,
  position: 1,
  totalCars: 4,
  raceTime: 0,
  totalDriftScore: 0,
  pendingDriftScore: 0,
  driftMultiplier: 1,
  driftGraceRatio: 0,
  driftAngleDeg: 0,
  isDrifting: false,
  bestCombo: 0,
  clipsHit: 0,
  wrongWay: false,
  cameraMode: 'chase',
  callout: null,
  minimapCars: [],
  standings: [],
  rank: 'C',
  isNewBestScore: false,
  isNewBestTime: false,
  lastReward: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DriftGameEngine | null>(null);

  const [saved, setSaved] = useState<SavedState>(() => loadSavedState());
  const savedRef = useRef(saved);
  savedRef.current = saved;

  const [detectedTouch, setDetectedTouch] = useState<boolean>(() => isLikelyTouchDevice());
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const canFullscreen =
    typeof document !== 'undefined' &&
    Boolean(document.documentElement.requestFullscreen) &&
    (detectedTouch || window.innerWidth <= 1024);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimapPath, setMinimapPath] = useState('');
  const [activeTrack, setActiveTrack] = useState<TrackConfig>(() => getTrackConfig(saved.trackId));
  const [contextError, setContextError] = useState(false);

  const [cheats, setCheats] = useState<CheatState>(() => createDefaultCheats());
  const cheatsRef = useRef(cheats);
  cheatsRef.current = cheats;
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [cheatOpen, setCheatOpen] = useState(false);

  const commitSaved = useCallback((updater: (prev: SavedState) => SavedState) => {
    setSaved((prev) => {
      const next = updater(prev);
      savedRef.current = next;
      persistSavedState(next);
      return next;
    });
  }, []);

  // Detect touch input reliably even after rotating a phone into landscape
  useEffect(() => {
    const onFirstTouch = () => {
      setDetectedTouch(true);
    };
    const mq = window.matchMedia?.('(pointer: coarse)');
    const onMqChange = () => setDetectedTouch(isLikelyTouchDevice());
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));

    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    mq?.addEventListener?.('change', onMqChange);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('touchstart', onFirstTouch);
      mq?.removeEventListener?.('change', onMqChange);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  // Hotkeys for cheat menu (F9 / ~) and Escape precedence over engine pause toggle
  useEffect(() => {
    const onKeyCapture = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target !== null &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.code === 'F9' || e.code === 'Backquote') && !inEditable) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCheatOpen((prev) => !prev);
        return;
      }

      if (e.code === 'Escape' && (cheatOpen || leaderboardOpen)) {
        if (inEditable) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (cheatOpen) setCheatOpen(false);
        else setLeaderboardOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyCapture, true);
    return () => window.removeEventListener('keydown', onKeyCapture, true);
  }, [cheatOpen, leaderboardOpen]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const init = savedRef.current;
    try {
      const engine = new DriftGameEngine(
        container,
        {
          trackId: init.trackId,
          carId: init.carId,
          paintId: init.paintId,
          tuning: init.tuning,
          upgrades: init.upgradesByCar[init.carId] ?? createEmptyUpgrades(),
          mode: init.mode,
          cameraMode: init.cameraMode,
          muted: init.muted,
          autoThrottle: init.autoThrottle,
          musicEnabled: init.musicEnabled,
          musicTrackId: init.musicTrackId,
          graphicsQuality: init.graphicsQuality,
        },
        {
          onHud: (snapshot) => setHud(snapshot),
          onTrackLoaded: ({ minimapPath: path, track }) => {
            setMinimapPath(path);
            setActiveTrack(track);
          },
          onRaceComplete: ({
            trackId,
            mode,
            carId,
            driftScore,
            bestCombo,
            clipsHit,
            raceTime,
            position,
            rank,
            cheated,
          }) => {
            const currentRec = savedRef.current.records[trackId];
            const res = updateTrackRecord(
              currentRec,
              driftScore,
              mode === 'race' ? raceTime : null,
              rank,
            );
            const rewards = computeRaceRewards({
              mode,
              position,
              driftScore,
              rank,
              clipsHit,
              isNewBestScore: res.isNewBestScore,
              isNewBestTime: res.isNewBestTime,
              cheated,
            });
            const entry: RunHistoryEntry = {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              trackId,
              mode,
              carId,
              driftScore: Math.round(driftScore),
              raceTime,
              position,
              rank,
              rpDelta: rewards.rpDelta,
              creditsEarned: rewards.creditsEarned,
              cheated,
              timestamp: Date.now(),
            };
            commitSaved((prev) => ({
              ...prev,
              credits: Math.min(99_999_999, prev.credits + rewards.creditsEarned),
              ratingPoints: Math.max(0, Math.min(99_999, prev.ratingPoints + rewards.rpDelta)),
              records: { ...prev.records, [trackId]: res.next },
              stats: {
                races: prev.stats.races + 1,
                wins: prev.stats.wins + (mode === 'race' && position === 1 ? 1 : 0),
                totalDrift: prev.stats.totalDrift + Math.round(driftScore),
                bestCombo: Math.max(prev.stats.bestCombo, Math.round(bestCombo)),
                bestScore: Math.max(prev.stats.bestScore, Math.round(driftScore)),
              },
              runHistory: [entry, ...prev.runHistory].slice(0, 20),
            }));
            return {
              creditsEarned: rewards.creditsEarned,
              rpDelta: rewards.rpDelta,
              cheated,
              isNewBestScore: res.isNewBestScore,
              isNewBestTime: res.isNewBestTime,
            };
          },
          onCameraChanged: (cameraMode) => {
            commitSaved((prev) => ({ ...prev, cameraMode }));
          },
          onMuteChanged: (muted) => {
            commitSaved((prev) => ({ ...prev, muted }));
          },
          onContextError: () => setContextError(true),
        },
      );
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setContextError(true);
      return undefined;
    }
  }, [commitSaved]);

  const handleSelectTrack = useCallback(
    (trackId: TrackId) => {
      commitSaved((prev) => ({ ...prev, trackId }));
      engineRef.current?.setTrack(trackId);
    },
    [commitSaved],
  );

  const handleSelectCar = useCallback(
    (carId: CarId) => {
      const spec = getCarSpec(carId);
      const nextPaint = spec.defaultPaintId;
      const nextTuning: CarTuning = {
        rimStyle: spec.defaultRimStyle,
        rimColorId: spec.defaultRimColorId,
        spoilerStyle: 'stock',
        underglowId: savedRef.current.tuning.underglowId,
      };
      const nextUpgrades = savedRef.current.upgradesByCar[carId] ?? createEmptyUpgrades();
      commitSaved((prev) => ({ ...prev, carId, paintId: nextPaint, tuning: nextTuning }));
      engineRef.current?.setCar(carId, nextPaint, nextTuning, nextUpgrades);
    },
    [commitSaved],
  );

  const handleSelectPaint = useCallback(
    (paintId: string) => {
      commitSaved((prev) => ({ ...prev, paintId }));
      engineRef.current?.setPaint(paintId);
    },
    [commitSaved],
  );

  const handleUpdateTuning = useCallback(
    (patch: Partial<CarTuning>) => {
      const nextTuning: CarTuning = { ...savedRef.current.tuning, ...patch };
      commitSaved((prev) => ({ ...prev, tuning: nextTuning }));
      engineRef.current?.setTuning(nextTuning);
    },
    [commitSaved],
  );

  const handleBuyUpgrade = useCallback((key: CarUpgradeKey) => {
    const prev = savedRef.current;
    const up = prev.upgradesByCar[prev.carId] ?? createEmptyUpgrades();
    const cost = getUpgradeCost(key, up[key], cheatsRef.current.freeUpgrades);
    if (cost === null || prev.credits < cost) return;
    const nextUpgrades: CarUpgrades = { ...up, [key]: (up[key] + 1) as UpgradeLevel };
    const nextState: SavedState = {
      ...prev,
      credits: prev.credits - cost,
      upgradesByCar: { ...prev.upgradesByCar, [prev.carId]: nextUpgrades },
    };
    savedRef.current = nextState;
    persistSavedState(nextState);
    setSaved(nextState);
    engineRef.current?.setUpgrades(nextUpgrades, true);
  }, []);

  const handleRenamePlayer = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 18);
      if (!clean) return;
      commitSaved((prev) => ({ ...prev, playerName: clean }));
    },
    [commitSaved],
  );

  const handleUpdateCheats = useCallback((patch: Partial<CheatState>) => {
    const next: CheatState = { ...cheatsRef.current, ...patch };
    cheatsRef.current = next;
    setCheats(next);
    engineRef.current?.setCheats(next);
  }, []);

  const handleResetCheats = useCallback(() => {
    const next = createDefaultCheats();
    cheatsRef.current = next;
    setCheats(next);
    engineRef.current?.setCheats(next);
  }, []);

  const handleAddCredits = useCallback(
    (amount: number) => {
      commitSaved((prev) => ({
        ...prev,
        credits: Math.max(0, Math.min(99_999_999, prev.credits + Math.round(amount))),
      }));
    },
    [commitSaved],
  );

  const handleAddRating = useCallback(
    (amount: number) => {
      commitSaved((prev) => ({
        ...prev,
        ratingPoints: Math.max(0, Math.min(99_999, prev.ratingPoints + Math.round(amount))),
      }));
    },
    [commitSaved],
  );

  const handleMaxCurrentCar = useCallback(() => {
    const maxed = createMaxUpgrades();
    commitSaved((prev) => ({
      ...prev,
      upgradesByCar: { ...prev.upgradesByCar, [prev.carId]: maxed },
    }));
    engineRef.current?.setUpgrades(maxed, true);
  }, [commitSaved]);

  const handleMaxAllCars = useCallback(() => {
    const allMax = {} as Record<CarId, CarUpgrades>;
    for (const spec of CAR_SPECS) {
      allMax[spec.id] = createMaxUpgrades();
    }
    commitSaved((prev) => ({ ...prev, upgradesByCar: allMax }));
    engineRef.current?.setUpgrades(createMaxUpgrades(), true);
  }, [commitSaved]);

  const handleSelectMode = useCallback(
    (mode: GameMode) => {
      commitSaved((prev) => ({ ...prev, mode }));
      engineRef.current?.setMode(mode);
    },
    [commitSaved],
  );

  const handleSelectTouchScheme = useCallback(
    (touchScheme: TouchControlScheme) => {
      commitSaved((prev) => ({ ...prev, touchScheme }));
    },
    [commitSaved],
  );

  const handleToggleAutoThrottle = useCallback(() => {
    const next = !savedRef.current.autoThrottle;
    commitSaved((prev) => ({ ...prev, autoThrottle: next }));
    engineRef.current?.setAutoThrottle(next);
  }, [commitSaved]);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.setMuted(!savedRef.current.muted);
  }, []);

  const handleToggleMusic = useCallback(() => {
    const next = !savedRef.current.musicEnabled;
    commitSaved((prev) => ({ ...prev, musicEnabled: next }));
    engineRef.current?.setMusicEnabled(next);
  }, [commitSaved]);

  const handleStepMusicTrack = useCallback(
    (dir: 1 | -1) => {
      const idx = MUSIC_TRACKS.findIndex((t) => t.id === savedRef.current.musicTrackId);
      const safeIdx = idx >= 0 ? idx : 0;
      const nextTrack = MUSIC_TRACKS[(safeIdx + dir + MUSIC_TRACKS.length) % MUSIC_TRACKS.length];
      commitSaved((prev) => ({ ...prev, musicTrackId: nextTrack.id, musicEnabled: true }));
      engineRef.current?.setMusicEnabled(true);
      engineRef.current?.setMusicTrack(nextTrack.id);
    },
    [commitSaved],
  );

  const handleToggleGraphics = useCallback(() => {
    const next: GraphicsQuality = savedRef.current.graphicsQuality === 'ultra' ? 'standard' : 'ultra';
    commitSaved((prev) => ({ ...prev, graphicsQuality: next }));
    engineRef.current?.setGraphicsQuality(next);
  }, [commitSaved]);

  const handleToggleCamera = useCallback(() => {
    const cur = savedRef.current.cameraMode;
    const next: CameraMode = cur === 'chase' ? 'hood' : cur === 'hood' ? 'elevated' : 'chase';
    engineRef.current?.setCameraMode(next);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch {
      // Ignore fullscreen rejection on restricted browsers
    }
  }, []);

  const handleTouchInput = useCallback((key: ButtonKey, pressed: boolean) => {
    engineRef.current?.setTouchInput(key, pressed);
  }, []);

  const handleTouchSteer = useCallback((axis: number | null) => {
    engineRef.current?.setTouchSteer(axis);
  }, []);

  const showTouchControls = touchOverride ?? detectedTouch;
  const activeCar = getCarSpec(saved.carId);
  const activeUpgrades = saved.upgradesByCar[saved.carId] ?? createEmptyUpgrades();
  const activePerf = useMemo(
    () => computeUpgradedCar(activeCar, activeUpgrades),
    [activeCar, activeUpgrades],
  );
  const activeCheatCount = useMemo(() => countActiveCheats(cheats), [cheats]);
  const playerRank = useMemo(() => buildGlobalLeaderboard(saved).playerRank, [saved]);

  return (
    <main
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#0E1116] touch-none select-none"
    >
      {/* Isolated empty WebGL mount container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full touch-none" />

      {contextError && <WebGlFallback />}

      {!contextError && hud.phase === 'menu' && (
        <MenuOverlay
          trackId={saved.trackId}
          carId={saved.carId}
          paintId={saved.paintId}
          tuning={saved.tuning}
          mode={saved.mode}
          muted={saved.muted}
          musicEnabled={saved.musicEnabled}
          musicTrackId={saved.musicTrackId}
          showTouchControls={showTouchControls}
          touchScheme={saved.touchScheme}
          autoThrottle={saved.autoThrottle}
          canFullscreen={canFullscreen}
          isFullscreen={isFullscreen}
          record={saved.records[saved.trackId] ?? { bestDriftScore: 0, bestRaceTime: null, bestRank: null }}
          credits={saved.credits}
          ratingPoints={saved.ratingPoints}
          playerRank={playerRank}
          upgrades={activeUpgrades}
          perf={activePerf}
          freeUpgrades={cheats.freeUpgrades}
          activeCheatCount={activeCheatCount}
          onSelectTrack={handleSelectTrack}
          onSelectCar={handleSelectCar}
          onSelectPaint={handleSelectPaint}
          onUpdateTuning={handleUpdateTuning}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectMode={handleSelectMode}
          onSelectTouchScheme={handleSelectTouchScheme}
          onToggleAutoThrottle={handleToggleAutoThrottle}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onStepMusicTrack={handleStepMusicTrack}
          onToggleFullscreen={handleToggleFullscreen}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
          onOpenCheats={() => setCheatOpen(true)}
          onStart={() => engineRef.current?.startRace()}
        />
      )}

      {!contextError && (hud.phase === 'countdown' || hud.phase === 'racing') && (
        <RaceHud
          hud={hud}
          minimapPath={minimapPath}
          muted={saved.muted}
          showTouchControls={showTouchControls}
          touchScheme={saved.touchScheme}
          autoThrottle={saved.autoThrottle}
          onToggleCamera={handleToggleCamera}
          onToggleMute={handleToggleMute}
          onPause={() => engineRef.current?.togglePause()}
          onRespawn={() => engineRef.current?.respawnPlayer()}
          onTouchInput={handleTouchInput}
          onTouchSteer={handleTouchSteer}
        />
      )}

      {!contextError && hud.phase === 'paused' && (
        <PauseModal
          track={activeTrack}
          carName={activeCar.name}
          cameraMode={saved.cameraMode}
          muted={saved.muted}
          musicEnabled={saved.musicEnabled}
          musicTrackId={saved.musicTrackId}
          graphicsQuality={saved.graphicsQuality}
          showTouchControls={showTouchControls}
          touchScheme={saved.touchScheme}
          autoThrottle={saved.autoThrottle}
          activeCheatCount={activeCheatCount}
          onResume={() => engineRef.current?.resume()}
          onRestart={() => engineRef.current?.restart()}
          onToggleCamera={handleToggleCamera}
          onToggleMute={handleToggleMute}
          onToggleMusic={handleToggleMusic}
          onStepMusicTrack={handleStepMusicTrack}
          onToggleGraphics={handleToggleGraphics}
          onOpenCheats={() => setCheatOpen(true)}
          onSelectTouchScheme={handleSelectTouchScheme}
          onToggleAutoThrottle={handleToggleAutoThrottle}
          onToggleTouchControls={() => setTouchOverride((prev) => !(prev ?? detectedTouch))}
          onMenu={() => engineRef.current?.returnToMenu()}
        />
      )}

      {!contextError && hud.phase === 'finished' && (
        <FinishModal
          hud={hud}
          track={activeTrack}
          carName={activeCar.name}
          onRestart={() => engineRef.current?.restart()}
          onOpenLeaderboard={() => setLeaderboardOpen(true)}
          onMenu={() => engineRef.current?.returnToMenu()}
        />
      )}

      {!contextError && leaderboardOpen && (
        <LeaderboardModal
          saved={saved}
          initialTrackId={saved.trackId}
          onRenamePlayer={handleRenamePlayer}
          onClose={() => setLeaderboardOpen(false)}
        />
      )}

      {!contextError && cheatOpen && (
        <CheatModal
          cheats={cheats}
          inRace={hud.phase === 'racing' || hud.phase === 'paused'}
          carName={activeCar.shortName}
          onUpdateCheats={handleUpdateCheats}
          onResetCheats={handleResetCheats}
          onAddCredits={handleAddCredits}
          onAddRating={handleAddRating}
          onMaxCurrentCar={handleMaxCurrentCar}
          onMaxAllCars={handleMaxAllCars}
          onBoostForward={() => engineRef.current?.cheatBoostForward(150)}
          onAddDriftScore={() => engineRef.current?.cheatAddDrift(10000)}
          onInstantWin={() => {
            setCheatOpen(false);
            engineRef.current?.cheatInstantWin();
          }}
          onClose={() => setCheatOpen(false)}
        />
      )}
    </main>
  );
}
