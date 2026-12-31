import React, { useEffect, useRef, useState } from 'react';
import { Compass, MapPin, Plus, Trash2 } from 'lucide-react';
import type { MinimapData, Waypoint } from '../game/engine';
import type { Language } from '../i18n';

interface MinimapProps {
  lang: Language;
  data: MinimapData;
  playerCoords: { x: number; y: number; z: number };
  waypoints: Waypoint[];
  onAddWaypoint: (label?: string) => void;
  onRemoveWaypoint: (id: string) => void;
  onTeleportWaypoint: (id: string) => void;
}

export const Minimap: React.FC<MinimapProps> = ({
  lang,
  data,
  playerCoords,
  waypoints,
  onAddWaypoint,
  onRemoveWaypoint,
  onTeleportWaypoint,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [labelInput, setLabelInput] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const n = data.size;
    const cellW = w / n;
    const cellH = h / n;

    ctx.clearRect(0, 0, w, h);

    // Terrain pixels
    for (let rz = 0; rz < n; rz++) {
      for (let rx = 0; rx < n; rx++) {
        ctx.fillStyle = data.grid[rz * n + rx] || '#374151';
        ctx.fillRect(
          Math.floor(rx * cellW),
          Math.floor(rz * cellH),
          Math.ceil(cellW),
          Math.ceil(cellH)
        );
      }
    }

    const halfWorld = (n * data.step) / 2;
    const cx = w / 2;
    const cy = h / 2;

    // Waypoint markers
    for (const wp of waypoints) {
      const dx = wp.x - playerCoords.x;
      const dz = wp.z - playerCoords.z;
      const clampedX = Math.max(-halfWorld + 2, Math.min(halfWorld - 2, dx));
      const clampedZ = Math.max(-halfWorld + 2, Math.min(halfWorld - 2, dz));
      const px = cx + (clampedX / halfWorld) * (w / 2);
      const py = cy + (clampedZ / halfWorld) * (h / 2);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 3.5, py - 3.5, 7, 7);
      ctx.fillStyle = wp.color;
      ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    }

    // Mob markers
    for (const m of data.mobs) {
      const px = cx + (m.dx / halfWorld) * (w / 2);
      const py = cy + (m.dz / halfWorld) * (h / 2);
      ctx.beginPath();
      ctx.arc(px, py, m.isBoss ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fillStyle = m.isBoss
        ? '#f43f5e'
        : m.hostile
          ? '#ef4444'
          : m.tamed
            ? '#4ade80'
            : '#f8fafc';
      ctx.fill();
    }

    // Center player facing arrow (north is -Z, player forward is (-sin(yaw), -cos(yaw)))
    const fx = -Math.sin(data.playerYaw);
    const fz = -Math.cos(data.playerYaw);
    const angle = Math.atan2(fz, fx);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.2, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }, [data, playerCoords, waypoints]);

  return (
    <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
      <div className="relative rounded-md bg-[#11161d]/92 border border-white/15 p-1 shadow-xl">
        <canvas
          ref={canvasRef}
          width={116}
          height={116}
          className="block w-[100px] h-[100px] sm:w-[116px] sm:h-[116px] rounded-sm"
        />
        <span className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-mono-tabular font-bold text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] pointer-events-none">
          N
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.currentTarget.blur();
            onAddWaypoint();
          }}
          title={lang === 'de' ? 'Wegpunkt setzen (B)' : 'Drop Waypoint (B)'}
          className="h-7 px-2 rounded bg-[#141a22]/92 hover:bg-[#1f2834] text-stone-100 border border-white/15 flex items-center gap-1 text-[11px] font-medium cursor-pointer"
        >
          <MapPin className="w-3 h-3 text-amber-400" />
          <span>{lang === 'de' ? 'Punkt (B)' : 'Mark (B)'}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.currentTarget.blur();
            setExpanded((v) => !v);
          }}
          title={lang === 'de' ? 'Wegpunkte' : 'Waypoints'}
          className="h-7 px-2 rounded bg-[#141a22]/92 hover:bg-[#1f2834] text-stone-100 border border-white/15 flex items-center gap-1 text-[11px] font-mono-tabular cursor-pointer"
        >
          <Compass className="w-3 h-3 text-sky-400" />
          <span>{waypoints.length}</span>
        </button>
      </div>

      {expanded && (
        <div className="w-56 rounded-md bg-[#131922] border border-white/15 p-2.5 shadow-2xl space-y-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAddWaypoint(labelInput);
              setLabelInput('');
            }}
            className="flex gap-1"
          >
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder={lang === 'de' ? 'Neuer Wegpunkt...' : 'New waypoint...'}
              className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0c1117] border border-white/15 text-[11px] text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-[#11161d] text-[11px] font-semibold cursor-pointer flex items-center"
            >
              <Plus className="w-3 h-3" />
            </button>
          </form>

          <div className="max-h-36 overflow-y-auto voxel-scroll space-y-1">
            {waypoints.map((wp) => {
              const dist = Math.round(Math.hypot(wp.x - playerCoords.x, wp.z - playerCoords.z));
              return (
                <div
                  key={wp.id}
                  className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#1a222e] border border-white/10 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onTeleportWaypoint(wp.id);
                      setExpanded(false);
                    }}
                    className="flex items-center gap-1.5 min-w-0 text-left flex-1 hover:text-amber-300 text-stone-100 cursor-pointer"
                    title={lang === 'de' ? 'Zum Wegpunkt reisen' : 'Teleport to Waypoint'}
                  >
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: wp.color }}
                    />
                    <span className="truncate font-medium">{wp.label}</span>
                    <span className="font-mono-tabular text-stone-400 ml-auto shrink-0">
                      {dist}m
                    </span>
                  </button>
                  {wp.id !== 'camp' && (
                    <button
                      type="button"
                      onClick={() => onRemoveWaypoint(wp.id)}
                      className="text-stone-400 hover:text-red-400 cursor-pointer shrink-0"
                      title={lang === 'de' ? 'Wegpunkt löschen' : 'Delete Waypoint'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
