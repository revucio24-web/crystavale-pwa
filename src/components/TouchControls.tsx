import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Box, Pickaxe, Wind, Zap } from 'lucide-react';
import { Language, UI_STRINGS } from '../i18n';

interface TouchControlsProps {
  lang: Language;
  isFlying: boolean;
  isCrouching: boolean;
  touchSprintLock: boolean;
  touchScale: number;
  onMove: (x: number, y: number, sprint: boolean) => void;
  onJumpChange: (held: boolean) => void;
  onCrouchToggle: () => void;
  onDescendChange: (held: boolean) => void;
  onFlyToggle: () => void;
  onSprintLockToggle: () => void;
  onMineChange: (held: boolean) => void;
  onPlaceChange: (held: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
}

const MAX_STICK_RADIUS = 38;
const STICK_DEADZONE = 0.12;
const SPRINT_THRESHOLD = 0.85;

function triggerHaptic(ms = 8) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore environments where vibrate is blocked
    }
  }
}

function safeSetPointerCapture(el: Element, pointerId: number) {
  try {
    if (typeof el.setPointerCapture === 'function') {
      el.setPointerCapture(pointerId);
    }
  } catch {
    // Ignore InvalidStateError on synthetic or already-ended pointers
  }
}

function safeReleasePointerCapture(el: Element, pointerId: number) {
  try {
    if (typeof el.hasPointerCapture === 'function' && el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore if pointer is already released
  }
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  lang,
  isFlying,
  isCrouching,
  touchSprintLock,
  touchScale,
  onMove,
  onJumpChange,
  onCrouchToggle,
  onDescendChange,
  onFlyToggle,
  onSprintLockToggle,
  onMineChange,
  onPlaceChange,
  onLookDelta,
}) => {
  const t = UI_STRINGS[lang];
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const jumpPointerId = useRef<number | null>(null);
  const descendPointerId = useRef<number | null>(null);
  const minePointerId = useRef<number | null>(null);
  const placePointerId = useRef<number | null>(null);
  const lastMineLookRef = useRef<{ x: number; y: number } | null>(null);
  const lastPlaceLookRef = useRef<{ x: number; y: number } | null>(null);
  const touchScaleRef = useRef(touchScale);
  touchScaleRef.current = touchScale;

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [sprintZone, setSprintZone] = useState(false);
  const [jumpActive, setJumpActive] = useState(false);
  const [descendActive, setDescendActive] = useState(false);
  const [mineActive, setMineActive] = useState(false);
  const [placeActive, setPlaceActive] = useState(false);

  const callbacksRef = useRef({
    onMove,
    onJumpChange,
    onDescendChange,
    onMineChange,
    onPlaceChange,
    onLookDelta,
  });
  callbacksRef.current = {
    onMove,
    onJumpChange,
    onDescendChange,
    onMineChange,
    onPlaceChange,
    onLookDelta,
  };

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist < 1) {
      setKnobOffset({ x: 0, y: 0 });
      setSprintZone(false);
      callbacksRef.current.onMove(0, 0, false);
      return;
    }

    const effectiveRadius = MAX_STICK_RADIUS * touchScaleRef.current;
    const norm = Math.min(1, dist / effectiveRadius);
    const kx = (dx / dist) * (norm * MAX_STICK_RADIUS);
    const ky = (dy / dist) * (norm * MAX_STICK_RADIUS);
    setKnobOffset({ x: kx, y: ky });

    if (norm < STICK_DEADZONE) {
      setSprintZone(false);
      callbacksRef.current.onMove(0, 0, false);
    } else {
      const adj = (norm - STICK_DEADZONE) / (1 - STICK_DEADZONE);
      const curved = Math.pow(adj, 1.25);
      const nx = (dx / dist) * curved;
      const ny = -(dy / dist) * curved;
      const inSprint = norm > SPRINT_THRESHOLD;
      setSprintZone(inSprint && ny > 0.25);
      callbacksRef.current.onMove(nx, ny, inSprint);
    }
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setStickActive(false);
    setSprintZone(false);
    setKnobOffset({ x: 0, y: 0 });
    callbacksRef.current.onMove(0, 0, false);
  };

  // Prevent mobile browser scroll/overscroll gestures on the joystick pad
  useEffect(() => {
    const pad = padRef.current;
    if (!pad) return;
    const stopTouchGesture = (e: TouchEvent) => {
      e.preventDefault();
    };
    pad.addEventListener('touchstart', stopTouchGesture, { passive: false });
    pad.addEventListener('touchmove', stopTouchGesture, { passive: false });
    return () => {
      pad.removeEventListener('touchstart', stopTouchGesture);
      pad.removeEventListener('touchmove', stopTouchGesture);
    };
  }, []);

  // Global listeners ensure smooth joystick tracking, drag-to-aim while mining,
  // and reliable release even if setPointerCapture is unsupported
  useEffect(() => {
    const onWinPointerMove = (e: PointerEvent) => {
      if (stickPointerId.current === e.pointerId) {
        updateStickFromClient(e.clientX, e.clientY);
      }
      if (minePointerId.current === e.pointerId && lastMineLookRef.current) {
        const dx = e.clientX - lastMineLookRef.current.x;
        const dy = e.clientY - lastMineLookRef.current.y;
        lastMineLookRef.current.x = e.clientX;
        lastMineLookRef.current.y = e.clientY;
        if (dx !== 0 || dy !== 0) {
          callbacksRef.current.onLookDelta(dx, dy);
        }
      }
      if (placePointerId.current === e.pointerId && lastPlaceLookRef.current) {
        const dx = e.clientX - lastPlaceLookRef.current.x;
        const dy = e.clientY - lastPlaceLookRef.current.y;
        lastPlaceLookRef.current.x = e.clientX;
        lastPlaceLookRef.current.y = e.clientY;
        if (dx !== 0 || dy !== 0) {
          callbacksRef.current.onLookDelta(dx, dy);
        }
      }
    };
    const onWinPointerEnd = (e: PointerEvent) => {
      if (stickPointerId.current === e.pointerId) {
        resetStick();
      }
      if (minePointerId.current === e.pointerId) {
        minePointerId.current = null;
        lastMineLookRef.current = null;
        setMineActive(false);
        callbacksRef.current.onMineChange(false);
      }
      if (placePointerId.current === e.pointerId) {
        placePointerId.current = null;
        lastPlaceLookRef.current = null;
        setPlaceActive(false);
        callbacksRef.current.onPlaceChange(false);
      }
      if (jumpPointerId.current === e.pointerId) {
        jumpPointerId.current = null;
        setJumpActive(false);
        callbacksRef.current.onJumpChange(false);
      }
      if (descendPointerId.current === e.pointerId) {
        descendPointerId.current = null;
        setDescendActive(false);
        callbacksRef.current.onDescendChange(false);
      }
    };

    window.addEventListener('pointermove', onWinPointerMove);
    window.addEventListener('pointerup', onWinPointerEnd);
    window.addEventListener('pointercancel', onWinPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerEnd);
      window.removeEventListener('pointercancel', onWinPointerEnd);
      callbacksRef.current.onMove(0, 0, false);
      callbacksRef.current.onJumpChange(false);
      callbacksRef.current.onDescendChange(false);
      callbacksRef.current.onMineChange(false);
      callbacksRef.current.onPlaceChange(false);
    };
  }, []);

  useEffect(() => {
    if (!isFlying && descendPointerId.current !== null) {
      descendPointerId.current = null;
      setDescendActive(false);
      callbacksRef.current.onDescendChange(false);
    }
  }, [isFlying]);

  const showSprintHighlight = sprintZone || (stickActive && touchSprintLock);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Bottom-Left Virtual Analog Movement Stick */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (stickPointerId.current !== null) return;
          stickPointerId.current = e.pointerId;
          safeSetPointerCapture(e.currentTarget, e.pointerId);
          setStickActive(true);
          updateStickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          e.preventDefault();
          safeReleasePointerCapture(e.currentTarget, e.pointerId);
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          safeReleasePointerCapture(e.currentTarget, e.pointerId);
          resetStick();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Movement Joystick"
        style={{
          transform: `scale(${touchScale})`,
          transformOrigin: 'bottom left',
        }}
        className="pointer-events-auto touch-none absolute left-[calc(0.75rem+var(--safe-left))] bottom-[calc(6rem+var(--safe-bottom))] sm:left-[calc(1.5rem+var(--safe-left))] sm:bottom-[calc(3.5rem+var(--safe-bottom))] w-32 h-32 flex items-center justify-center"
      >
        <div
          className={`relative w-28 h-28 rounded-full border flex items-center justify-center transition-colors pointer-events-none ${
            showSprintHighlight
              ? 'bg-[#11161d]/85 border-amber-300/75 ring-2 ring-amber-400/30'
              : stickActive
                ? 'bg-[#11161d]/80 border-white/40'
                : 'bg-[#11161d]/60 border-white/20'
          }`}
        >
          {/* Inner precision ring */}
          <span className="absolute inset-4 rounded-full border border-white/10 pointer-events-none" />

          {/* Subtle cardinal direction ticks */}
          <span className="absolute top-2 w-1 h-2 bg-white/25 rounded-full" />
          <span className="absolute bottom-2 w-1 h-2 bg-white/25 rounded-full" />
          <span className="absolute left-2 w-2 h-1 bg-white/25 rounded-full" />
          <span className="absolute right-2 w-2 h-1 bg-white/25 rounded-full" />

          {/* Movable thumb knob */}
          <div
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
            className={`w-11 h-11 rounded-full border shadow-lg ${
              showSprintHighlight
                ? 'bg-amber-200 border-amber-100'
                : stickActive
                  ? 'bg-[#f5efe2] border-white'
                  : 'bg-[#f5efe2]/85 border-white/50'
            }`}
          />
        </div>
      </div>

      {/* Bottom-Right Action Cluster + Compact Fly/Sprint Toggles */}
      <div
        style={{
          transform: `scale(${touchScale})`,
          transformOrigin: 'bottom right',
        }}
        className="pointer-events-auto touch-none absolute right-[calc(1rem+var(--safe-right))] bottom-[calc(6rem+var(--safe-bottom))] sm:right-[calc(1.5rem+var(--safe-right))] sm:bottom-[calc(2.5rem+var(--safe-bottom))] flex flex-col items-end gap-2"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              onSprintLockToggle();
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={t.touchSprint}
            aria-label={t.touchSprint}
            className={`h-8 px-2.5 rounded-md border flex items-center gap-1 text-[10px] font-medium cursor-pointer touch-none ${
              touchSprintLock
                ? 'bg-[#283444] border-[#fde68a] text-amber-300'
                : 'bg-[#11161d]/75 border-white/20 text-stone-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{t.touchSprint}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              onFlyToggle();
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={t.touchFly}
            aria-label={t.touchFly}
            className={`h-8 px-2.5 rounded-md border flex items-center gap-1 text-[10px] font-medium cursor-pointer touch-none ${
              isFlying
                ? 'bg-[#283444] border-sky-300 text-sky-200'
                : 'bg-[#11161d]/75 border-white/20 text-stone-200'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span>{t.touchFly}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 items-end">
          {/* Mine / Attack (Holdable + Drag to Aim) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(10);
              minePointerId.current = e.pointerId;
              lastMineLookRef.current = { x: e.clientX, y: e.clientY };
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              setMineActive(true);
              onMineChange(true);
            }}
            onPointerUp={(e) => {
              if (minePointerId.current !== e.pointerId) return;
              e.preventDefault();
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              minePointerId.current = null;
              lastMineLookRef.current = null;
              setMineActive(false);
              onMineChange(false);
            }}
            onPointerCancel={(e) => {
              if (minePointerId.current !== e.pointerId) return;
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              minePointerId.current = null;
              lastMineLookRef.current = null;
              setMineActive(false);
              onMineChange(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={t.touchMine}
            aria-label={t.touchMine}
            className={`w-13 h-13 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer touch-none ${
              mineActive
                ? 'bg-[#d97706] border-[#fde68a] text-white'
                : 'bg-[#11161d]/75 border-white/20 text-stone-100 active:bg-[#1f2834]'
            }`}
          >
            <Pickaxe className="w-5 h-5" />
            <span>{t.touchMine}</span>
          </button>

          {/* Place Block / Use (Tap or Hold + Drag to Aim) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              placePointerId.current = e.pointerId;
              lastPlaceLookRef.current = { x: e.clientX, y: e.clientY };
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              setPlaceActive(true);
              onPlaceChange(true);
            }}
            onPointerUp={(e) => {
              if (placePointerId.current !== e.pointerId) return;
              e.preventDefault();
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              placePointerId.current = null;
              lastPlaceLookRef.current = null;
              setPlaceActive(false);
              onPlaceChange(false);
            }}
            onPointerCancel={(e) => {
              if (placePointerId.current !== e.pointerId) return;
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              placePointerId.current = null;
              lastPlaceLookRef.current = null;
              setPlaceActive(false);
              onPlaceChange(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={t.touchPlace}
            aria-label={t.touchPlace}
            className={`w-13 h-13 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer touch-none ${
              placeActive
                ? 'bg-[#283444] border-[#f5efe2] text-white'
                : 'bg-[#11161d]/75 border-white/20 text-stone-100 active:bg-[#273444]'
            }`}
          >
            <Box className="w-5 h-5" />
            <span>{t.touchPlace}</span>
          </button>

          {/* Crouch Toggle / Hold-to-Descend while Flying */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              if (isFlying) {
                descendPointerId.current = e.pointerId;
                safeSetPointerCapture(e.currentTarget, e.pointerId);
                setDescendActive(true);
                onDescendChange(true);
              } else {
                onCrouchToggle();
              }
            }}
            onPointerUp={(e) => {
              if (descendPointerId.current !== e.pointerId) return;
              e.preventDefault();
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              descendPointerId.current = null;
              setDescendActive(false);
              onDescendChange(false);
            }}
            onPointerCancel={(e) => {
              if (descendPointerId.current !== e.pointerId) return;
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              descendPointerId.current = null;
              setDescendActive(false);
              onDescendChange(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={isFlying ? t.touchDown : t.touchCrouch}
            aria-label={isFlying ? t.touchDown : t.touchCrouch}
            className={`w-13 h-12 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer touch-none ${
              (isFlying ? descendActive : isCrouching)
                ? 'bg-[#283444] border-[#f5efe2] text-white'
                : 'bg-[#11161d]/75 border-white/20 text-stone-200'
            }`}
          >
            <ArrowDown className="w-4 h-4" />
            <span>{isFlying ? t.touchDown : t.touchCrouch}</span>
          </button>

          {/* Jump / Ascend (Holdable for Swim/Fly) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              jumpPointerId.current = e.pointerId;
              safeSetPointerCapture(e.currentTarget, e.pointerId);
              setJumpActive(true);
              onJumpChange(true);
            }}
            onPointerUp={(e) => {
              if (jumpPointerId.current !== e.pointerId) return;
              e.preventDefault();
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              jumpPointerId.current = null;
              setJumpActive(false);
              onJumpChange(false);
            }}
            onPointerCancel={(e) => {
              if (jumpPointerId.current !== e.pointerId) return;
              safeReleasePointerCapture(e.currentTarget, e.pointerId);
              jumpPointerId.current = null;
              setJumpActive(false);
              onJumpChange(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            title={t.touchJump}
            aria-label={t.touchJump}
            className={`w-13 h-14 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer touch-none ${
              jumpActive
                ? 'bg-[#6cc24a] border-[#bbf7d0] text-[#0c140a]'
                : 'bg-[#11161d]/80 border-white/25 text-white'
            }`}
          >
            <ArrowUp className="w-5 h-5" />
            <span>{t.touchJump}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
