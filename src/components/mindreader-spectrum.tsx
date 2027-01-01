"use client";

import {
  MINDREADER_TARGET_MAX,
  MINDREADER_TARGET_MIN,
  MINDREADER_WINDOW,
  clampCenter,
} from "@/lib/mindreader";
import { cn } from "@/lib/utils";

const CX = 180;
const CY = 168;
const OUTER = 132;
const INNER = 36;
const NEEDLE = 124;
const BANDS = [
  { label: "1", fill: "#f6e2a8" },
  { label: "2", fill: "#f0b429" },
  { label: "3", fill: "#e07a2f" },
  { label: "4", fill: "#d64545" },
  { label: "3", fill: "#e07a2f" },
  { label: "2", fill: "#f0b429" },
  { label: "1", fill: "#f6e2a8" },
] as const;

export type MindreaderGuessMark = {
  id: string;
  name: string;
  color: string;
  center: number;
  points?: number;
};

function angleFor(value: number) {
  return Math.PI * (1 - value / 100);
}

function point(value: number, radius: number) {
  const angle = angleFor(value);
  return {
    x: CX + radius * Math.cos(angle),
    y: CY - radius * Math.sin(angle),
  };
}

function wedgePath(start: number, end: number) {
  const clippedStart = Math.max(MINDREADER_TARGET_MIN, start);
  const clippedEnd = Math.min(MINDREADER_TARGET_MAX, end);
  if (clippedEnd <= clippedStart) {
    return "";
  }
  const outerStart = point(clippedStart, OUTER);
  const outerEnd = point(clippedEnd, OUTER);
  const innerEnd = point(clippedEnd, INNER);
  const innerStart = point(clippedStart, INNER);
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${OUTER} ${OUTER} 0 0 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${INNER} ${INNER} 0 0 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

function valueFromPointer(svg: SVGSVGElement, clientX: number, clientY: number) {
  const rect = svg.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 360;
  const y = ((clientY - rect.top) / rect.height) * 210;
  const dx = x - CX;
  const dy = CY - y;
  let angle = Math.atan2(dy, dx);
  if (angle < 0) {
    angle = dx >= 0 ? 0 : Math.PI;
  }
  return clampCenter((1 - angle / Math.PI) * 100);
}

function Needle({
  value,
  color,
  wide,
  name,
  labelOffset = 0,
}: {
  value: number;
  color: string;
  wide?: boolean;
  name?: string;
  labelOffset?: number;
}) {
  const tip = point(value, NEEDLE);
  const left = point(value - 1.6, INNER + 8);
  const right = point(value + 1.6, INNER + 8);
  const label = point(value, OUTER + 20 + labelOffset);
  const anchor = value < 18 ? "start" : value > 82 ? "end" : "middle";
  return (
    <g>
      {wide ? (
        <>
          <polygon points={`${left.x},${left.y} ${tip.x},${tip.y} ${right.x},${right.y}`} fill={color} />
          <circle cx={tip.x} cy={tip.y} r="5" fill={color} />
        </>
      ) : (
        <line
          x1={CX}
          y1={CY}
          x2={point(value, OUTER + 6).x}
          y2={point(value, OUTER + 6).y}
          stroke={color}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      )}
      {name ? (
        <text
          x={label.x}
          y={label.y}
          textAnchor={anchor}
          dominantBaseline="middle"
          fill={color}
          fontSize="11"
          fontWeight="700"
        >
          {name}
        </text>
      ) : null}
    </g>
  );
}

export function MindreaderSpectrum({
  leftLabel,
  rightLabel,
  center,
  showTarget,
  targetCenter,
  guesses = [],
  interactive,
  caption,
  onChange,
}: {
  leftLabel: string;
  rightLabel: string;
  center: number;
  showTarget: boolean;
  targetCenter?: number;
  guesses?: MindreaderGuessMark[];
  interactive: boolean;
  caption?: string;
  onChange?: (center: number) => void;
}) {
  const pieCenter = clampCenter(targetCenter ?? center);
  const needleValue = clampCenter(center);
  const windowStart = pieCenter - MINDREADER_WINDOW / 2;
  const bandSize = MINDREADER_WINDOW / BANDS.length;

  function move(svg: SVGSVGElement, clientX: number, clientY: number) {
    onChange?.(valueFromPointer(svg, clientX, clientY));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-4 px-1 text-sm font-semibold tracking-wide">
        <span className="max-w-[45%] text-left">{leftLabel || "Left"}</span>
        <span className="max-w-[45%] text-right">{rightLabel || "Right"}</span>
      </div>
      <svg
        viewBox="0 0 360 210"
        role={interactive ? "slider" : "img"}
        aria-label={`${leftLabel || "Left"} to ${rightLabel || "Right"}`}
        aria-valuemin={interactive ? MINDREADER_TARGET_MIN : undefined}
        aria-valuemax={interactive ? MINDREADER_TARGET_MAX : undefined}
        aria-valuenow={interactive ? Math.round(needleValue) : undefined}
        tabIndex={interactive ? 0 : undefined}
        className={cn(
          "mx-auto block w-full max-w-xl touch-none select-none rounded-[2rem] bg-[radial-gradient(circle_at_50%_100%,#243044_0%,#121826_72%)] shadow-inner",
          interactive ? "cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50" : "",
        )}
        onPointerDown={(event) => {
          if (!interactive) {
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event.currentTarget, event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (!interactive || !event.currentTarget.hasPointerCapture(event.pointerId)) {
            return;
          }
          move(event.currentTarget, event.clientX, event.clientY);
        }}
        onKeyDown={(event) => {
          if (!interactive) {
            return;
          }
          if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
            event.preventDefault();
            onChange?.(clampCenter(needleValue - 2));
          }
          if (event.key === "ArrowRight" || event.key === "ArrowUp") {
            event.preventDefault();
            onChange?.(clampCenter(needleValue + 2));
          }
        }}
      >
        <g>
          <path
            d={`M ${CX - OUTER} ${CY} A ${OUTER} ${OUTER} 0 0 1 ${CX + OUTER} ${CY} L ${CX - OUTER} ${CY} Z`}
            fill="#1b2433"
            stroke="#3b4a63"
            strokeWidth="3"
          />
          <path
            d={`M ${CX - (OUTER - 10)} ${CY} A ${OUTER - 10} ${OUTER - 10} 0 0 1 ${CX + (OUTER - 10)} ${CY}`}
            fill="none"
            stroke="#314057"
            strokeWidth="10"
          />
          {showTarget
            ? BANDS.map((band, index) => {
                const start = windowStart + index * bandSize;
                const end = start + bandSize;
                const path = wedgePath(start, end);
                if (!path) {
                  return null;
                }
                const midValue = (Math.max(MINDREADER_TARGET_MIN, start) + Math.min(MINDREADER_TARGET_MAX, end)) / 2;
                const mid = point(midValue, OUTER + 14);
                const rotate = midValue * 1.8 - 90;
                return (
                  <g key={`${band.label}-${index}`}>
                    <path d={path} fill={band.fill} stroke="#1b2433" strokeWidth="0.8" />
                    {midValue >= MINDREADER_TARGET_MIN && midValue <= MINDREADER_TARGET_MAX ? (
                      <text
                        x={mid.x}
                        y={mid.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#f8f4ea"
                        fontSize="10"
                        fontWeight="700"
                        transform={`rotate(${rotate} ${mid.x} ${mid.y})`}
                      >
                        {band.label}
                      </text>
                    ) : null}
                  </g>
                );
              })
            : null}
          {guesses.map((guess, index) => (
            <Needle
              key={guess.id}
              value={clampCenter(guess.center)}
              color={guess.color}
              name={guess.name}
              labelOffset={(index % 3) * 12}
            />
          ))}
          {interactive || !showTarget ? <Needle value={needleValue} color="#f8f4ea" wide /> : null}
          <circle cx={CX} cy={CY} r="14" fill="#0f1622" stroke="#f8f4ea" strokeWidth="3" />
          <circle cx={CX} cy={CY} r="5" fill="#e35f47" />
        </g>
        <line x1={CX - OUTER - 4} y1={CY} x2={CX + OUTER + 4} y2={CY} stroke="#3b4a63" strokeWidth="3" />
      </svg>
      {guesses.length > 0 ? (
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs">
          {guesses.map((guess) => (
            <li key={guess.id} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded-full" style={{ background: guess.color }} />
              <span>
                {guess.name}
                {guess.points != null ? ` · ${guess.points} pts` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-center text-xs text-muted-foreground">
        {caption ??
          (interactive
            ? showTarget
              ? "Drag the pie to the spot you want, then write a clue."
              : "Move the needle to your guess, then lock it in."
            : showTarget
              ? "Write a clue that points to this pie."
              : "The scoring pie stays hidden until the reveal.")}
      </p>
    </div>
  );
}
