import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useSpring, useTransform } from "motion/react";
import {
  ArrowsLeftRight,
  CaretDown,
  Check,
  Info,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "@phosphor-icons/react";
import { formatTime } from "../api";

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

export function InfoTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className="info-wrap"
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="info-btn"
        aria-label="说明"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Info size={15} weight="regular" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.span
            role="tooltip"
            className="info-popover"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -3, scale: 0.97 }}
            transition={{ duration: 0.14 }}
          >
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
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
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
              />
            )}
            <span className="seg-label">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function WaveformPlayer({
  src,
  seed = 1,
  durationHint = 9,
  onPrev,
  onNext,
}: {
  src: string | null;
  seed?: number;
  durationHint?: number;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(durationHint);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(durationHint);
  }, [src, durationHint]);

  const bars = useMemo(() => {
    const count = 36;
    return Array.from({ length: count }, (_, i) => {
      const wave =
        Math.abs(Math.sin((i + seed * 2.3) * 0.52)) * 0.62 +
        Math.abs(Math.cos((i + seed) * 1.13)) * 0.38;
      return Math.max(18, Math.round(wave * 100));
    });
  }, [seed]);

  const ratio = duration > 0 ? Math.min(1, current / duration) : 0;

  const toggle = () => {
    const el = audioRef.current;
    if (!el || !src) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const seekByBar = (index: number) => {
    const el = audioRef.current;
    if (!el || !src || !duration) return;
    const nextTime = ((index + 0.5) / bars.length) * duration;
    el.currentTime = nextTime;
    setCurrent(nextTime);
  };

  return (
    <div className="wave-card">
      {src && (
        <audio
          key={src}
          ref={audioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        />
      )}
      <div className="wave-bars" role="group" aria-label="配音波形">
        {bars.map((h, i) => {
          const played = i / bars.length <= ratio;
          return (
            <div
              key={i}
              className={`wave-bar${played ? " played" : ""}`}
              style={{ height: `${h}%` }}
              onClick={() => seekByBar(i)}
            />
          );
        })}
      </div>
      <div className="wave-controls">
        <span className="num" style={{ fontSize: "0.86rem", color: "var(--ink-3)" }}>
          {formatTime(current)}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {onPrev && (
            <button type="button" className="icon-btn" aria-label="上一幕" onClick={onPrev}>
              <SkipBack size={15} weight="fill" />
            </button>
          )}
          <button
            type="button"
            className="wave-play-btn"
            aria-label={playing ? "暂停配音" : "播放配音"}
            disabled={!src}
            onClick={toggle}
          >
            {playing ? <Pause size={17} weight="fill" /> : <Play size={17} weight="fill" />}
          </button>
          {onNext && (
            <button type="button" className="icon-btn" aria-label="下一幕" onClick={onNext}>
              <SkipForward size={15} weight="fill" />
            </button>
          )}
        </div>
        <span className="num" style={{ fontSize: "0.86rem", color: "var(--ink-3)" }}>
          {formatTime(duration)}
        </span>
      </div>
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

export function GlassSelect({
  options,
  value,
  onChange,
  ariaLabel,
  align = "right",
  compact = false,
}: {
  options: Array<{ value: string; label: string; meta?: string }>;
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
  align?: "left" | "right";
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="glass-select-wrap">
      <button
        type="button"
        className={`glass-select-trigger${compact ? " compact" : ""}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="glass-select-text">{current?.label ?? ""}</span>
        <CaretDown size={14} weight="bold" className={`glass-select-caret${open ? " open" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label={ariaLabel}
            className={`glass-menu${align === "left" ? " align-left" : ""}`}
            initial={{ opacity: 0, y: -5, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.15, ease: [0.32, 0.72, 0, 1] }}
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className="glass-option"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {opt.label}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flex: "none" }}>
                    {opt.meta && <span className="glass-option-meta num">{opt.meta}</span>}
                    {selected && <Check size={15} weight="bold" />}
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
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
