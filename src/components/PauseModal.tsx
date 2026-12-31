import React, { useState } from 'react';
import { Award, Check, ChevronDown, ChevronRight, Gamepad2, Lock, Plus, Trash2 } from 'lucide-react';
import { ALL_MILESTONES, type GameMode, type GraphicsQuality, type HudSnapshot, type MilestoneId, type WeatherMode } from '../game/engine';
import { Language, UI_STRINGS, getBiomeLabel, getWeatherLabel } from '../i18n';

interface PauseModalProps {
  hud: HudSnapshot;
  lang: Language;
  muted: boolean;
  sfxVolume: number;
  ambienceVolume: number;
  touchEnabled: boolean;
  touchScale: number;
  showGoalHint: boolean;
  renderDistance: number;
  onResume: () => void;
  onRespawn: () => void;
  onSwitchMode: (mode: GameMode) => void;
  onToggleFly: () => void;
  onSetTimePreset: (t: number) => void;
  onSetWeatherMode: (mode: WeatherMode) => void;
  onSetRenderDistance: (d: number) => void;
  onSetGraphicsQuality: (q: GraphicsQuality) => void;
  onSetSfxVolume: (v: number) => void;
  onSetAmbienceVolume: (v: number) => void;
  onSetTouchScale: (s: number) => void;
  onToggleGoalHint: () => void;
  onSetLookSensitivity: (v: number) => void;
  onChangeLanguage: (lang: Language) => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onToggleAutoJump: () => void;
  onToggleCamera: () => void;
  onTeleportWaypoint: (id: string) => void;
  onLoadWorld: (worldId: string) => void;
  onCreateWorld: (name: string, seed: string, mode: GameMode) => void;
  onDeleteWorld: (worldId: string) => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  lang,
  muted,
  sfxVolume,
  ambienceVolume,
  touchEnabled,
  touchScale,
  showGoalHint,
  renderDistance,
  onResume,
  onRespawn,
  onSwitchMode,
  onToggleFly,
  onSetTimePreset,
  onSetWeatherMode,
  onSetRenderDistance,
  onSetGraphicsQuality,
  onSetSfxVolume,
  onSetAmbienceVolume,
  onSetTouchScale,
  onToggleGoalHint,
  onSetLookSensitivity,
  onChangeLanguage,
  onToggleMute,
  onToggleTouch,
  onToggleAutoJump,
  onToggleCamera,
  onTeleportWaypoint,
  onLoadWorld,
  onCreateWorld,
  onDeleteWorld,
}) => {
  const t = UI_STRINGS[lang];
  const cameraModeLabel =
    hud.cameraMode === 'first'
      ? t.camFirst
      : hud.cameraMode === 'third_back'
        ? t.camThirdBack
        : t.camThirdFront;
  const [newName, setNewName] = useState('');
  const [newSeed, setNewSeed] = useState('');
  const [showMilestones, setShowMilestones] = useState(false);

  const milestoneCopy: Record<MilestoneId, { title: string; desc: string }> = {
    first_harvest: { title: t.msFirstHarvest, desc: t.msFirstHarvestDesc },
    iron_age: { title: t.msIronAge, desc: t.msIronAgeDesc },
    diamond_finder: { title: t.msDiamondFinder, desc: t.msDiamondFinderDesc },
    master_chef: { title: t.msMasterChef, desc: t.msMasterChefDesc },
    beast_tamer: { title: t.msBeastTamer, desc: t.msBeastTamerDesc },
    architect: { title: t.msArchitect, desc: t.msArchitectDesc },
    arcane_scholar: { title: t.msArcaneScholar, desc: t.msArcaneScholarDesc },
    abyss_walker: { title: t.msAbyssWalker, desc: t.msAbyssWalkerDesc },
    dreadlord_slayer: { title: t.msDreadlordSlayer, desc: t.msDreadlordSlayerDesc },
    village_friend: { title: t.msVillageFriend, desc: t.msVillageFriendDesc },
  };
  const unlockedSet = new Set(hud.milestones);
  const isDead = hud.phase === 'dead';
  const biomeText = getBiomeLabel(hud.biome, lang);
  const weatherText = getWeatherLabel(hud.weather, hud.weatherLabel === 'Overcast', lang);

  const handleCreateWorld = () => {
    const cleanSeed = newSeed.trim() || `crysta-${Math.floor(1000 + Math.random() * 9000)}`;
    const cleanName = newName.trim() || `${t.newWorld} ${hud.savedWorlds.length + 1}`;
    onCreateWorld(cleanName, cleanSeed, hud.mode);
    setNewName('');
    setNewSeed('');
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4 pointer-events-auto">
      <div className="w-full max-w-md rounded-lg bg-[#131922] border border-white/15 p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto voxel-scroll">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-2xl text-white">
              {isDead ? t.youFell : t.worldPaused}
            </h2>
            <p className="text-xs font-mono-tabular text-stone-400 mt-1">
              {t.day} {hud.dayCount} · {hud.blocksBroken} {t.mined} · {hud.blocksPlaced} {t.placed}
            </p>
          </div>

          {/* Language Switch */}
          <div className="inline-flex items-center p-0.5 rounded bg-[#0c1117] border border-white/15 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                lang === 'en' ? 'bg-[#f5efe2] text-[#10161c]' : 'text-stone-400 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('de')}
              className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                lang === 'de' ? 'bg-[#f5efe2] text-[#10161c]' : 'text-stone-400 hover:text-white'
              }`}
            >
              DE
            </button>
          </div>
        </div>

        {isDead ? (
          <button
            type="button"
            onClick={onRespawn}
            className="w-full py-3 rounded bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] font-display font-bold text-base cursor-pointer"
          >
            {t.respawn}
          </button>
        ) : (
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 rounded bg-[#f5efe2] hover:bg-white text-[#10161c] font-display font-bold text-base cursor-pointer"
          >
            {t.resume}
          </button>
        )}

        {/* Mode, Flight, Audio & Touch */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            disabled={isDead}
            onClick={() => onSwitchMode(hud.mode === 'survival' ? 'creative' : 'survival')}
            className={`py-2 px-2 rounded border border-white/10 text-xs font-medium whitespace-nowrap ${
              isDead
                ? 'bg-[#151c26] text-stone-500 cursor-not-allowed opacity-50'
                : 'bg-[#1b2430] hover:bg-[#232f3f] text-stone-100 cursor-pointer'
            }`}
          >
            {t.mode}: {hud.mode === 'survival' ? t.creative : t.survival}
          </button>
          <button
            type="button"
            disabled={isDead}
            onClick={onToggleFly}
            className={`py-2 px-2 rounded border text-xs font-medium whitespace-nowrap ${
              isDead
                ? 'bg-[#151c26] border-white/10 text-stone-500 cursor-not-allowed opacity-50'
                : hud.isFlying
                  ? 'bg-[#283444] border-[#f5efe2] text-white cursor-pointer'
                  : 'bg-[#1b2430] hover:bg-[#232f3f] border-white/10 text-stone-100 cursor-pointer'
            }`}
          >
            {t.fly}: {hud.isFlying ? t.on : t.off}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="py-2 px-2 rounded bg-[#1b2430] hover:bg-[#232f3f] border border-white/10 text-xs font-medium text-stone-100 cursor-pointer whitespace-nowrap"
          >
            {t.audio}: {muted ? t.off : t.on}
          </button>
          <button
            type="button"
            onClick={onToggleTouch}
            className="py-2 px-2 rounded bg-[#1b2430] hover:bg-[#232f3f] border border-white/10 text-xs font-medium text-stone-100 cursor-pointer whitespace-nowrap"
          >
            {t.touch}: {touchEnabled ? t.on : t.off}
          </button>
        </div>

        {/* Auto-Jump, Camera Mode & Goal Hint */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onToggleAutoJump}
            className={`py-2 px-2 rounded border text-xs font-medium cursor-pointer whitespace-nowrap truncate ${
              hud.autoJump
                ? 'bg-[#283444] border-[#6cc24a]/70 text-emerald-200'
                : 'bg-[#1b2430] hover:bg-[#232f3f] border-white/10 text-stone-100'
            }`}
          >
            {t.autoJump}: {hud.autoJump ? t.on : t.off}
          </button>
          <button
            type="button"
            onClick={onToggleCamera}
            className="py-2 px-2 rounded bg-[#1b2430] hover:bg-[#232f3f] border border-white/10 text-xs font-medium text-stone-100 cursor-pointer whitespace-nowrap truncate"
          >
            {t.cameraLabel}: {cameraModeLabel}
          </button>
          <button
            type="button"
            onClick={onToggleGoalHint}
            className={`py-2 px-2 rounded border text-xs font-medium cursor-pointer whitespace-nowrap truncate ${
              showGoalHint
                ? 'bg-[#283444] border-amber-400/50 text-amber-200'
                : 'bg-[#1b2430] hover:bg-[#232f3f] border-white/10 text-stone-100'
            }`}
          >
            {t.showGoalBanner}: {showGoalHint ? t.on : t.off}
          </button>
        </div>
        {hud.gamepadConnected && (
          <div
            title={hud.gamepadName || t.gamepadLabel}
            className="py-1.5 px-3 rounded bg-[#17202b] border border-emerald-400/30 text-xs text-emerald-300 flex items-center justify-center gap-1.5 min-w-0"
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{hud.gamepadName || t.gamepadLabel}</span>
          </div>
        )}

        {/* Waypoint Quick Teleport */}
        {!isDead && hud.waypoints.length > 0 && (
          <div>
            <div className="text-xs text-stone-400 mb-1.5">{t.waypointsTitle}</div>
            <div className="flex flex-wrap gap-1.5">
              {hud.waypoints.map((wp) => (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => {
                    onTeleportWaypoint(wp.id);
                    onResume();
                  }}
                  className="px-2.5 py-1 rounded bg-[#1b2430] hover:bg-[#263242] border border-white/10 text-xs text-stone-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: wp.color }} />
                  <span>{wp.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Time of Day & Weather Controls */}
        <div className="space-y-3">
          <div>
            <div className="text-xs text-stone-400 mb-1.5">{t.timeOfDay}</div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { label: t.dawn, val: 0.24 },
                { label: t.noon, val: 0.5 },
                { label: t.dusk, val: 0.74 },
                { label: t.night, val: 0.0 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onSetTimePreset(p.val)}
                  className="py-1.5 rounded bg-[#1b2430] hover:bg-[#263242] border border-white/10 text-xs text-stone-200 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-stone-400 mb-1.5">
              <span>{t.weather}</span>
              <span className="font-mono-tabular text-stone-300">
                {biomeText} · {weatherText}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'auto', label: t.auto },
                  { id: 'clear', label: t.clear },
                  { id: 'storm', label: t.storm },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSetWeatherMode(w.id)}
                  className={`py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                    hud.weatherMode === w.id
                      ? 'bg-[#283444] border-[#f5efe2] text-white font-semibold'
                      : 'bg-[#1b2430] hover:bg-[#263242] border-white/10 text-stone-200'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Graphics, Audio, Look Sensitivity, Touch Size & View Distance */}
        <div className="space-y-3">
          <div>
            <div className="text-xs text-stone-300 mb-1.5">{t.graphicsLabel}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'low', label: t.gfxLow },
                  { id: 'medium', label: t.gfxMedium },
                  { id: 'high', label: t.gfxHigh },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSetGraphicsQuality(g.id)}
                  className={`py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                    hud.graphicsQuality === g.id
                      ? 'bg-[#283444] border-[#f5efe2] text-white font-semibold'
                      : 'bg-[#1b2430] hover:bg-[#263242] border-white/10 text-stone-200'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs text-stone-300 mb-1">
                <span>{t.sfxVolume}</span>
                <span className="font-mono-tabular">{Math.round(sfxVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => onSetSfxVolume(Number(e.target.value))}
                className="w-full accent-[#6cc24a] cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs text-stone-300 mb-1">
                <span>{t.ambienceVolume}</span>
                <span className="font-mono-tabular">{Math.round(ambienceVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={ambienceVolume}
                onChange={(e) => onSetAmbienceVolume(Number(e.target.value))}
                className="w-full accent-[#6cc24a] cursor-pointer"
              />
            </div>
          </div>

          {touchEnabled && (
            <div>
              <div className="text-xs text-stone-300 mb-1.5">{t.touchScaleLabel}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: 0.85, label: t.scaleSmall },
                    { val: 1.0, label: t.scaleNormal },
                    { val: 1.15, label: t.scaleLarge },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.val}
                    type="button"
                    onClick={() => onSetTouchScale(s.val)}
                    className={`py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                      Math.abs(touchScale - s.val) < 0.01
                        ? 'bg-[#283444] border-[#f5efe2] text-white font-semibold'
                        : 'bg-[#1b2430] hover:bg-[#263242] border-white/10 text-stone-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="flex justify-between text-xs text-stone-300 mb-1">
              <span>{t.sensitivity}</span>
              <span className="font-mono-tabular">{hud.lookSensitivity.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.05}
              value={hud.lookSensitivity}
              onChange={(e) => onSetLookSensitivity(Number(e.target.value))}
              className="w-full accent-[#6cc24a] cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-stone-300 mb-1">
              <span>{t.viewDistance}</span>
              <span className="font-mono-tabular">
                {renderDistance} {t.chunks}
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={10}
              step={1}
              value={renderDistance}
              onChange={(e) => onSetRenderDistance(Number(e.target.value))}
              className="w-full accent-[#6cc24a] cursor-pointer"
            />
          </div>
        </div>

        {/* Saved Worlds & New World */}
        <div className="pt-3 border-t border-white/10 space-y-2.5">
          <div className="text-xs text-stone-400">
            {t.savedWorlds} ({hud.savedWorlds.length})
          </div>

          <div className="max-h-32 overflow-y-auto voxel-scroll space-y-1">
            {hud.savedWorlds.map((w) => {
              const isActive = w.id === hud.activeWorldId;
              return (
                <div
                  key={w.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-xs ${
                    isActive
                      ? 'bg-[#1f2c3a] border-[#6cc24a]/60'
                      : 'bg-[#171f29] border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-white truncate">
                      {w.name}{' '}
                      {isActive && (
                        <span className="text-[10px] font-mono-tabular text-[#6cc24a]">
                          · {t.active}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-stone-400 truncate">
                      {t.day} {w.dayCount} · {w.seed}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onLoadWorld(w.id)}
                        className="px-2 py-1 rounded bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] text-[11px] font-semibold cursor-pointer"
                      >
                        {t.play}
                      </button>
                    )}
                    {hud.savedWorlds.length > 1 && (
                      <button
                        type="button"
                        title={t.delete}
                        onClick={() => {
                          if (window.confirm(t.confirmDeleteWorld)) onDeleteWorld(w.id);
                        }}
                        className="p-1 rounded bg-[#1d2633] hover:bg-red-900/60 text-stone-300 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.worldName}
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#0c1117] border border-white/15 text-xs text-white focus:outline-none focus:border-[#6cc24a]"
            />
            <input
              type="text"
              value={newSeed}
              onChange={(e) => setNewSeed(e.target.value)}
              placeholder={t.seed}
              className="w-24 px-2.5 py-1.5 rounded bg-[#0c1117] border border-white/15 text-xs text-white focus:outline-none focus:border-[#6cc24a]"
            />
            <button
              type="button"
              onClick={handleCreateWorld}
              className="px-3 py-1.5 rounded bg-[#263242] hover:bg-[#314054] text-xs font-medium text-white cursor-pointer flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.createWorld}</span>
            </button>
          </div>
        </div>

        {/* Explorer Milestones */}
        <div className="pt-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setShowMilestones((v) => !v)}
            className="w-full flex items-center justify-between text-xs text-stone-300 hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>{t.milestonesTitle}</span>
            </span>
            <span className="flex items-center gap-1.5 font-mono-tabular text-[11px] text-amber-300">
              <span>
                {hud.milestones.length} / {ALL_MILESTONES.length}
              </span>
              {showMilestones ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </span>
          </button>

          {showMilestones && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto voxel-scroll pr-0.5">
              {ALL_MILESTONES.map((id) => {
                const done = unlockedSet.has(id);
                const info = milestoneCopy[id];
                return (
                  <div
                    key={id}
                    className={`flex items-start gap-2 px-2.5 py-1.5 rounded border text-[11px] ${
                      done
                        ? 'bg-[#1a2920] border-emerald-500/45 text-stone-100'
                        : 'bg-[#0f151d] border-white/10 text-stone-400'
                    }`}
                  >
                    {done ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-stone-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className={`font-semibold truncate ${done ? 'text-emerald-200' : 'text-stone-300'}`}>
                        {info.title}
                      </div>
                      <div className="text-[10px] leading-tight text-stone-400">{info.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Controls & Controller Guide */}
        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="text-xs text-stone-400">{t.controlsGuideTitle}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            {[
              [t.ctrlMove, t.ctrlMoveDesc],
              [t.ctrlJump, t.ctrlJumpDesc],
              [t.ctrlSprint, t.ctrlSprintDesc],
              [t.ctrlCrouch, t.ctrlCrouchDesc],
              [t.ctrlMine, t.ctrlMineDesc],
              [t.ctrlPlace, t.ctrlPlaceDesc],
              [t.ctrlCamera, t.ctrlCameraDesc],
              [t.ctrlBagPause, t.ctrlBagPauseDesc],
            ].map(([key, desc]) => (
              <div
                key={key}
                className="flex flex-col px-2.5 py-1.5 rounded bg-[#0f151d] border border-white/10"
              >
                <span className="font-mono-tabular font-semibold text-amber-200">{key}</span>
                <span className="text-stone-400">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
