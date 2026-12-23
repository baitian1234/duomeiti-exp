import { useEffect, useId, useRef, useState } from "react";
import { motion, useSpring, useTransform } from "motion/react";
import { ArrowsLeftRight } from "@phosphor-icons/react";

export function SlidingNumber({
  value,
  decimals = 0,
}: {
  value: number;
  decimals?: number;
}) {
  const spring = useSpring(value, { stiffness: 220, damping: 28, mass: 0.6 });
  const display = useTransform(spring, (latest) => latest.toFixed(decimals));
  const [rendered, setRendered] = useState(() => value.toFixed(decimals));

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    return display.on("change", (v) => setRendered(v));
  }, [display]);

  return <span className="num">{rendered}</span>;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}) {
  const groupId = useId();
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className="seg-item"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
          >
            {active && (
              <motion.span
                layoutId={`seg-${groupId}`}
                className="seg-pill"
                transition={{ type: "spring", stiffness: 460, damping: 36 }}
              />
            )}
            <span className="seg-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ImageComparison({
  leftSrc,
  rightSrc,
  leftLabel,
  rightLabel,
}: {
  leftSrc: string;
  rightSrc: string;
  leftLabel: string;
  rightLabel: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(50);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPercent(Math.max(4, Math.min(96, raw)));
  };

  return (
    <div
      ref={containerRef}
      className="compare-box"
      role="slider"
      tabIndex={0}
      aria-label="画面对比滑杆"
      aria-valuemin={4}
      aria-valuemax={96}
      aria-valuenow={Math.round(percent)}
      onPointerDown={(e) => {
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (draggingRef.current) updateFromClientX(e.clientX);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setPercent((p) => Math.max(4, p - 4));
        if (e.key === "ArrowRight") setPercent((p) => Math.min(96, p + 4));
      }}
    >
      <img src={rightSrc} alt={rightLabel} className="compare-layer" />
      <img
        src={leftSrc}
        alt={leftLabel}
        className="compare-layer"
        style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
      />
      <span className="compare-tag left">{leftLabel}</span>
      <span className="compare-tag right">{rightLabel}</span>
      <div className="compare-divider" style={{ left: `${percent}%` }}>
        <div className="compare-handle">
          <ArrowsLeftRight size={15} weight="bold" />
        </div>
      </div>
    </div>
  );
}

export function BorderTrailBox({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="trail-wrap">
      {active && <div className="trail-ring" aria-hidden="true" />}
      {children}
    </div>
  );
}
