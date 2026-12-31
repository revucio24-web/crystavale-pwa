import { useCallback, useEffect, useRef, useState } from 'react';
import { BlockStationModal } from './components/BlockStationModal';
import { GameHud } from './components/GameHud';
import { InventoryModal } from './components/InventoryModal';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { TouchControls } from './components/TouchControls';
import { soundEngine } from './game/audio';
import { BlockId } from './game/blocks';
import { GameMode, GamePhase, GraphicsQuality, HudSnapshot, VoxelEngine } from './game/engine';
import { Language, UI_STRINGS, loadStoredLanguage, saveStoredLanguage } from './i18n';

const TOUCH_SCALE_KEY = 'crystavale_touch_scale';
const SHOW_GOAL_KEY = 'crystavale_show_goal';
const ONBOARDING_KEY = 'crystavale_onboarding_seen';

function loadTouchScale(): number {
  try {
    const val = Number(localStorage.getItem(TOUCH_SCALE_KEY));
    if (val === 0.85 || val === 1 || val === 1.15) return val;
  } catch {
    // ignore storage errors
  }
  return 1;
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches === true
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VoxelEngine | null>(null);
  const inventoryOpenRef = useRef(false);
  const phaseRef = useRef<GamePhase>('title');
  const showOnboardingRef = useRef(!loadBoolPref(ONBOARDING_KEY, false));

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sfxVolume, setSfxVolume] = useState<number>(() => soundEngine.getSfxVolume());
  const [ambienceVolume, setAmbienceVolume] = useState<number>(() => soundEngine.getAmbienceVolume());
  const [touchEnabled, setTouchEnabled] = useState<boolean>(detectTouchDevice);
  const [touchScale, setTouchScale] = useState<number>(loadTouchScale);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showGoalHint, setShowGoalHint] = useState<boolean>(() => loadBoolPref(SHOW_GOAL_KEY, true));
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !loadBoolPref(ONBOARDING_KEY, false));
  const [renderDistance, setRenderDistance] = useState(detectTouchDevice() ? 4 : 6);
  const [lang, setLang] = useState<Language>(loadStoredLanguage);
  const [webglError, setWebglError] = useState<string | null>(null);
  const stationOpenRef = useRef(false);

  useEffect(() => {
    inventoryOpenRef.current = inventoryOpen;
  }, [inventoryOpen]);

  useEffect(() => {
    showOnboardingRef.current = showOnboarding;
  }, [showOnboarding]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let engine: VoxelEngine | null = null;
    try {
      engine = new VoxelEngine(container, {
        onHudUpdate: (snap) => {
          phaseRef.current = snap.phase;
          stationOpenRef.current = Boolean(snap.activeStation);
          setRenderDistance(snap.renderDistance);
          setHud(snap);
        },
        onOpenInventory: () => {
          if (showOnboardingRef.current) return;
          const next = !inventoryOpenRef.current;
          inventoryOpenRef.current = next;
          setInventoryOpen(next);
          if (next) {
            engine?.pauseGame();
          } else {
            engine?.resumeGame();
          }
        },
        onTogglePause: () => {
          if (showOnboardingRef.current) {
            showOnboardingRef.current = false;
            setShowOnboarding(false);
            try {
              localStorage.setItem(ONBOARDING_KEY, '1');
            } catch {
              // ignore storage errors
            }
            engine?.resumeGame();
          } else if (inventoryOpenRef.current) {
            inventoryOpenRef.current = false;
            setInventoryOpen(false);
            engine?.resumeGame();
          } else if (phaseRef.current === 'paused') {
            engine?.resumeGame();
          } else {
            engine?.pauseGame();
          }
        },
      });
      engine.setLanguage(lang);
      engineRef.current = engine;
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL viewport.'
      );
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleChangeLanguage = useCallback((next: Language) => {
    setLang(next);
    saveStoredLanguage(next);
    engineRef.current?.setLanguage(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleSetSfxVolume = useCallback((v: number) => {
    setSfxVolume(v);
    soundEngine.setSfxVolume(v);
  }, []);

  const handleSetAmbienceVolume = useCallback((v: number) => {
    setAmbienceVolume(v);
    soundEngine.setAmbienceVolume(v);
  }, []);

  const handleSetTouchScale = useCallback((s: number) => {
    setTouchScale(s);
    try {
      localStorage.setItem(TOUCH_SCALE_KEY, String(s));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggleGoalHint = useCallback(() => {
    setShowGoalHint((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SHOW_GOAL_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleDismissGoalHint = useCallback(() => {
    setShowGoalHint(false);
    try {
      localStorage.setItem(SHOW_GOAL_KEY, '0');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleDismissOnboarding = useCallback(() => {
    showOnboardingRef.current = false;
    setShowOnboarding(false);
    try {
      localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // ignore storage errors
    }
    engineRef.current?.resumeGame();
  }, []);

  const handleSetGraphicsQuality = useCallback((q: GraphicsQuality) => {
    engineRef.current?.setGraphicsQuality(q);
  }, []);

  // Handle Android hardware Back button cleanly via Capacitor App plugin (no-op in desktop browser)
  useEffect(() => {
    type BackHandle = { remove?: () => void };
    type CapGlobal = {
      Plugins?: {
        App?: {
          addListener?: (event: string, cb: () => void) => Promise<BackHandle> | BackHandle;
        };
      };
    };
    const appPlugin = (window as unknown as { Capacitor?: CapGlobal }).Capacitor?.Plugins?.App;
    if (!appPlugin?.addListener) return;

    let cancelled = false;
    let handle: BackHandle | null = null;
    const onBack = () => {
      if (phaseRef.current === 'title') return;
      if (showOnboardingRef.current) {
        showOnboardingRef.current = false;
        setShowOnboarding(false);
        try {
          localStorage.setItem(ONBOARDING_KEY, '1');
        } catch {
          // ignore storage errors
        }
        engineRef.current?.resumeGame();
      } else if (stationOpenRef.current) {
        engineRef.current?.closeStation();
      } else if (inventoryOpenRef.current) {
        inventoryOpenRef.current = false;
        setInventoryOpen(false);
        engineRef.current?.resumeGame();
      } else if (phaseRef.current === 'playing') {
        engineRef.current?.pauseGame();
      } else if (phaseRef.current === 'paused') {
        engineRef.current?.resumeGame();
      }
    };

    Promise.resolve(appPlugin.addListener('backButton', onBack))
      .then((res) => {
        if (cancelled) {
          res?.remove?.();
        } else {
          handle = res;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      handle?.remove?.();
    };
  }, []);

  useEffect(() => {
    const onFirstTouch = () => {
      setTouchEnabled(true);
    };
    window.addEventListener('touchstart', onFirstTouch, { once: true, passive: true });
    return () => window.removeEventListener('touchstart', onFirstTouch);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'KeyM') {
        handleToggleMute();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleToggleMute]);

  const handleStart = useCallback((mode: GameMode) => {
    inventoryOpenRef.current = false;
    setInventoryOpen(false);
    engineRef.current?.startGame(mode, showOnboardingRef.current);
  }, []);

  const handleResume = useCallback(() => {
    inventoryOpenRef.current = false;
    setInventoryOpen(false);
    engineRef.current?.resumeGame();
  }, []);

  const handleOpenInventory = useCallback(() => {
    inventoryOpenRef.current = true;
    setInventoryOpen(true);
    engineRef.current?.pauseGame();
  }, []);

  const handleCloseInventory = useCallback(() => {
    inventoryOpenRef.current = false;
    setInventoryOpen(false);
    engineRef.current?.resumeGame();
  }, []);

  const handleLoadWorld = useCallback((worldId: string) => {
    inventoryOpenRef.current = false;
    setInventoryOpen(false);
    engineRef.current?.loadWorldSlot(worldId);
    if (phaseRef.current !== 'title') {
      engineRef.current?.resumeGame();
    }
  }, []);

  const handleCreateWorld = useCallback((name: string, seed: string, mode: GameMode) => {
    inventoryOpenRef.current = false;
    setInventoryOpen(false);
    engineRef.current?.createWorldSlot(name, seed, mode);
    if (phaseRef.current !== 'title') {
      engineRef.current?.resumeGame();
    }
  }, []);

  const handleRenameWorld = useCallback((worldId: string, newName: string) => {
    engineRef.current?.renameWorldSlot(worldId, newName);
  }, []);

  const handleDeleteWorld = useCallback((worldId: string) => {
    engineRef.current?.deleteWorldSlot(worldId);
  }, []);

  const handleAssignSlot = useCallback((slotIndex: number, blockId: BlockId) => {
    engineRef.current?.assignHotbarSlot(slotIndex, blockId);
  }, []);

  const handleCraft = useCallback((recipeId: string) => {
    engineRef.current?.craftRecipe(recipeId);
  }, []);

  const handleRenderDist = useCallback((dist: number) => {
    setRenderDistance(dist);
    engineRef.current?.setRenderDistance(dist);
  }, []);

  const handleTouchMove = useCallback((x: number, y: number, sprint: boolean) => {
    engineRef.current?.setTouchMove(x, y, sprint);
  }, []);

  const handleTouchJump = useCallback((held: boolean) => {
    engineRef.current?.setTouchJump(held);
  }, []);

  const handleTouchCrouch = useCallback(() => {
    engineRef.current?.toggleTouchCrouch();
  }, []);

  const handleTouchDescend = useCallback((held: boolean) => {
    engineRef.current?.setTouchDescend(held);
  }, []);

  const handleTouchFly = useCallback(() => {
    engineRef.current?.toggleFlying();
  }, []);

  const handleTouchSprintLock = useCallback(() => {
    engineRef.current?.toggleTouchSprintLock();
  }, []);

  const handleTouchMine = useCallback((held: boolean) => {
    engineRef.current?.setTouchMine(held);
  }, []);

  const handleTouchPlaceChange = useCallback((held: boolean) => {
    engineRef.current?.setTouchPlace(held);
  }, []);

  const handleTouchLookDelta = useCallback((dx: number, dy: number) => {
    engineRef.current?.addLookDelta(dx, dy);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e1318]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e1318] p-8 text-center">
          <div className="max-w-md rounded-lg bg-[#151c24] border border-white/15 p-6">
            <h1 className="font-display font-bold text-xl text-white mb-2">
              3D Graphics Unavailable
            </h1>
            <p className="text-sm text-stone-300">{webglError}</p>
          </div>
        </div>
      )}

      {hud && hud.phase === 'title' && (
        <TitleOverlay
          lang={lang}
          initialMode={hud.mode}
          currentSeed={hud.seed}
          activeWorldId={hud.activeWorldId}
          savedWorlds={hud.savedWorlds}
          onChangeLanguage={handleChangeLanguage}
          onStart={handleStart}
          onLoadWorld={handleLoadWorld}
          onCreateWorld={handleCreateWorld}
          onRenameWorld={handleRenameWorld}
          onDeleteWorld={handleDeleteWorld}
        />
      )}

      {hud &&
        (hud.phase === 'playing' || (hud.phase === 'paused' && showOnboarding)) &&
        !inventoryOpen &&
        !hud.activeStation && (
        <>
          <GameHud
            hud={hud}
            lang={lang}
            muted={muted}
            touchEnabled={touchEnabled}
            showMinimap={showMinimap}
            showGoalHint={showGoalHint}
            onToggleMute={handleToggleMute}
            onToggleMinimap={() => setShowMinimap((v) => !v)}
            onToggleDebug={() => engineRef.current?.toggleDebugOverlay()}
            onDismissGoalHint={handleDismissGoalHint}
            onOpenInventory={handleOpenInventory}
            onPause={() => engineRef.current?.pauseGame()}
            onSelectSlot={(idx) => engineRef.current?.selectSlot(idx)}
            onAddWaypoint={(label) => engineRef.current?.addWaypoint(label)}
            onRemoveWaypoint={(id) => engineRef.current?.removeWaypoint(id)}
            onTeleportWaypoint={(id) => engineRef.current?.teleportWaypoint(id)}
          />
          {touchEnabled && !showOnboarding && (
            <TouchControls
              lang={lang}
              isFlying={hud.isFlying}
              isCrouching={hud.isCrouching}
              touchSprintLock={hud.touchSprintLock}
              touchScale={touchScale}
              onMove={handleTouchMove}
              onJumpChange={handleTouchJump}
              onCrouchToggle={handleTouchCrouch}
              onDescendChange={handleTouchDescend}
              onFlyToggle={handleTouchFly}
              onSprintLockToggle={handleTouchSprintLock}
              onMineChange={handleTouchMine}
              onPlaceChange={handleTouchPlaceChange}
              onLookDelta={handleTouchLookDelta}
            />
          )}
          {showOnboarding && (() => {
            const t = UI_STRINGS[lang];
            return (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 pointer-events-auto"
              >
                <div className="w-full max-w-sm rounded-xl bg-[#131922] border border-cyan-400/35 p-5 shadow-2xl space-y-4">
                  <h2 className="font-display font-bold text-xl text-white text-center">
                    {t.onboardTitle}
                  </h2>
                  <div className="space-y-2.5 text-xs text-stone-200">
                    <div className="rounded-lg bg-[#1b2430] border border-white/10 p-3">
                      <div className="font-semibold text-cyan-300 mb-0.5">{t.onboardStep1Title}</div>
                      <div className="text-stone-300">{t.onboardStep1Desc}</div>
                    </div>
                    <div className="rounded-lg bg-[#1b2430] border border-white/10 p-3">
                      <div className="font-semibold text-amber-300 mb-0.5">{t.onboardStep2Title}</div>
                      <div className="text-stone-300">{t.onboardStep2Desc}</div>
                    </div>
                    <div className="rounded-lg bg-[#1b2430] border border-white/10 p-3">
                      <div className="font-semibold text-emerald-300 mb-0.5">{t.onboardStep3Title}</div>
                      <div className="text-stone-300">{t.onboardStep3Desc}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDismissOnboarding}
                    className="w-full py-2.5 rounded-lg bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] font-display font-bold text-sm cursor-pointer"
                  >
                    {t.onboardStartBtn}
                  </button>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {hud && inventoryOpen && (
        <InventoryModal
          hud={hud}
          lang={lang}
          onClose={handleCloseInventory}
          onSelectSlot={(idx) => engineRef.current?.selectSlot(idx)}
          onAssignSlot={handleAssignSlot}
          onCraft={handleCraft}
          onSortInventory={(scope) => engineRef.current?.sortInventory(scope)}
          onSwapSlots={(areaA, idxA, areaB, idxB) =>
            engineRef.current?.swapInventorySlots(areaA, idxA, areaB, idxB)
          }
        />
      )}

      {hud && hud.activeStation && (
        <BlockStationModal
          hud={hud}
          lang={lang}
          station={hud.activeStation}
          onClose={() => engineRef.current?.closeStation()}
          onTransferToChest={(idx) => engineRef.current?.transferHotbarToChest(idx)}
          onTransferBackpackToChest={(idx) => engineRef.current?.transferBackpackToChest(idx)}
          onTransferFromChest={(idx) => engineRef.current?.transferChestToHotbar(idx)}
          onSortChest={() => engineRef.current?.sortChest()}
          onSmelt={(id) => engineRef.current?.smeltRecipe(id)}
          onEnchantUpgrade={(key) => engineRef.current?.enchantUpgrade(key)}
          onBrewPotion={(id) => engineRef.current?.brewPotion(id)}
          onTradeOffer={(id) => engineRef.current?.tradeOffer(id)}
        />
      )}

      {hud &&
        (hud.phase === 'paused' || hud.phase === 'dead') &&
        !showOnboarding &&
        !inventoryOpen &&
        !hud.activeStation && (
          <PauseModal
            hud={hud}
            lang={lang}
            muted={muted}
            sfxVolume={sfxVolume}
            ambienceVolume={ambienceVolume}
            touchEnabled={touchEnabled}
            touchScale={touchScale}
            showGoalHint={showGoalHint}
            renderDistance={renderDistance}
            onResume={handleResume}
            onRespawn={() => engineRef.current?.respawnPlayer()}
            onSwitchMode={(m) => engineRef.current?.setMode(m)}
            onToggleFly={() => engineRef.current?.toggleFlying()}
            onSetTimePreset={(t) => engineRef.current?.setTimePreset(t)}
            onSetWeatherMode={(w) => engineRef.current?.setWeatherMode(w)}
            onSetRenderDistance={handleRenderDist}
            onSetGraphicsQuality={handleSetGraphicsQuality}
            onSetSfxVolume={handleSetSfxVolume}
            onSetAmbienceVolume={handleSetAmbienceVolume}
            onSetTouchScale={handleSetTouchScale}
            onToggleGoalHint={handleToggleGoalHint}
            onSetLookSensitivity={(v) => engineRef.current?.setLookSensitivity(v)}
            onChangeLanguage={handleChangeLanguage}
            onToggleMute={handleToggleMute}
            onToggleTouch={() => setTouchEnabled((v) => !v)}
            onToggleAutoJump={() => engineRef.current?.toggleAutoJump()}
            onToggleCamera={() => engineRef.current?.toggleCameraMode()}
            onTeleportWaypoint={(id) => engineRef.current?.teleportWaypoint(id)}
            onLoadWorld={handleLoadWorld}
            onCreateWorld={handleCreateWorld}
            onDeleteWorld={handleDeleteWorld}
          />
        )}
    </div>
  );
}
