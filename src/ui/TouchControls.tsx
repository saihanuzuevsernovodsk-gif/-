import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { InputState, TouchControlScheme } from '../game/types';

type ButtonKey = Exclude<keyof InputState, 'steerAxis'>;

interface TouchControlsProps {
  scheme: TouchControlScheme;
  autoThrottle: boolean;
  nitro: number;
  isBoosting: boolean;
  speedKmh: number;
  showHints: boolean;
  onSteerAxis: (axis: number | null) => void;
  onButton: (key: ButtonKey, pressed: boolean) => void;
}

interface PedalProps {
  label: string;
  sublabel?: string;
  active: boolean;
  className: string;
  activeClassName: string;
  fillRatio?: number;
  fillColor?: string;
  icon?: ReactNode;
  onChange: (pressed: boolean) => void;
}

function PedalButton({
  label,
  sublabel,
  active,
  className,
  activeClassName,
  fillRatio,
  fillColor,
  icon,
  onChange,
}: PedalProps) {
  const pointersRef = useRef<Set<number>>(new Set());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const pointers = pointersRef.current;
    return () => {
      if (pointers.size > 0) {
        pointers.clear();
        onChangeRef.current(false);
      }
    };
  }, []);

  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const wasEmpty = pointersRef.current.size === 0;
    pointersRef.current.add(e.pointerId);
    if (wasEmpty) onChange(true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (pointersRef.current.delete(e.pointerId) && pointersRef.current.size === 0) {
      onChange(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border touch-none select-none transition-transform duration-75 ${
        active ? `scale-[0.95] ${activeClassName}` : className
      }`}
    >
      {typeof fillRatio === 'number' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full origin-left opacity-35"
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, fillRatio))})`,
            backgroundColor: fillColor ?? '#F5B038',
          }}
        />
      )}
      <div className="relative z-10 flex items-center gap-1.5">
        {icon}
        <span className="font-display text-[11px] font-bold uppercase tracking-wide leading-none min-[410px]:text-sm sm:text-base">
          {label}
        </span>
      </div>
      {sublabel && (
        <span className="relative z-10 mt-1 text-[10px] font-semibold leading-none opacity-72">
          {sublabel}
        </span>
      )}
    </button>
  );
}

