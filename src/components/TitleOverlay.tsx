import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import type { GameMode, WorldSaveMeta } from '../game/engine';
import { Language, UI_STRINGS } from '../i18n';

interface TitleOverlayProps {
  lang: Language;
  initialMode: GameMode;
  currentSeed: string;
  activeWorldId: string;
  savedWorlds: WorldSaveMeta[];
  onChangeLanguage: (lang: Language) => void;
  onStart: (mode: GameMode) => void;
  onLoadWorld: (worldId: string) => void;
  onCreateWorld: (name: string, seed: string, mode: GameMode) => void;
  onRenameWorld: (worldId: string, newName: string) => void;
  onDeleteWorld: (worldId: string) => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  lang,
  initialMode,
  currentSeed,
  activeWorldId,
  savedWorlds,
  onChangeLanguage,
  onStart,
  onLoadWorld,
  onCreateWorld,
  onRenameWorld,
  onDeleteWorld,
}) => {
  const t = UI_STRINGS[lang];
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [showWorlds, setShowWorlds] = useState(false);
  const [newNameInput, setNewNameInput] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStart(mode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onStart]);

  const handleCreate = () => {
    const cleanSeed = seedInput.trim() || `crysta-${Math.floor(1000 + Math.random() * 9000)}`;
    const cleanName = newNameInput.trim() || `${t.newWorld} ${savedWorlds.length + 1}`;
    onCreateWorld(cleanName, cleanSeed, mode);
    setNewNameInput('');
    setSeedInput('');
    setShowWorlds(false);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-auto bg-gradient-to-t from-[#0b1016]/85 via-[#0b1016]/25 to-[#0b1016]/45 overflow-y-auto">
      {/* Top quiet header + EN/DE Language Switch */}
      <div className="flex items-center justify-between text-xs text-stone-300/85 font-mono-tabular gap-3">
        <span>{t.sandboxSubtitle}</span>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">
            {t.seed} · {currentSeed}
          </span>
          <div className="inline-flex items-center p-0.5 rounded bg-[#121820]/90 border border-white/15">
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                lang === 'en' ? 'bg-[#f5efe2] text-[#10161c]' : 'text-stone-300 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('de')}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                lang === 'de' ? 'bg-[#f5efe2] text-[#10161c]' : 'text-stone-300 hover:text-white'
              }`}
            >
              DE
            </button>
          </div>
        </div>
      </div>

      {/* Main focal lockup over calm negative space */}
      <div className="max-w-xl my-auto py-4">
        {/* Bespoke inline SVG Title Lockup */}
        <div className="mb-5">
          <svg
            viewBox="0 0 500 92"
            className="w-full max-w-[460px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            aria-label="Crystavale"
          >
            {/* Crystal-Monolith Emblem */}
            <g transform="translate(6, 10)">
              <polygon points="10,30 28,18 33,24 23,36 23,60 10,50" fill="#475569" />
              <polygon points="39,24 44,18 62,30 62,50 49,60 49,36" fill="#334155" />
              <polygon points="36,4 23,34 36,68 49,34" fill="#22d3ee" />
              <polygon points="36,4 36,68 49,34" fill="#06b6d4" />
              <polygon points="36,12 29,34 36,52 43,34" fill="#a5f3fc" opacity="0.8" />
              <polygon points="10,20 20,14 30,20 20,26" fill="#f472b6" />
              <rect x="52" y="18" width="6" height="8" rx="1" fill="#fbbf24" />
            </g>
            {/* Sculpted Wordmark */}
            <text
              x="90"
              y="56"
              fill="#f7f4ec"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="4"
            >
              CRYSTAVALE
            </text>
            <rect x="92" y="68" width="144" height="3" fill="#22d3ee" />
          </svg>
        </div>

        <p className="text-stone-200/90 text-sm md:text-base leading-relaxed max-w-md mb-6">
          {t.titleDesc}
        </p>

        {/* Mode Segmented Control */}
        <div className="inline-flex items-center gap-1 p-1 rounded-md bg-[#121820]/95 border border-white/15 mb-5">
          <button
            type="button"
            onClick={() => setMode('survival')}
            className={`px-4 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'survival'
                ? 'bg-[#6cc24a] text-[#0c140a] font-semibold'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            {t.survival}
          </button>
          <button
            type="button"
            onClick={() => setMode('creative')}
            className={`px-4 py-2 text-sm font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'creative'
                ? 'bg-[#eab308] text-[#171204] font-semibold'
                : 'text-stone-300 hover:text-white'
            }`}
          >
            {t.creative}
          </button>
        </div>

        {/* Primary CTA + Worlds Drawer toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onStart(mode)}
            className="px-7 py-3 rounded-md bg-[#f5efe2] hover:bg-white text-[#10161c] font-display font-bold text-base tracking-wide transition-transform active:scale-[0.98] shadow-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            {t.enterWorld}
          </button>

          <button
            type="button"
            onClick={() => setShowWorlds((v) => !v)}
            className="px-4 py-3 rounded-md bg-[#151c24]/90 hover:bg-[#1e2833] text-stone-200 border border-white/15 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showWorlds ? t.hideWorlds : `${t.savedWorlds} (${savedWorlds.length})`}
          </button>
        </div>

        {/* Multi-World Manager Drawer */}
        {showWorlds && (
          <div className="mt-4 p-3.5 rounded-md bg-[#121820]/95 border border-white/15 space-y-3 max-w-lg">
            <div className="max-h-44 overflow-y-auto voxel-scroll space-y-1.5">
              {savedWorlds.map((w) => {
                const isActive = w.id === activeWorldId;
                const isEditing = editingId === w.id;
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded border text-xs ${
                      isActive
                        ? 'bg-[#1f2c3a] border-[#6cc24a]/60'
                        : 'bg-[#171f29] border-white/10'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editingName.trim()) {
                                onRenameWorld(w.id, editingName.trim());
                                setEditingId(null);
                              }
                            }}
                            className="w-full px-2 py-0.5 rounded bg-[#0b1016] border border-white/20 text-white text-xs focus:outline-none focus:border-[#6cc24a]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingName.trim()) onRenameWorld(w.id, editingName.trim());
                              setEditingId(null);
                            }}
                            className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white truncate">{w.name}</span>
                            {isActive && (
                              <span className="text-[10px] font-mono-tabular text-[#6cc24a] shrink-0">
                                {t.active}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-stone-400 truncate">
                            {t.day} {w.dayCount} · {w.mode === 'creative' ? t.creative : t.survival}{' '}
                            · {w.seed}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onLoadWorld(w.id)}
                          className="px-2.5 py-1 rounded bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] font-semibold cursor-pointer"
                        >
                          {t.play}
                        </button>
                      )}
                      <button
                        type="button"
                        title={t.rename}
                        onClick={() => {
                          setEditingId(w.id);
                          setEditingName(w.name);
                        }}
                        className="p-1.5 rounded bg-[#1d2633] hover:bg-[#273344] text-stone-300 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {savedWorlds.length > 1 && (
                        <button
                          type="button"
                          title={t.delete}
                          onClick={() => {
                            if (window.confirm(t.confirmDeleteWorld)) onDeleteWorld(w.id);
                          }}
                          className="p-1.5 rounded bg-[#1d2633] hover:bg-red-900/60 text-stone-300 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Create New World Row */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newNameInput}
                onChange={(e) => setNewNameInput(e.target.value)}
                placeholder={t.worldName}
                className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded bg-[#0b1016] border border-white/15 text-xs text-white focus:outline-none focus:border-[#6cc24a]"
              />
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder={t.worldSeedPlaceholder}
                className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded bg-[#0b1016] border border-white/15 text-xs text-white focus:outline-none focus:border-[#6cc24a]"
              />
              <button
                type="button"
                onClick={handleCreate}
                className="px-3 py-1.5 rounded bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] text-xs font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.createWorld}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Single flat control-hint line */}
      <div className="text-xs text-stone-300/85 font-mono-tabular tracking-wide">
        {t.controlsHint}
      </div>
    </div>
  );
};
