"use client";

// SVG-далла (арабский чайник) как маскот прогресса.
// fill (0..1) — уровень наполнения: пустой → полный → кипит с паром.
// Классические пропорции: округлый луковичный корпус, длинный изогнутый
// носик, высокая крышка с шишечкой, изящная ручка-петля.
// Всё построено в viewBox 0 0 160 190.

type Props = {
  fill?: number; // 0..1
  state?: "idle" | "correct" | "wrong" | "cold";
  size?: number;
};

export default function Dallah({ fill = 0, state = "idle", size = 120 }: Props) {
  const clamped = Math.max(0, Math.min(1, fill));
  // Уровень жидкости внутри корпуса (координаты SVG)
  const bodyTop = 70;
  const bodyBottom = 150;
  const liquidTop = bodyBottom - (bodyBottom - bodyTop) * clamped;
  const boiling = clamped >= 0.99;
  const cold = state === "cold";

  const wrapClass =
    state === "correct"
      ? "animate-pulse-soft"
      : state === "wrong"
        ? "animate-tilt"
        : "";

  const bodyColor = cold ? "#8FA39C" : "#1F4E46";
  const brassColor = cold ? "#B9A867" : "#C9A227";
  const liquidColor = cold ? "#9BB8AE" : "#2E8B74";

  // Контур корпуса (луковичный, слегка заужен к горлу)
  const bodyPath =
    "M80 66 C62 66 52 74 50 88 C48 104 46 132 60 144 C68 151 92 151 100 144 C114 132 112 104 110 88 C108 74 98 66 80 66 Z";

  return (
    <div className={wrapClass} style={{ width: size, height: size }}>
      <svg viewBox="0 0 160 190" width={size} height={size} fill="none">
        {/* Пар */}
        {(boiling || state === "correct") && (
          <g>
            <path
              className="animate-steam"
              d="M72 40 C68 30 76 26 72 16"
              stroke={brassColor}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              className="animate-steam"
              style={{ animationDelay: "0.4s" }}
              d="M80 38 C76 26 84 22 80 10"
              stroke={brassColor}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />
            <path
              className="animate-steam"
              style={{ animationDelay: "0.8s" }}
              d="M88 40 C84 30 92 26 88 16"
              stroke={brassColor}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>
        )}

        {/* Длинный изогнутый носик (справа, растёт кверху) */}
        <path
          d="M108 96 C126 92 138 80 144 62 C145 58 140 56 138 60 C132 76 122 86 108 88 Z"
          fill={brassColor}
        />

        {/* Корпус */}
        <path d={bodyPath} fill={bodyColor} />

        {/* Жидкость (наполнение) */}
        <clipPath id="bodyClip">
          <path d={bodyPath} />
        </clipPath>
        <rect
          x="45"
          y={liquidTop}
          width="70"
          height={bodyBottom - liquidTop}
          fill={liquidColor}
          clipPath="url(#bodyClip)"
          opacity="0.9"
        />

        {/* Блик на корпусе — объём */}
        <path
          d="M66 82 C62 96 62 118 68 138"
          stroke={cold ? "#AFC3BB" : "#2E6B60"}
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.5"
        />

        {/* Ободок горла */}
        <ellipse cx="80" cy="66" rx="30" ry="7" fill={brassColor} />

        {/* Высокая крышка: купол + шишечка */}
        <path
          d="M56 62 C56 46 104 46 104 62 Z"
          fill={brassColor}
        />
        <rect x="76" y="34" width="8" height="12" rx="3" fill={brassColor} />
        <circle cx="80" cy="32" r="6" fill={brassColor} />

        {/* Ручка-петля (слева) */}
        <path
          d="M50 86 C28 84 26 128 48 130"
          stroke={brassColor}
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
        />

        {/* Капля при ошибке — стекает с носика */}
        {state === "wrong" && (
          <circle cx="143" cy="72" r="4" fill={brassColor} className="animate-pop" />
        )}

        {/* Основание */}
        <rect x="56" y="150" width="48" height="9" rx="4.5" fill={brassColor} />

        {/* Гравировка — 8-конечная звезда на корпусе */}
        <path
          d="M80 96 L85 108 L97 113 L85 118 L80 130 L75 118 L63 113 L75 108 Z"
          stroke={brassColor}
          strokeWidth="1.5"
          opacity="0.55"
        />
      </svg>
    </div>
  );
}
