import React from 'react';
import { ArrowUpDown, Flame, FlaskConical, Package, Sparkles, Store, X } from 'lucide-react';
import {
  BREWING_RECIPES,
  BlockId,
  ENCHANT_RECIPES,
  SMELTING_RECIPES,
  TRADER_OFFERS,
  UpgradeKey,
} from '../game/blocks';
import type { ActiveStation, HudSnapshot } from '../game/engine';
import { getBlockIconUrl } from '../game/textures';
import { Language, UI_STRINGS, getBlockName } from '../i18n';

interface BlockStationModalProps {
  hud: HudSnapshot;
  lang: Language;
  station: ActiveStation;
  onClose: () => void;
  onTransferToChest: (hotbarIdx: number) => void;
  onTransferBackpackToChest: (backpackIdx: number) => void;
  onTransferFromChest: (chestIdx: number) => void;
  onSortChest: () => void;
  onSmelt: (recipeId: string) => void;
  onEnchantUpgrade: (key: UpgradeKey) => void;
  onBrewPotion: (recipeId: string) => void;
  onTradeOffer: (offerId: string) => void;
}

export const BlockStationModal: React.FC<BlockStationModalProps> = ({
  hud,
  lang,
  station,
  onClose,
  onTransferToChest,
  onTransferBackpackToChest,
  onTransferFromChest,
  onSortChest,
  onSmelt,
  onEnchantUpgrade,
  onBrewPotion,
  onTradeOffer,
}) => {
  const t = UI_STRINGS[lang];
  const coalCount = hud.storage[BlockId.CoalOre] || 0;
  const plankCount =
    (hud.storage[BlockId.OakPlanks] || 0) +
    (hud.storage[BlockId.BirchPlanks] || 0) +
    (hud.storage[BlockId.SprucePlanks] || 0) +
    (hud.storage[BlockId.CherryPlanks] || 0);

  const stationTitle =
    station.type === 'chest'
      ? t.chestTitle
      : station.type === 'furnace'
        ? t.furnaceTitle
        : station.type === 'enchant'
          ? t.enchantTitle
          : station.type === 'brewing'
            ? t.brewingTitle
            : t.traderTitle;

  const stationSubtitle =
    station.type === 'chest'
      ? t.chestDesc
      : station.type === 'furnace'
        ? `${t.furnaceDesc}: ${coalCount} ${t.coal} · ${plankCount} ${t.planks}`
        : station.type === 'enchant'
          ? t.enchantDesc
          : station.type === 'brewing'
            ? t.brewingDesc
            : t.traderDesc;

  const enchantMeta: Record<UpgradeKey, { name: string; desc: string }> = {
    efficiency: { name: t.upgEfficiency, desc: t.upgEfficiencyDesc },
    sharpness: { name: t.upgSharpness, desc: t.upgSharpnessDesc },
    protection: { name: t.upgProtection, desc: t.upgProtectionDesc },
    fortune: { name: t.upgFortune, desc: t.upgFortuneDesc },
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4 pointer-events-auto">
      <div className="w-full max-w-xl rounded-lg bg-[#131922] border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            {station.type === 'chest' ? (
              <Package className="w-5 h-5 text-amber-400" />
            ) : station.type === 'furnace' ? (
              <Flame className="w-5 h-5 text-orange-400" />
            ) : station.type === 'enchant' ? (
              <Sparkles className="w-5 h-5 text-violet-400" />
            ) : station.type === 'brewing' ? (
              <FlaskConical className="w-5 h-5 text-emerald-400" />
            ) : (
              <Store className="w-5 h-5 text-sky-400" />
            )}
            <div>
              <h2 className="font-display font-bold text-lg text-white">{stationTitle}</h2>
              <p className="text-xs text-stone-400">{stationSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded bg-[#1d2633] hover:bg-[#273344] text-stone-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto voxel-scroll">
          {station.type === 'chest' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs text-stone-400">{t.chestSlots}</div>
                <button
                  type="button"
                  onClick={onSortChest}
                  className="px-2.5 py-1 rounded bg-[#1d2633] hover:bg-[#273344] border border-white/10 text-xs font-medium text-stone-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-amber-300" />
                  <span>{t.sort}</span>
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {station.slots.map((slot, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => slot && onTransferFromChest(idx)}
                    className={`relative h-14 rounded flex items-center justify-center border transition-colors ${
                      slot
                        ? 'bg-[#19212c] hover:bg-[#243040] border-white/15 cursor-pointer'
                        : 'bg-[#0e141b] border-white/5 cursor-default'
                    }`}
                    title={slot ? getBlockName(slot.blockId, lang) : ''}
                  >
                    {slot && (
                      <>
                        <img
                          src={getBlockIconUrl(slot.blockId)}
                          alt={getBlockName(slot.blockId, lang)}
                          className="w-8 h-8 pixelated"
                        />
                        <span className="absolute bottom-0.5 right-1 text-[11px] font-mono-tabular font-bold text-white">
                          {slot.count}
                        </span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {station.type === 'furnace' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SMELTING_RECIPES.map((rec) => {
                const inName = getBlockName(rec.inputId, lang);
                const outName = getBlockName(rec.outputId, lang);
                const haveInput = hud.storage[rec.inputId] || 0;
                const hasFuel = coalCount >= rec.fuelCost || plankCount >= rec.fuelCost * 2;
                const canSmelt = haveInput >= 1 && hasFuel;
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 p-3 rounded bg-[#19212c] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getBlockIconUrl(rec.outputId)}
                        alt={outName}
                        className="w-9 h-9 pixelated shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {outName}{' '}
                          <span className="font-mono-tabular text-stone-400">
                            ×{rec.outputCount}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-stone-400 truncate">
                          <span className={haveInput >= 1 ? 'text-emerald-400' : 'text-stone-400'}>
                            {inName} {haveInput}/1
                          </span>{' '}
                          · {t.fuelCostHint}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canSmelt}
                      onClick={() => onSmelt(rec.id)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        canSmelt
                          ? 'bg-orange-500 hover:bg-orange-400 text-[#11161d] cursor-pointer'
                          : 'bg-[#232d3b] text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {t.smelt}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {station.type === 'enchant' && (
            <div className="grid grid-cols-1 gap-3">
              {ENCHANT_RECIPES.map((rec) => {
                const lvl = hud.upgrades[rec.id] || 0;
                const isMax = lvl >= rec.maxLevel;
                const mult = lvl + 1;
                const canAfford =
                  !isMax &&
                  (hud.mode === 'creative' ||
                    rec.baseCost.every((ing) => (hud.storage[ing.id] || 0) >= ing.count * mult));
                const meta = enchantMeta[rec.id];
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-3 p-3 rounded bg-[#19212c] border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">{meta.name}</span>
                        <span className="text-xs font-mono-tabular text-violet-300">
                          Lv. {lvl}/{rec.maxLevel}
                        </span>
                      </div>
                      <div className="text-xs text-stone-400 mt-0.5">{meta.desc}</div>
                      {!isMax && (
                        <div className="text-[11px] font-mono-tabular text-stone-400 mt-1 flex flex-wrap gap-x-2">
                          {rec.baseCost.map((ing) => {
                            const need = ing.count * mult;
                            const have = hud.storage[ing.id] || 0;
                            const ok = hud.mode === 'creative' || have >= need;
                            return (
                              <span key={ing.id} className={ok ? 'text-emerald-400' : 'text-stone-400'}>
                                {getBlockName(ing.id, lang)} {hud.mode === 'creative' ? need : `${have}/${need}`}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isMax || !canAfford}
                      onClick={() => onEnchantUpgrade(rec.id)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        isMax
                          ? 'bg-[#232d3b] text-violet-300 cursor-default'
                          : canAfford
                            ? 'bg-violet-500 hover:bg-violet-400 text-[#0f131a] cursor-pointer'
                            : 'bg-[#232d3b] text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? t.maxedOut : t.forgeUpgrade}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {station.type === 'brewing' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {BREWING_RECIPES.map((rec) => {
                const outName = getBlockName(rec.outputId, lang);
                const canBrew =
                  hud.mode === 'creative' ||
                  rec.ingredients.every((ing) => (hud.storage[ing.id] || 0) >= ing.count);
                return (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 p-3 rounded bg-[#19212c] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getBlockIconUrl(rec.outputId)}
                        alt={outName}
                        className="w-9 h-9 pixelated shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{outName}</div>
                        <div className="text-[11px] font-mono-tabular text-stone-400 flex flex-wrap gap-x-2">
                          {rec.ingredients.map((ing) => {
                            const have = hud.storage[ing.id] || 0;
                            const ok = hud.mode === 'creative' || have >= ing.count;
                            return (
                              <span key={ing.id} className={ok ? 'text-emerald-400' : 'text-stone-400'}>
                                {getBlockName(ing.id, lang)} {hud.mode === 'creative' ? ing.count : `${have}/${ing.count}`}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canBrew}
                      onClick={() => onBrewPotion(rec.id)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        canBrew
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-[#0c140e] cursor-pointer'
                          : 'bg-[#232d3b] text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {t.brewBtn}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {station.type === 'trader' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TRADER_OFFERS.map((offer) => {
                const giveName = getBlockName(offer.giveId, lang);
                const recvName = getBlockName(offer.receiveId, lang);
                const have = hud.storage[offer.giveId] || 0;
                const canTrade = hud.mode === 'creative' || have >= offer.giveCount;
                return (
                  <div
                    key={offer.id}
                    className="flex items-center justify-between gap-2 p-3 rounded bg-[#19212c] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={getBlockIconUrl(offer.receiveId)}
                        alt={recvName}
                        className="w-9 h-9 pixelated shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {recvName}{' '}
                          <span className="font-mono-tabular text-stone-400">
                            ×{offer.receiveCount}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-stone-400 truncate">
                          {t.giveLabel}:{' '}
                          <span className={canTrade ? 'text-emerald-400' : 'text-stone-400'}>
                            {giveName} {hud.mode === 'creative' ? offer.giveCount : `${have}/${offer.giveCount}`}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canTrade}
                      onClick={() => onTradeOffer(offer.id)}
                      className={`px-3 py-1.5 rounded text-xs font-semibold shrink-0 whitespace-nowrap ${
                        canTrade
                          ? 'bg-sky-500 hover:bg-sky-400 text-[#0c141c] cursor-pointer'
                          : 'bg-[#232d3b] text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {t.tradeBtn}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Player Backpack in Chest mode */}
          {station.type === 'chest' && (
            <div className="pt-4 border-t border-white/10">
              <div className="text-xs text-stone-400 mb-2">{t.yourBackpack}</div>
              <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
                {hud.backpack.map((slot, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => slot && onTransferBackpackToChest(idx)}
                    title={slot ? getBlockName(slot.blockId, lang) : ''}
                    className={`relative h-11 rounded flex items-center justify-center border ${
                      slot
                        ? 'bg-[#18202a] hover:bg-[#243040] border-white/15 cursor-pointer'
                        : 'bg-[#10161d] border-white/5 cursor-default'
                    }`}
                  >
                    {slot && (
                      <>
                        <img
                          src={getBlockIconUrl(slot.blockId)}
                          alt={getBlockName(slot.blockId, lang)}
                          className="w-7 h-7 pixelated"
                        />
                        <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-tabular font-bold text-white">
                          {slot.count}
                        </span>
                      </>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Player Hotbar */}
          <div className="pt-4 border-t border-white/10">
            <div className="text-xs text-stone-400 mb-2">{t.yourHotbar}</div>
            <div className="grid grid-cols-9 gap-1.5">
              {hud.hotbar.map((slot, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => station.type === 'chest' && slot && onTransferToChest(idx)}
                  title={slot ? getBlockName(slot.blockId, lang) : ''}
                  className={`relative h-12 rounded flex items-center justify-center border ${
                    slot && station.type === 'chest'
                      ? 'bg-[#18202a] hover:bg-[#243040] border-white/15 cursor-pointer'
                      : 'bg-[#18202a] border-white/10'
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
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
