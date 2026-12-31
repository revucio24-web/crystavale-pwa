import React, { useMemo, useState } from 'react';
import { ArrowUpDown, X } from 'lucide-react';
import {
  BLOCKS,
  BlockId,
  CRAFTING_RECIPES,
  PLACEABLE_BLOCK_IDS,
  RecipeCategory,
  compareBlockIdsForSort,
} from '../game/blocks';
import { getBlockIconUrl } from '../game/textures';
import type { HudSnapshot } from '../game/engine';
import { Language, UI_STRINGS, getBlockName } from '../i18n';

interface InventoryModalProps {
  hud: HudSnapshot;
  lang: Language;
  onClose: () => void;
  onSelectSlot: (slotIndex: number) => void;
  onAssignSlot: (slotIndex: number, blockId: BlockId) => void;
  onCraft: (recipeId: string) => void;
  onSortInventory: (scope: 'hotbar' | 'backpack') => void;
  onSwapSlots: (
    areaA: 'hotbar' | 'backpack',
    idxA: number,
    areaB: 'hotbar' | 'backpack',
    idxB: number
  ) => void;
}

type CategoryTab = 'all' | RecipeCategory;

function getStatBadge(id: BlockId, lang: Language): string | null {
  const def = BLOCKS[id];
  if (def.mineSpeed && def.mineSpeed > 1) return `${def.mineSpeed}x`;
  if (def.attackDamage && def.attackDamage > 3) return `${def.attackDamage} DMG`;
  if (def.foodHunger) return `+${def.foodHunger} ${lang === 'de' ? 'Satt' : 'Food'}`;
  if (def.armorValue) return `+${def.armorValue} ${lang === 'de' ? 'Rüst.' : 'Armor'}`;
  if (def.fireImmune) return UI_STRINGS[lang].fireResActive;
  return null;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  hud,
  lang,
  onClose,
  onSelectSlot,
  onAssignSlot,
  onCraft,
  onSortInventory,
  onSwapSlots,
}) => {
  const t = UI_STRINGS[lang];
  const [category, setCategory] = useState<CategoryTab>('all');
  const [creativeSorted, setCreativeSorted] = useState(false);
  const [pendingSlot, setPendingSlot] = useState<{ area: 'hotbar' | 'backpack'; idx: number } | null>(
    null
  );

  const filteredRecipes =
    category === 'all' ? CRAFTING_RECIPES : CRAFTING_RECIPES.filter((r) => r.category === category);

  const catalogItems = useMemo(() => {
    if (!creativeSorted) return PLACEABLE_BLOCK_IDS;
    return [...PLACEABLE_BLOCK_IDS].sort(compareBlockIdsForSort);
  }, [creativeSorted]);

  const handleHotbarSort = () => {
    setPendingSlot(null);
    onSortInventory('hotbar');
    if (hud.mode === 'creative') {
      setCreativeSorted(true);
    }
  };

  const handleBackpackSort = () => {
    setPendingSlot(null);
    onSortInventory('backpack');
  };

  const handleSlotClick = (area: 'hotbar' | 'backpack', idx: number) => {
    if (hud.mode === 'creative') {
      if (area === 'hotbar') onSelectSlot(idx);
      return;
    }

    if (!pendingSlot) {
      const slot = area === 'hotbar' ? hud.hotbar[idx] : hud.backpack[idx];
      if (!slot) {
        if (area === 'hotbar') onSelectSlot(idx);
        return;
      }
      setPendingSlot({ area, idx });
      return;
    }

    if (pendingSlot.area === area && pendingSlot.idx === idx) {
      setPendingSlot(null);
      if (area === 'hotbar') onSelectSlot(idx);
      return;
    }

    onSwapSlots(pendingSlot.area, pendingSlot.idx, area, idx);
    setPendingSlot(null);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4 pointer-events-auto">
      <div className="w-full max-w-2xl rounded-lg bg-[#131922] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              {hud.mode === 'creative' ? t.catalogTitle : t.workbenchTitle}
            </h2>
            <p className="text-xs text-stone-400">
              {hud.mode === 'creative'
                ? `${t.catalogDesc} ${hud.selectedSlot + 1}`
                : t.workbenchDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded bg-[#1d2633] hover:bg-[#273344] text-stone-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Tabs in Survival */}
        {hud.mode === 'survival' && (
          <div className="flex items-center gap-1.5 px-5 pt-3 flex-wrap">
            {(
              [
                { id: 'all', label: t.catAll },
                { id: 'tools', label: t.catTools },
                { id: 'utility', label: t.catUtility },
                { id: 'blocks', label: t.catBlocks },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                  category === tab.id
                    ? 'bg-[#283444] text-white border border-[#f5efe2]/50'
                    : 'bg-[#19212c] hover:bg-[#212c3b] text-stone-300 border border-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-5 max-h-[68vh] overflow-y-auto voxel-scroll">
          {hud.mode === 'creative' ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {catalogItems.map((id) => {
                const name = getBlockName(id, lang);
                const isEquipped = hud.hotbar[hud.selectedSlot]?.blockId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onAssignSlot(hud.selectedSlot, id)}
                    className={`flex flex-col items-center gap-1.5 p-2.5 rounded border transition-colors cursor-pointer ${
                      isEquipped
                        ? 'bg-[#263447] border-[#f5efe2]'
                        : 'bg-[#19212c] hover:bg-[#212c3b] border-white/10'
                    }`}
                  >
                    <img src={getBlockIconUrl(id)} alt={name} className="w-10 h-10 pixelated" />
                    <span className="text-[11px] text-stone-200 text-center leading-tight truncate w-full">
                      {name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredRecipes.map((recipe) => {
                  const outName = getBlockName(recipe.outputId, lang);
                  const badge = getStatBadge(recipe.outputId, lang);
                  const canCraft = recipe.ingredients.every(
                    (ing) => (hud.storage[ing.id] || 0) >= ing.count
                  );
                  return (
                    <div
                      key={recipe.id}
                      className="flex items-center justify-between gap-3 p-3 rounded bg-[#19212c] border border-white/10"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={getBlockIconUrl(recipe.outputId)}
                          alt={outName}
                          className="w-10 h-10 pixelated shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-sm font-semibold text-white truncate">
                            <span className="truncate">{outName}</span>
                            <span className="font-mono-tabular text-stone-400">
                              ×{recipe.outputCount}
                            </span>
                            {badge && (
                              <span className="text-[10px] font-mono-tabular text-amber-300 shrink-0">
                                {badge}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-300 font-mono-tabular mt-0.5">
                            {recipe.ingredients.map((ing, i) => {
                              const have = hud.storage[ing.id] || 0;
                              const ok = have >= ing.count;
                              return (
                                <span key={i} className={ok ? 'text-emerald-400' : 'text-stone-400'}>
                                  {getBlockName(ing.id, lang)} {have}/{ing.count}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canCraft}
                        onClick={() => onCraft(recipe.id)}
                        className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          canCraft
                            ? 'bg-[#6cc24a] hover:bg-[#7dd659] text-[#0c140a] cursor-pointer'
                            : 'bg-[#232d3b] text-stone-500 cursor-not-allowed'
                        }`}
                      >
                        {t.craft}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 18-Slot Backpack Storage in Survival */}
          {hud.mode === 'survival' && (
            <div className="mt-5 pt-4 border-t border-white/10">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-medium text-stone-300">{t.backpack}</div>
                  <div className="text-[11px] text-stone-500">{t.swapHint}</div>
                </div>
                <button
                  type="button"
                  onClick={handleBackpackSort}
                  className="px-2.5 py-1 rounded bg-[#1d2633] hover:bg-[#273344] border border-white/10 text-xs font-medium text-stone-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-amber-300" />
                  <span>{t.sort}</span>
                </button>
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
                {hud.backpack.map((slot, idx) => {
                  const isPicked = pendingSlot?.area === 'backpack' && pendingSlot.idx === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotClick('backpack', idx)}
                      title={slot ? getBlockName(slot.blockId, lang) : ''}
                      className={`relative h-12 rounded flex items-center justify-center border cursor-pointer transition-colors ${
                        isPicked
                          ? 'bg-[#2b3b4e] ring-2 ring-amber-400 border-amber-300'
                          : slot
                            ? 'bg-[#18202a] hover:bg-[#222d3b] border-white/15'
                            : 'bg-[#10161d] hover:bg-[#171f29] border-white/5'
                      }`}
                    >
                      {slot && (
                        <>
                          <img
                            src={getBlockIconUrl(slot.blockId)}
                            alt={getBlockName(slot.blockId, lang)}
                            className="w-8 h-8 pixelated"
                          />
                          <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white">
                            {slot.count}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hotbar Quick Slot Bar */}
          <div className="mt-5 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-medium text-stone-300">{t.activeHotbar}</div>
              <button
                type="button"
                onClick={handleHotbarSort}
                className="px-2.5 py-1 rounded bg-[#1d2633] hover:bg-[#273344] border border-white/10 text-xs font-medium text-stone-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-300" />
                <span>{t.sort}</span>
              </button>
            </div>
            <div className="grid grid-cols-9 gap-1.5">
              {hud.hotbar.map((slot, idx) => {
                const isPicked = pendingSlot?.area === 'hotbar' && pendingSlot.idx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSlotClick('hotbar', idx)}
                    title={slot ? getBlockName(slot.blockId, lang) : ''}
                    className={`relative h-12 rounded flex items-center justify-center border cursor-pointer transition-colors ${
                      isPicked
                        ? 'bg-[#2b3b4e] ring-2 ring-amber-400 border-amber-300'
                        : idx === hud.selectedSlot
                          ? 'bg-[#283444] border-[#f5efe2]'
                          : 'bg-[#18202a] hover:bg-[#222d3b] border-white/10'
                    }`}
                  >
                    <span className="absolute top-0.5 left-1 text-[10px] font-mono-tabular text-stone-400">
                      {idx + 1}
                    </span>
                    {slot && (
                      <>
                        <img
                          src={getBlockIconUrl(slot.blockId)}
                          alt={getBlockName(slot.blockId, lang)}
                          className="w-8 h-8 pixelated"
                        />
                        {hud.mode === 'survival' && (
                          <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white">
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
      </div>
    </div>
  );
};
