import React from 'react';
import {
  Activity,
  ArrowUpCircle,
  Award,
  Backpack,
  Eye,
  Flame,
  Gamepad2,
  Map as MapIcon,
  Pause,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { BlockId } from '../game/blocks';
import { getBlockIconUrl } from '../game/textures';
import { ALL_MILESTONES, type HudSnapshot, type MilestoneId } from '../game/engine';
import { Language, UI_STRINGS, getBiomeLabel, getBlockName, getWeatherLabel } from '../i18n';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  lang: Language;
  muted: boolean;
  touchEnabled: boolean;
  showMinimap: boolean;
  showGoalHint: boolean;
  onToggleMute: () => void;
  onToggleMinimap: () => void;
  onToggleDebug: () => void;
  onDismissGoalHint: () => void;
  onOpenInventory: () => void;
  onPause: () => void;
  onSelectSlot: (idx: number) => void;
  onAddWaypoint: (label?: string) => void;
  onRemoveWaypoint: (id: string) => void;
  onTeleportWaypoint: (id: string) => void;
}

const VitalityCrystalIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" aria-hidden="true">
    <polygon points="8,1 14,8 8,15 2,8" fill="#064e3b" />
    <polygon points="8,2 13,8 8,14 3,8" fill="#10b981" />
    <polygon points="8,4 10,8 8,12 6,8" fill="#a7f3d0" />
  </svg>
);

const EnergyPrismIcon: React.FC = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" aria-hidden="true">
    <polygon points="8,1 13,5 12,13 8,15 4,13 3,5" fill="#451a03" />
    <polygon points="8,2 12,5 11,12 8,14 5,12 4,5" fill="#f59e0b" />
    <polygon points="8,4 10,7 8,11 6,7" fill="#fef08a" />
  </svg>
);

interface SegmentedMeterProps {
  value: number;
  max: number;
  title: string;
  fillClass: string;
  icon: React.ReactNode;
}