/** Continuous analog thumb-slide steering pad (zero React re-renders during drag). */
function SliderSteerPad({
  showHint,
  onSteerAxis,
}: {
  showHint: boolean;
  onSteerAxis: (axis: number | null) => void;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [engaged, setEngaged] = useState(false);

  const updateVisual = (axis: number, isDown: boolean) => {
    const knob = knobRef.current;
    const bar = barRef.current;
    const pad = padRef.current;
    if (!knob || !bar || !pad) return;
    // axis: +1 = left, -1 = right -> visual x offset is -axis
    const maxTravel = Math.max(24, pad.clientWidth * 0.5 - 32);
    const dx = -axis * maxTravel;
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0) scale(${isDown ? 1.06 : 1})`;

    const mag = Math.abs(axis);
    bar.style.transformOrigin = axis > 0 ? 'right center' : 'left center';
    bar.style.left = axis > 0 ? '0%' : '50%';
    bar.style.width = '50%';
    bar.style.transform = `scaleX(${mag.toFixed(3)})`;
    bar.style.backgroundColor = mag > 0.72 ? '#F5B038' : '#F4F5F7';
    bar.style.opacity = isDown ? '0.42' : '0';
  };

  const applyClientX = (clientX: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const center = rect.left + rect.width * 0.5;
    // Reach 100% steer slightly inside the outer bezel so fingers never slam the phone case
    const halfSpan = Math.max(20, rect.width * 0.42);
    const normRight = Math.max(-1, Math.min(1, (clientX - center) / halfSpan));
    const axis = -normRight; // +1 left, -1 right
    onSteerAxis(axis);
    updateVisual(axis, true);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setEngaged(false);
    onSteerAxis(null);
    updateVisual(0, false);
  };

  useEffect(() => () => {
    onSteerAxis(null);
  }, [onSteerAxis]);

  return (
    <div
      ref={padRef}
      role="slider"
      aria-label="Рулевое управление"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={0}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setEngaged(true);
        applyClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        applyClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        reset();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        reset();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) reset();
      }}
      className={`relative flex h-[84px] w-[160px] items-center justify-center overflow-hidden rounded-2xl border touch-none select-none min-[410px]:h-[90px] min-[410px]:w-[184px] sm:h-[96px] sm:w-[224px] ${
        engaged
          ? 'border-white/45 bg-[#12161E]/86'
          : 'border-white/22 bg-[#0E1116]/72'
      }`}
    >
      {/* Active directional fill */}
      <div
        ref={barRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 opacity-0"
      />

      {/* Center detent line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-4 left-1/2 w-px -translate-x-1/2 bg-white/18"
      />

      {/* Left / Right chevron guides */}
      <ChevronLeft
        aria-hidden="true"
        className="pointer-events-none absolute left-3 h-6 w-6 text-white/48"
      />
      <ChevronRight
        aria-hidden="true"
        className="pointer-events-none absolute right-3 h-6 w-6 text-white/48"
      />

      {/* Tactile sliding thumb puck */}
      <div
        ref={knobRef}
        aria-hidden="true"
        className={`pointer-events-none flex h-14 w-14 items-center justify-center rounded-xl border transition-colors ${
          engaged
            ? 'border-white/80 bg-[#F4F5F7]/28'
            : 'border-white/30 bg-[#1B212C]/92'
        }`}
      >
        <div className="flex gap-1">
          <span className="h-4 w-0.5 rounded-full bg-white/65" />
          <span className="h-4 w-0.5 rounded-full bg-white/65" />
          <span className="h-4 w-0.5 rounded-full bg-white/65" />
        </div>
      </div>

      {showHint && !engaged && (
        <span className="pointer-events-none absolute bottom-1.5 text-[10px] font-semibold tracking-wide text-white/68">
          Веди влево / вправо
        </span>
      )}
    </div>
  );
}

/** Wide zero-gap twin arrow buttons supporting seamless slide-across thumb transitions. */
function SplitArrowSteerPad({
  onDirection,
}: {
  onDirection: (dir: -1 | 0 | 1) => void;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const dirRef = useRef<-1 | 0 | 1>(0);
  const [dir, setDir] = useState<-1 | 0 | 1>(0);

  const commitDir = (next: -1 | 0 | 1) => {
    if (dirRef.current === next) return;
    dirRef.current = next;
    setDir(next);
    onDirection(next);
  };

  const applyClientX = (clientX: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    commitDir(clientX < rect.left + rect.width * 0.5 ? 1 : -1);
  };

  const reset = () => {
    pointerIdRef.current = null;
    commitDir(0);
  };

  useEffect(() => () => {
    if (dirRef.current !== 0) {
      dirRef.current = 0;
      onDirection(0);
    }
  }, [onDirection]);

  return (
    <div
      ref={padRef}
      role="group"
      aria-label="Кнопки поворота"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        applyClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        applyClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        reset();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        reset();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) reset();
      }}
      className="grid h-[82px] w-[160px] grid-cols-2 gap-1.5 touch-none select-none min-[410px]:h-[88px] min-[410px]:w-[184px] min-[410px]:gap-2 sm:h-[94px] sm:w-[216px]"
    >
      <div
        className={`flex items-center justify-center rounded-2xl border transition-transform duration-75 ${
          dir === 1
            ? 'scale-[0.95] border-white/65 bg-white/24 text-white'
            : 'border-white/22 bg-[#0E1116]/74 text-white/85'
        }`}
      >
        <ChevronLeft className="h-9 w-9" />
      </div>
      <div
        className={`flex items-center justify-center rounded-2xl border transition-transform duration-75 ${
          dir === -1
            ? 'scale-[0.95] border-white/65 bg-white/24 text-white'
            : 'border-white/22 bg-[#0E1116]/74 text-white/85'
        }`}
      >
        <ChevronRight className="h-9 w-9" />
      </div>
    </div>
  );
}

/** Tactile rotary steering wheel responding smoothly to thumb drag without seam jumps. */
function WheelSteerPad({
  onSteerAxis,
}: {
  onSteerAxis: (axis: number | null) => void;
}) {
  const wheelRef = useRef<SVGSVGElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const [engaged, setEngaged] = useState(false);

  const setVisual = (axis: number) => {
    if (wheelRef.current) {
      // +1 left -> CCW (-135deg), -1 right -> CW (+135deg)
      wheelRef.current.style.transform = `rotate(${(-axis * 135).toFixed(1)}deg)`;
    }
  };

  const reset = () => {
    pointerIdRef.current = null;
    setEngaged(false);
    onSteerAxis(null);
    setVisual(0);
  };

  useEffect(() => () => {
    onSteerAxis(null);
  }, [onSteerAxis]);

  return (
    <div
      role="slider"
      aria-label="Рулевое колесо"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={0}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (pointerIdRef.current !== null) return;
        pointerIdRef.current = e.pointerId;
        startXRef.current = e.clientX;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setEngaged(true);
        onSteerAxis(0);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        const dx = e.clientX - startXRef.current;
        const axis = Math.max(-1, Math.min(1, -dx / 56));
        onSteerAxis(axis);
        setVisual(axis);
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        e.preventDefault();
        reset();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId !== pointerIdRef.current) return;
        reset();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) reset();
      }}
      className={`flex h-[136px] w-[136px] items-center justify-center rounded-full border touch-none select-none sm:h-[148px] sm:w-[148px] ${
        engaged
          ? 'border-white/45 bg-[#0E1116]/80'
          : 'border-white/18 bg-[#0E1116]/62'
      }`}
    >
      <svg
        ref={wheelRef}
        viewBox="0 0 120 120"
        className="pointer-events-none h-[112px] w-[112px] sm:h-[122px] sm:w-[122px]"
      >
        <circle
          cx="60"
          cy="60"
          r="46"
          fill="none"
          stroke="#E5E7EB"
          strokeOpacity="0.88"
          strokeWidth="12"
        />
        {/* Motorsport top-center red marker */}
        <path
          d="M 52 14.7 A 46 46 0 0 1 68 14.7"
          fill="none"
          stroke="#E03A2F"
          strokeWidth="12"
          strokeLinecap="butt"
        />
        {/* Three spokes */}
        <line x1="18" y1="58" x2="102" y2="58" stroke="#D1D5DB" strokeOpacity="0.72" strokeWidth="9" />
        <line x1="60" y1="60" x2="60" y2="104" stroke="#D1D5DB" strokeOpacity="0.72" strokeWidth="9" />
        <circle cx="60" cy="60" r="15" fill="#181C24" stroke="#E5E7EB" strokeOpacity="0.55" strokeWidth="2.5" />
      </svg>
    </div>
  );
}

export function TouchControls({
  scheme,
  autoThrottle,
  nitro,
  isBoosting,
  speedKmh,
  showHints,
  onSteerAxis,
  onButton,
}: TouchControlsProps) {
  const [pressed, setPressed] = useState<Record<ButtonKey, boolean>>({
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
  });

  const handleBtn = (key: ButtonKey, next: boolean) => {
    setPressed((prev) => (prev[key] === next ? prev : { ...prev, [key]: next }));
    onButton(key, next);
  };

  const handleArrowDirection = useCallback(
    (dir: -1 | 0 | 1) => {
      onSteerAxis(null);
      onButton('left', dir === 1);
      onButton('right', dir === -1);
    },
    [onButton, onSteerAxis],
  );

  useEffect(() => {
    return () => {
      onSteerAxis(null);
      onButton('throttle', false);
      onButton('brake', false);
      onButton('handbrake', false);
      onButton('nitro', false);
      onButton('left', false);
      onButton('right', false);
    };
  }, [onButton, onSteerAxis]);

  const brakeLabel = speedKmh <= 6 ? 'Назад' : 'Тормоз';

  return (
    <div className="pointer-events-none flex w-full items-end justify-between gap-2">
      {/* Left thumb zone: steering */}
      <div className="pointer-events-auto">
        {scheme === 'slider' && (
          <SliderSteerPad showHint={showHints} onSteerAxis={onSteerAxis} />
        )}
        {scheme === 'buttons' && (
          <SplitArrowSteerPad
            onDirection={handleArrowDirection}
          />
        )}
        {scheme === 'wheel' && <WheelSteerPad onSteerAxis={onSteerAxis} />}
      </div>

      {/* Right thumb zone: ergonomic CarX-style pedals */}
      {autoThrottle ? (
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2">
          <PedalButton
            label="Нитро"
            sublabel={`${Math.round(nitro)}%`}
            active={pressed.nitro}
            fillRatio={nitro / 100}
            fillColor={isBoosting ? '#38BDF8' : '#F5B038'}
            icon={<Flame className="h-4 w-4 text-[#F5B038]" />}
            className="h-[44px] w-[150px] border-white/22 bg-[#0E1116]/76 text-white min-[410px]:h-[46px] min-[410px]:w-[168px] sm:h-[50px] sm:w-[196px]"
            activeClassName="border-[#38BDF8] bg-[#0C2233]/92 text-[#7DD3FC]"
            onChange={(v) => handleBtn('nitro', v)}
          />
          <div className="flex items-end gap-1.5 sm:gap-2">
            <PedalButton
              label={brakeLabel}
              active={pressed.brake}
              className="h-[74px] w-[66px] border-white/22 bg-[#0E1116]/76 text-white/90 min-[410px]:h-[78px] min-[410px]:w-[74px] sm:h-[84px] sm:w-[86px]"
              activeClassName="border-[#F87171] bg-[#451418]/90 text-white"
              onChange={(v) => handleBtn('brake', v)}
            />
            <PedalButton
              label="Дрифт"
              sublabel="ручник"
              active={pressed.handbrake}
              className="h-[84px] w-[78px] border-[#F5B038]/55 bg-[#1B150A]/82 text-[#FCD34D] min-[410px]:h-[90px] min-[410px]:w-[88px] sm:h-[96px] sm:w-[102px]"
              activeClassName="border-[#FCD34D] bg-[#D97706]/85 text-white"
              onChange={(v) => handleBtn('handbrake', v)}
            />
          </div>
        </div>
      ) : (
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <PedalButton
              label="Нитро"
              active={pressed.nitro}
              fillRatio={nitro / 100}
              fillColor={isBoosting ? '#38BDF8' : '#F5B038'}
              className="h-[42px] w-[68px] border-white/22 bg-[#0E1116]/76 text-white min-[410px]:h-[44px] min-[410px]:w-[78px] sm:h-[48px] sm:w-[88px]"
              activeClassName="border-[#38BDF8] bg-[#0C2233]/92 text-[#7DD3FC]"
              onChange={(v) => handleBtn('nitro', v)}
            />
            <PedalButton
              label="Дрифт"
              active={pressed.handbrake}
              className="h-[42px] w-[76px] border-[#F5B038]/50 bg-[#1B150A]/82 text-[#FCD34D] min-[410px]:h-[44px] min-[410px]:w-[86px] sm:h-[48px] sm:w-[98px]"
              activeClassName="border-[#FCD34D] bg-[#D97706]/85 text-white"
              onChange={(v) => handleBtn('handbrake', v)}
            />
          </div>
          <div className="flex items-end gap-1.5 sm:gap-2">
            <PedalButton
              label={brakeLabel}
              active={pressed.brake}
              className="h-[70px] w-[66px] border-white/22 bg-[#0E1116]/76 text-white/90 min-[410px]:h-[74px] min-[410px]:w-[74px] sm:h-[80px] sm:w-[84px]"
              activeClassName="border-[#F87171] bg-[#451418]/90 text-white"
              onChange={(v) => handleBtn('brake', v)}
            />
            <PedalButton
              label="Газ"
              active={pressed.throttle}
              className="h-[90px] w-[78px] border-[#F87171]/60 bg-[#E03A2F]/86 text-white min-[410px]:h-[96px] min-[410px]:w-[90px] sm:h-[104px] sm:w-[102px]"
              activeClassName="border-white/75 bg-[#F04A3A] text-white"
              onChange={(v) => handleBtn('throttle', v)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