const SegmentedMeter: React.FC<SegmentedMeterProps> = ({ value, max, title, fillClass, icon }) => {
  const segments = 10;
  const perSeg = max / segments;
  return (
    <div
      className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#11161d]/88 border border-white/15 shadow-md"
      title={`${title}: ${value}/${max}`}
      aria-label={`${title}: ${value} / ${max}`}
    >
      {icon}
      <div className="flex items-center gap-0.5">
        {Array.from({ length: segments }).map((_, idx) => {
          const segStart = idx * perSeg;
          const ratio = Math.max(0, Math.min(1, (value - segStart) / perSeg));
          return (
            <div
              key={idx}
              className="w-2.5 sm:w-3 h-2 rounded-[2px] bg-[#0a0f14] border border-white/10 overflow-hidden"
            >
              {ratio > 0 && (
                <div
                  className={`h-full ${fillClass} transition-[width] duration-100`}
                  style={{ width: `${Math.round(ratio * 100)}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
      <span className="text-[10px] font-mono-tabular font-semibold text-stone-200 leading-none min-w-[2.1rem] text-right">
        {value}/{max}
      </span>
    </div>
  );
};

const CelestialDial: React.FC<{ timeOfDay: number }> = ({ timeOfDay }) => {
  const angle = (timeOfDay - 0.25) * Math.PI * 2;
  const sunYVal = Math.sin(angle);
  const sunXVal = Math.cos(angle);

  const sunX = 16 - sunXVal * 9.5;
  const sunY = 17 - sunYVal * 9.5;
  const moonX = 16 + sunXVal * 9.5;
  const moonY = 17 + sunYVal * 9.5;

  const dayFactor = Math.max(0, Math.min(1, (sunYVal + 0.15) / 0.45));
  const twilightFactor = Math.max(0, 1 - Math.abs(sunYVal) * 3.6);

  const skyColor =
    dayFactor > 0.65
      ? '#3898ec'
      : twilightFactor > 0.35
        ? '#c96f49'
        : '#111c33';

  const phaseLabel =
    sunYVal > 0.35
      ? 'Daytime'
      : sunYVal > -0.15
        ? sunXVal > 0
          ? 'Dawn'
          : 'Dusk'
        : 'Nighttime';

  return (
    <svg
      viewBox="0 0 32 32"
      className="w-8 h-8 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
      role="img"
      aria-label={`Time of day: ${phaseLabel}`}
    >
      <defs>
        <clipPath id="celestial-dial-sky">
          <circle cx="16" cy="16" r="13.5" />
        </clipPath>
      </defs>

      <circle
        cx="16"
        cy="16"
        r="15"
        fill="#11161d"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />

      <g clipPath="url(#celestial-dial-sky)">
        <rect x="0" y="0" width="32" height="32" fill={skyColor} />

        {twilightFactor > 0.1 && (
          <rect
            x="0"
            y="14"
            width="32"
            height="6"
            fill="#f59e0b"
            opacity={twilightFactor * 0.45}
          />
        )}

        {dayFactor < 0.6 && (
          <g fill="#e2e8f0" opacity={(1 - dayFactor) * 0.85}>
            <rect x="7" y="7" width="1.2" height="1.2" />
            <rect x="22" y="6" width="1.2" height="1.2" />
            <rect x="14" y="5" width="1" height="1" />
            <rect x="25" y="13" width="1" height="1" />
            <rect x="6" y="14" width="1" height="1" />
          </g>
        )}

        <g transform={`translate(${sunX.toFixed(2)}, ${sunY.toFixed(2)})`}>
          <rect x="-4" y="-4" width="8" height="8" rx="1" fill="#fde047" opacity="0.28" />
          <rect x="-2.6" y="-2.6" width="5.2" height="5.2" fill="#facc15" />
          <rect x="-1.4" y="-1.4" width="2.8" height="2.8" fill="#fef9c3" />
        </g>

        <g transform={`translate(${moonX.toFixed(2)}, ${moonY.toFixed(2)})`}>
          <circle cx="0" cy="0" r="2.8" fill="#e2e8f0" />
          <circle cx="1.2" cy="-0.8" r="2.3" fill={skyColor} />
        </g>

        <rect x="0" y="20" width="32" height="12" fill="#182218" />
        <rect x="0" y="19.5" width="32" height="1.5" fill="#3a6332" />
      </g>

      <line x1="3" y1="20" x2="29" y2="20" stroke="rgba(255,255,255,0.16)" strokeWidth="0.75" />
    </svg>
  );
};

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  lang,
  muted,
  touchEnabled,
  showMinimap,
  showGoalHint,
  onToggleMute,
  onToggleMinimap,
  onToggleDebug,
  onDismissGoalHint,
  onOpenInventory,
  onPause,
  onSelectSlot,
  onAddWaypoint,
  onRemoveWaypoint,
  onTeleportWaypoint,
}) => {
  const t = UI_STRINGS[lang];
  const activeSlot = hud.hotbar[hud.selectedSlot];
  const biomeText = getBiomeLabel(hud.biome, lang);
  const weatherText = getWeatherLabel(hud.weather, hud.weatherLabel === 'Overcast', lang);
  const targetBlockText = hud.targetBlockId
    ? getBlockName(hud.targetBlockId, lang)
    : hud.targetBlockName;
  const arrowCount = hud.storage[BlockId.Arrow] || 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Damage Flash Vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="absolute inset-0 bg-red-600/45 transition-opacity duration-75"
          style={{ opacity: hud.damageFlash * 0.65 }}
        />
      )}

      {/* Underwater Tint */}
      {hud.isUnderwater && <div className="absolute inset-0 bg-sky-700/30" />}

      {/* Top-Left Clean Unboxed Metadata + Celestial Time Indicator + Optional Goal Hint & Debug Overlay */}
      <div
        style={{
          top: 'calc(1rem + var(--safe-top))',
          left: 'calc(1.25rem + var(--safe-left))',
        }}
        className="absolute flex flex-col items-start gap-2.5 max-w-[calc(100vw-2.5rem)]"
      >
        <div className="flex items-start gap-2.5 pr-52 sm:pr-72 text-xs font-mono-tabular text-stone-100 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
          <CelestialDial timeOfDay={hud.timeOfDay} />
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-white">
                {t.day} {hud.dayCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>{hud.timeString}</span>
              <span aria-hidden="true">·</span>
              <span>{biomeText}</span>
              <span aria-hidden="true">·</span>
              <span>{weatherText}</span>
            </div>
            <div className="text-stone-200/85 flex items-center flex-wrap gap-x-1">
              <span>
                X {hud.coords.x} · Y {hud.coords.y} · Z {hud.coords.z} · {hud.facingLabel} ·{' '}
                {hud.mode === 'creative'
                  ? hud.isFlying
                    ? `${t.creative} · ${t.flying}`
                    : t.creative
                  : hud.isFlying
                    ? `${t.survival} · ${t.flying}`
                    : t.survival}
              </span>
              {hud.mode === 'survival' && hud.armor > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-sky-300">
                  <Shield className="w-3 h-3" /> {hud.armor}
                </span>
              )}
              {hud.mode === 'survival' && hud.fireImmune && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-amber-300">
                  <Flame className="w-3 h-3" /> {t.fireResActive}
                </span>
              )}
              {hud.inAbyss && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-purple-300">
                  <Sparkles className="w-3 h-3" /> {t.abyssRealm}
                </span>
              )}
              {hud.buffs.speed > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-cyan-300">
                  <Zap className="w-3 h-3" /> {t.buffSpeed} {hud.buffs.speed}s
                </span>
              )}
              {hud.buffs.jump > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-emerald-300">
                  <ArrowUpCircle className="w-3 h-3" /> {t.buffJump} {hud.buffs.jump}s
                </span>
              )}
              {hud.buffs.nightVision > 0 && (
                <span className="inline-flex items-center gap-0.5 ml-1.5 text-indigo-300">
                  <Eye className="w-3 h-3" /> {t.buffNightVision} {hud.buffs.nightVision}s
                </span>
              )}
              {hud.gamepadConnected && (
                <span
                  title={hud.gamepadName || t.gamepadLabel}
                  className="inline-flex items-center gap-1 ml-1.5 text-emerald-300"
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
            {hud.targetMobLabel ? (
              <div className="text-emerald-300/95 mt-0.5">
                {t.target} · {hud.targetMobLabel}
              </div>
            ) : (
              targetBlockText && (
                <div className="text-amber-200/95 mt-0.5">
                  {t.target} · {targetBlockText}
                </div>
              )
            )}
            {hud.targetInteractHint && (
              <div className="text-sky-300/95">{hud.targetInteractHint}</div>
            )}
          </div>
        </div>

        {showGoalHint &&
          !hud.debugOpen &&
          (() => {
            const unlocked = new Set(hud.milestones);
            const nextMs = ALL_MILESTONES.find((id) => !unlocked.has(id));
            if (!nextMs) return null;
            const msTitle: Record<MilestoneId, string> = {
              first_harvest: t.msFirstHarvest,
              iron_age: t.msIronAge,
              diamond_finder: t.msDiamondFinder,
              master_chef: t.msMasterChef,
              beast_tamer: t.msBeastTamer,
              architect: t.msArchitect,
              arcane_scholar: t.msArcaneScholar,
              abyss_walker: t.msAbyssWalker,
              dreadlord_slayer: t.msDreadlordSlayer,
              village_friend: t.msVillageFriend,
            };
            const msDesc: Record<MilestoneId, string> = {
              first_harvest: t.msFirstHarvestDesc,
              iron_age: t.msIronAgeDesc,
              diamond_finder: t.msDiamondFinderDesc,
              master_chef: t.msMasterChefDesc,
              beast_tamer: t.msBeastTamerDesc,
              architect: t.msArchitectDesc,
              arcane_scholar: t.msArcaneScholarDesc,
              abyss_walker: t.msAbyssWalkerDesc,
              dreadlord_slayer: t.msDreadlordSlayerDesc,
              village_friend: t.msVillageFriendDesc,
            };
            return (
              <div className="pointer-events-auto flex items-center gap-2 rounded-md bg-[#11161d]/82 border border-amber-400/25 px-2.5 py-1.5 text-[11px] text-stone-100 shadow-lg max-w-[calc(100vw-9.5rem)] sm:max-w-[260px]">
                <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-200 leading-tight">
                    <span className="truncate">{t.nextGoalLabel}: {msTitle[nextMs]}</span>
                    <span className="font-mono-tabular text-[10px] text-stone-400 shrink-0">
                      {hud.milestones.length}/{ALL_MILESTONES.length}
                    </span>
                  </div>
                  <div className="text-[10px] text-stone-300/90 leading-tight truncate">
                    {msDesc[nextMs]}
                  </div>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onDismissGoalHint();
                  }}
                  aria-label={t.showGoalBanner}
                  className="p-0.5 rounded hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })()}

        {hud.debugOpen && (
          <section
            aria-label={t.debugTitle}
            className="w-[min(352px,calc(100vw-2.5rem))] rounded-md bg-[#0e141c]/88 backdrop-blur-sm border border-white/15 px-3.5 py-2.5 text-[11px] font-mono-tabular text-stone-100 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
              <span className="font-semibold text-white tracking-wide">{t.debugTitle}</span>
              <span className="text-stone-400">
                {hud.inAbyss ? t.abyssRealm : t.overworldRealm}
              </span>
            </div>

            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 leading-relaxed">
              <dt className="text-stone-400">{t.debugFps}</dt>
              <dd
                className={`text-right font-medium ${
                  hud.debug.fps >= 50
                    ? 'text-emerald-300'
                    : hud.debug.fps >= 25
                      ? 'text-amber-300'
                      : 'text-rose-300'
                }`}
              >
                {hud.debug.fps} fps · {hud.debug.frameTimeMs.toFixed(1)} ms
              </dd>

              <dt className="text-stone-400">{t.debugMemory}</dt>
              <dd className="text-right text-stone-100">
                {hud.debug.heapUsedMB !== null
                  ? `${hud.debug.heapUsedMB.toFixed(1)} / ${hud.debug.heapTotalMB?.toFixed(1)} MB (max ${hud.debug.heapLimitMB?.toFixed(0)} MB)`
                  : t.debugMemoryNa}
              </dd>

              <dt className="text-stone-400">{t.debugGpu}</dt>
              <dd className="text-right text-stone-200">
                {hud.debug.geometries} geo · {hud.debug.textures} tex
              </dd>

              <dt className="text-stone-400">{t.debugRender}</dt>
              <dd className="text-right text-stone-200">
                {hud.debug.drawCalls} calls · {hud.debug.triangles.toLocaleString()} tris ·{' '}
                {hud.debug.loadedChunks} chunks
              </dd>

              <dt className="text-stone-400 pt-1 border-t border-white/10">{t.debugCoords}</dt>
              <dd className="text-right text-stone-100 pt-1 border-t border-white/10">
                {hud.debug.exactCoords.x.toFixed(2)} / {hud.debug.exactCoords.y.toFixed(2)} /{' '}
                {hud.debug.exactCoords.z.toFixed(2)} · {hud.debug.speed.toFixed(1)} m/s
              </dd>

              <dt className="text-stone-400">{t.debugChunk}</dt>
              <dd className="text-right text-stone-200">
                ({hud.debug.chunkCoords.cx}, {hud.debug.chunkCoords.cz}) [{hud.debug.chunkCoords.lx},{' '}
                {hud.debug.chunkCoords.lz}] · {hud.debug.yawDeg}° / {hud.debug.pitchDeg}°{' '}
                {hud.facingLabel}
              </dd>

              <dt className="text-stone-400 pt-1 border-t border-white/10">{t.debugBiome}</dt>
              <dd className="text-right text-stone-100 pt-1 border-t border-white/10">
                {biomeText} ({hud.debug.biomeId}) · Y {hud.debug.terrainHeight}
              </dd>

              <dt className="text-stone-400">{t.debugClimate}</dt>
              <dd className="text-right text-stone-200">
                T {hud.debug.biomeTemp.toFixed(2)} · C {hud.debug.biomeCherry.toFixed(2)} ·{' '}
                {hud.debug.entities} mobs
              </dd>
            </dl>
          </section>
        )}
      </div>

      {/* Top-Right Compact Action Cluster + Minimap */}
      <div
        style={{
          top: 'calc(1rem + var(--safe-top))',
          right: 'calc(1.25rem + var(--safe-right))',
        }}
        className="absolute flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenInventory();
            }}
            title={t.bag}
            className="h-9 px-3 rounded bg-[#141a22]/90 hover:bg-[#1f2834] text-stone-100 border border-white/15 flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          >
            <Backpack className="w-4 h-4" />
            <span className="whitespace-nowrap hidden sm:inline">{t.bag}</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMinimap();
            }}
            title="Minimap"
            aria-pressed={showMinimap}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer ${
              showMinimap
                ? 'bg-[#1f2834] text-amber-300 border-amber-400/35'
                : 'bg-[#141a22]/90 hover:bg-[#1f2834] text-stone-400 border-white/15'
            }`}
          >
            <MapIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDebug();
            }}
            title={t.debugToggle}
            aria-label={t.debugToggle}
            aria-pressed={hud.debugOpen}
            className={`w-9 h-9 rounded border flex items-center justify-center cursor-pointer ${
              hud.debugOpen
                ? 'bg-[#1f2834] text-emerald-300 border-emerald-400/40'
                : 'bg-[#141a22]/90 hover:bg-[#1f2834] text-stone-400 border-white/15'
            }`}
          >
            <Activity className="w-4 h-4" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            title={t.audio}
            className="w-9 h-9 rounded bg-[#141a22]/90 hover:bg-[#1f2834] text-stone-100 border border-white/15 flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-stone-400" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            title="Pause (Esc)"
            className="w-9 h-9 rounded bg-[#141a22]/90 hover:bg-[#1f2834] text-stone-100 border border-white/15 flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {showMinimap && (
          <Minimap
            lang={lang}
            data={hud.minimapData}
            playerCoords={hud.coords}
            waypoints={hud.waypoints}
            onAddWaypoint={onAddWaypoint}
            onRemoveWaypoint={onRemoveWaypoint}
            onTeleportWaypoint={onTeleportWaypoint}
          />
        )}
      </div>

      {/* Toast Banner */}
      {hud.toastMessage && (
        <div
          style={{ top: 'calc(4rem + var(--safe-top))' }}
          className="absolute left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] text-center text-xs font-medium text-amber-200 bg-[#121820]/95 border border-amber-400/30 px-3.5 py-1.5 rounded shadow-lg"
        >
          {hud.toastMessage}
        </div>
      )}

      {/* Pointer Lock / Controls Hint when unlocked (desktop mouse/keyboard only) */}
      {!hud.pointerLocked && !touchEnabled && !hud.gamepadConnected && !hud.toastMessage && (
        <div
          style={{ top: 'calc(4rem + var(--safe-top))' }}
          className="absolute left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] text-center text-xs font-mono-tabular text-stone-100 bg-[#121820]/85 border border-white/15 px-3 py-1 rounded"
        >
          {t.pointerHint}
        </div>
      )}

      {/* Center Crosshair + Mining Progress */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
        <div className="relative w-6 h-6 flex items-center justify-center">
          <div className="w-4 h-[2px] bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
          <div className="absolute h-4 w-[2px] bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
        </div>
        {hud.mineProgress > 0.02 && (
          <div className="mt-2 w-14 h-1.5 bg-black/70 rounded-sm overflow-hidden border border-white/20">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.min(100, Math.round(hud.mineProgress * 100))}%` }}
            />
          </div>
        )}
      </div>

      {/* Bottom-Center Survival Hearts + Hunger + 9-Slot Hotbar */}
      <div
        style={{ bottom: 'calc(0.75rem + var(--safe-bottom))' }}
        className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 sm:gap-2"
      >
        {activeSlot && (
          <div className="text-xs font-medium text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] flex items-center gap-2">
            <span>{getBlockName(activeSlot.blockId, lang)}</span>
            {activeSlot.blockId === BlockId.Bow && hud.mode === 'survival' && (
              <span className="font-mono-tabular text-amber-300">
                ({arrowCount} {t.arrowsLabel})
              </span>
            )}
          </div>
        )}

        {/* Segmented Vitality & Nourishment Bars in Survival Mode */}
        {hud.mode === 'survival' && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <SegmentedMeter
              value={hud.hp}
              max={hud.maxHp}
              title={t.vitalityTitle}
              fillClass={
                hud.hp <= 6
                  ? 'bg-rose-500'
                  : hud.hp <= 12
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
              }
              icon={<VitalityCrystalIcon />}
            />
            <SegmentedMeter
              value={hud.hunger}
              max={20}
              title={t.energyTitle}
              fillClass="bg-amber-400"
              icon={<EnergyPrismIcon />}
            />
          </div>
        )}

        {/* 9-Slot Hotbar */}
        <div className="flex items-center gap-0.5 sm:gap-1 p-1 sm:p-1.5 rounded-md bg-[#11161d]/92 border border-white/15 shadow-2xl pointer-events-auto">
          {hud.hotbar.map((slot, idx) => {
            const isSelected = idx === hud.selectedSlot;
            return (
              <button
                key={idx}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(idx);
                }}
                className={`relative w-9 h-9 sm:w-12 sm:h-12 rounded flex items-center justify-center transition-transform cursor-pointer ${
                  isSelected
                    ? 'bg-[#283444] ring-2 ring-[#f5efe2] -translate-y-0.5'
                    : 'bg-[#18202a] hover:bg-[#202a37] border border-white/10'
                }`}
              >
                <span className="hidden sm:block absolute top-0.5 left-1 text-[10px] font-mono-tabular text-stone-400 leading-none">
                  {idx + 1}
                </span>
                {slot && slot.count > 0 && (
                  <>
                    <img
                      src={getBlockIconUrl(slot.blockId)}
                      alt={getBlockName(slot.blockId, lang)}
                      className="w-6 h-6 sm:w-8 sm:h-8 pixelated pointer-events-none"
                    />
                    {hud.mode === 'survival' && (
                      <span className="absolute bottom-0.5 right-0.5 sm:right-1 text-[10px] sm:text-[11px] font-mono-tabular font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] leading-none">
                        {slot.count}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
