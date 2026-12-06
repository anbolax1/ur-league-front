"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { duelSides, type DuelPlayer, type DuelState } from "@/lib/duel";

/* Табло дуэли вокруг игрового табло PUBG Mobile (три скошенных блока «киллы · Цель/время · киллы»).
   Два варианта: side - неоновые ленты слева и справа от игрового табло, below - лента под ним.
   Игровые блоки не окрашиваются и не закрываются: под ними только светящиеся полоски.
   Рамка нарисована в SVG ради настоящего свечения; текст и флаги - обычным HTML поверх.
   Размеры - в пикселях кадра 1920×1080, точку отсчёта задаёт игровое табло (fit). */

const K = 0.57; // скос блоков игры: сдвиг по горизонтали на пиксель высоты
const GAME_KILL_BLOCK = 0.187; // ширина блока киллов игры по верху, в долях ширины табло
const GAME_CENTER_GAP = 4; // щель между блоком киллов и центральным блоком игры по низу
const GAME_CENTER_BOTTOM = 0.91; // низ центрального блока игры выше низа блоков киллов, в долях высоты

type Tone = "blue" | "red";

/** Положение стороны в счёте: от него зависят яркость и скорость перелива. */
type Lead = "win" | "tie" | "lose";

const LEAD: Record<Lead, { opacity: number; run: number; width: number }> = {
  win: { opacity: 1, run: 2.2, width: 4 },
  tie: { opacity: 0.9, run: 3, width: 3 },
  lose: { opacity: 0.55, run: 4.4, width: 2.5 },
};

const COMET_SHARE = 0.13; // длина сгустка света в долях длины линии
const SPOT_R = 42; // радиус пятна, которое раскаляет ломаную линию

/** Счётчик взятых матчей с момента открытия: растёт только при прибавке очка, на загрузке и смене сторон - нет. */
function useBurst(score: number): number {
  const [st, setSt] = useState({ score, n: 0 });
  if (score !== st.score)
    setSt({ score, n: score > st.score ? st.n + 1 : st.n });
  return st.n;
}

/** Комета: мягкий сгусток света с белым ядром и размытыми краями бежит от первой точки к последней.
    По прямой скользит, по ломаной (золотая рамка) повторяет её углы. once - один проход (вспышка при очке). */
function Comet({
  pts,
  color,
  width,
  dur,
  once = false,
  delay = 0,
}: {
  pts: [number, number][];
  color: string;
  width: number;
  dur: number;
  once?: boolean;
  delay?: number;
}) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  let len = 0;
  for (let i = 1; i < pts.length; i++)
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const rx = Math.max(16, len * (once ? 0.24 : COMET_SHARE));
  const ry = width * (once ? 2.4 : 1.9);
  const grad = (
    <defs>
      <radialGradient id={gid}>
        <stop offset="0" stopColor="#fff" />
        <stop offset="0.3" stopColor="#fff" stopOpacity="0.85" />
        <stop offset="0.6" stopColor={color} stopOpacity="0.6" />
        <stop offset="1" stopColor={color} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
  if (pts.length === 2) {
    const [[x1, y1], [x2]] = pts;
    const style = {
      "--x1": `${x1}px`,
      "--x2": `${x2}px`,
      animationDuration: `${dur}s`,
      animationDelay: `${delay}s`,
    } as CSSProperties;
    return (
      <>
        {grad}
        <ellipse
          cx={x1}
          cy={y1}
          rx={rx}
          ry={ry}
          fill={`url(#${gid})`}
          className={once ? "duel-glide-once" : "duel-glide"}
          style={style}
        />
      </>
    );
  }
  // По ломаной светится сама линия: вдоль контура едет мягкое пятно-маска, и раскаляется та часть линии,
  // что в него попала. На углах свет обтекает поворот и не меняет толщину линии.
  const path = "M" + pts.map(([x, y]) => `${x},${y}`).join(" L");
  const points = pts.map(([x, y]) => `${x},${y}`).join(" ");
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const pad = SPOT_R * 2;
  const maskId = `${gid}m`;
  const timing = {
    dur: `${dur}s`,
    begin: `${delay}s`,
    repeatCount: "indefinite",
  };
  return (
    <>
      <defs>
        <radialGradient id={`${gid}s`}>
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={Math.min(...xs) - pad}
          y={Math.min(...ys) - pad}
          width={Math.max(...xs) - Math.min(...xs) + pad * 2}
          height={Math.max(...ys) - Math.min(...ys) + pad * 2}
        >
          <circle
            r={SPOT_R}
            fill={`url(#${gid}s)`}
            opacity="0"
            className="duel-motion"
          >
            <animateMotion path={path} {...timing} />
            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.12;0.9;1"
              {...timing}
            />
          </circle>
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth={width * 2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
          opacity="0.7"
        />
        <polyline
          points={points}
          fill="none"
          stroke="#fffaf0"
          strokeWidth={width}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </g>
    </>
  );
}

const TONE: Record<
  Tone,
  {
    neon: string;
    core: string;
    scoreTop: string;
    scoreMid: string;
    scoreBot: string;
    plateOuter: string;
    plateInner: string;
  }
> = {
  blue: {
    neon: "#1e86ff",
    core: "#e4f4ff",
    scoreTop: "#2f86ff",
    scoreMid: "#0c3fc4",
    scoreBot: "#061a66",
    plateOuter: "#1149d0",
    plateInner: "#050a1c",
  },
  red: {
    neon: "#ff2340",
    core: "#ffe6e9",
    scoreTop: "#ff4458",
    scoreMid: "#c4112b",
    scoreBot: "#5c0714",
    plateOuter: "#c8102a",
    plateInner: "#14050a",
  },
};

const GOLD = { light: "#fff1bf", mid: "#f3b53e", dark: "#9c6413" };

/** Точки параллелограмма между двумя скошенными линиями (их x на уровне y=0) от y0 до y1. */
function para(a: number, b: number, y0: number, y1: number): string {
  return `${a + K * y0},${y0} ${b + K * y0},${y0} ${b + K * y1},${y1} ${a + K * y1},${y1}`;
}

/** Общие для обоих вариантов фильтр свечения и градиенты одной стороны. */
function ToneDefs({
  id,
  tone,
  x,
  y,
  width,
  height,
}: {
  id: (n: string) => string;
  tone: Tone;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const t = TONE[tone];
  return (
    <>
      <filter
        id={id("glow")}
        filterUnits="userSpaceOnUse"
        x={x}
        y={y}
        width={width}
        height={height}
      >
        <feGaussianBlur stdDeviation="2.5" result="b1" />
        <feGaussianBlur stdDeviation="7" result="b2" in="SourceGraphic" />
        <feMerge>
          <feMergeNode in="b2" />
          <feMergeNode in="b1" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <linearGradient id={id("score")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={t.scoreTop} />
        <stop offset="0.55" stopColor={t.scoreMid} />
        <stop offset="1" stopColor={t.scoreBot} />
      </linearGradient>
      <linearGradient id={id("plate")} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor={t.plateOuter} />
        <stop offset="0.6" stopColor={t.plateInner} />
        <stop offset="1" stopColor={t.plateInner} />
      </linearGradient>
      <linearGradient id={id("gloss")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.24" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <radialGradient id={id("flare")}>
        <stop offset="0" stopColor="#fff" />
        <stop offset="0.35" stopColor={t.core} stopOpacity="0.9" />
        <stop offset="1" stopColor={t.neon} stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id("gold")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={GOLD.light} />
        <stop offset="0.5" stopColor={GOLD.mid} />
        <stop offset="1" stopColor={GOLD.dark} />
      </linearGradient>
    </>
  );
}

/** Неоновая линия: сердцевина раскаляется к точке hot (0..1 от x1 к x2). */
function Neon({
  id,
  tone,
  x1,
  x2,
  y,
  width,
  hot,
}: {
  id: string;
  tone: Tone;
  x1: number;
  x2: number;
  y: number;
  width: number;
  hot: number;
}) {
  const t = TONE[tone];
  return (
    <>
      <defs>
        <linearGradient
          id={id}
          gradientUnits="userSpaceOnUse"
          x1={x1}
          y1="0"
          x2={x2}
          y2="0"
        >
          <stop offset="0" stopColor={t.neon} stopOpacity="0.35" />
          <stop offset={Math.max(0, hot - 0.3)} stopColor={t.neon} />
          <stop offset={hot} stopColor={t.core} />
          <stop offset={Math.min(1, hot + 0.25)} stopColor={t.neon} />
          <stop offset="1" stopColor={t.neon} stopOpacity="0.8" />
        </linearGradient>
      </defs>
      <line
        x1={x1}
        y1={y}
        x2={x2}
        y2={y}
        stroke={`url(#${id})`}
        strokeWidth={width}
        strokeLinecap="round"
      />
    </>
  );
}

function Flag({ code }: { code: string }) {
  if (!code) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/flags/${code}.svg`}
      alt=""
      className="h-[52%] w-auto flex-none rounded-[2px] shadow-[0_0_0_1px_rgba(255,255,255,0.6),0_2px_6px_rgba(0,0,0,0.6)]"
      style={{ aspectRatio: "4 / 3" }}
    />
  );
}

const NAME_MIN_SHARE = 0.6; // насколько можно уменьшить шрифт длинного ника, прежде чем резать многоточием

function Name({
  name,
  size,
  right,
}: {
  name: string;
  size: number;
  right: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // Длинный ник сначала уменьшается, чтобы поместиться в плашку целиком.
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      let fs = size;
      el.style.fontSize = `${fs}px`;
      while (el.scrollWidth > el.clientWidth && fs > size * NAME_MIN_SHARE) {
        fs -= 1;
        el.style.fontSize = `${fs}px`;
      }
    };
    fit();
    // Шрифт грузится позже первого показа - после загрузки ширина ника другая.
    document.fonts?.ready.then(fit);
  }, [name, size]);
  return (
    <span
      ref={ref}
      className={`min-w-0 truncate font-display font-bold uppercase italic leading-none tracking-wide text-white [text-shadow:0_2px_6px_rgba(0,0,0,0.75)] ${right ? "text-right" : ""}`}
      // Курсив выступает за правый край строки: без запаса обрезка срезала бы последнюю букву.
      style={{ fontSize: size, paddingRight: "0.18em" }}
    >
      {name || "—"}
    </span>
  );
}

/** Счёт матчей: при смене значения коротко «выскакивает». */
function Score({ value }: { value: number }) {
  return (
    <span key={value} className="duel-pop inline-block text-center tnum">
      {value}
    </span>
  );
}

const SCORE_SHADOW =
  "0 0 12px rgba(255,255,255,0.45), 0 2px 4px rgba(0,0,0,0.6)";

/* ---------- Вариант side: ленты по бокам игрового табло ---------- */

const SIDE_W = 460; // длина ленты от игрового табло наружу
const SIDE_GAP = 8; // зазор до игрового табло: в нём проходит золотая рамка
const INSET = 3; // толщина каркаса вокруг сегментов
const SEG_GAP = 5; // щель между сегментами, в ней горит диагональ
const GOLD_OFFSET = 2.5; // золотая рамка вплотную к игровому табло, снаружи от его края
const GOLD_RUN = 3.2; // секунд на проход комет по золотой рамке
const SCORE_SHARE = 1.5; // ширина окна счёта в высотах ленты: двузначный счёт не задевает рамку

interface SideGeo {
  h: number;
  s: number;
  /** x левого края игрового табло (верх) относительно левого края ленты. */
  gameLeft: number;
  total: number;
  scoreA: number;
  scoreB: number;
  nameA: number;
  nameB: number;
}

function sideGeometry(w: number, h: number): SideGeo {
  const s = h * K;
  // Внутренний край ленты параллелен краю игрового табло и отстоит от него на SIDE_GAP.
  const gameLeft = SIDE_W - s + SIDE_GAP;
  const scoreA = INSET + 2;
  const scoreB = scoreA + h * SCORE_SHARE;
  return {
    h,
    s,
    gameLeft,
    total: gameLeft * 2 + w,
    scoreA,
    scoreB,
    nameA: scoreB + SEG_GAP,
    nameB: SIDE_W - s - INSET - 1,
  };
}

/** Одна сторона ленты в SVG, нарисованная как левая; правая - зеркалом. */
function SideFrame({
  g,
  tone,
  uid,
  mirror,
  lead,
  burst,
}: {
  g: SideGeo;
  tone: Tone;
  uid: string;
  mirror: boolean;
  lead: Lead;
  burst: number;
}) {
  const l = LEAD[lead];
  const t = TONE[tone];
  const { h, s } = g;
  const id = (n: string) => `${uid}${tone}${n}`;
  const yT = INSET;
  const yB = h - INSET;
  const sepX = (y: number) => g.scoreB + K * y;
  const nameX = (y: number) => g.nameA + K * y;
  const innerX = (y: number) => SIDE_W - s + K * y;
  const bottomY = h - 1.5;
  return (
    <g transform={mirror ? `translate(${g.total} 0) scale(-1 1)` : undefined}>
      <defs>
        <ToneDefs
          id={id}
          tone={tone}
          x={-60}
          y={-40}
          width={g.total + 120}
          height={h + 100}
        />
      </defs>

      {/* Каркас и сегменты: счёт матчей снаружи, ник ближе к игровому табло. */}
      <polygon points={para(0, SIDE_W - s, 0, h)} fill="#04060c" />
      <polygon
        points={para(g.scoreA, g.scoreB, yT, yB)}
        fill={`url(#${id("score")})`}
      />
      <polygon
        points={para(g.nameA, g.nameB, yT, yB)}
        fill={`url(#${id("plate")})`}
      />
      <polygon
        points={para(g.scoreA, g.nameB, yT, h / 2)}
        fill={`url(#${id("gloss")})`}
      />

      <g filter={`url(#${id("glow")})`} opacity={l.opacity}>
        <Neon
          id={id("top")}
          tone={tone}
          x1={2}
          x2={SIDE_W - s - 3}
          y={1}
          width={1.6}
          hot={0.35}
        />
        <polygon
          points={para(g.scoreA, g.scoreB, yT, yB)}
          fill="none"
          stroke={t.neon}
          strokeWidth="1.4"
          opacity="0.9"
        />
        <line
          x1={sepX(yT)}
          y1={yT}
          x2={sepX(yB)}
          y2={yB}
          stroke={t.core}
          strokeWidth="2"
        />
        <line
          x1={nameX(yT)}
          y1={yT}
          x2={nameX(yB)}
          y2={yB}
          stroke={t.neon}
          strokeWidth="2"
        />
        <line
          x1={innerX(yT) - 4}
          y1={yT}
          x2={innerX(yB) - 4}
          y2={yB}
          stroke={t.neon}
          strokeWidth="1.6"
          opacity="0.85"
        />
        {/* Главный неон - ровно по нижней кромке всей ленты, от угла до угла. */}
        <Neon
          id={id("bottom")}
          tone={tone}
          x1={K * bottomY + 1}
          x2={innerX(bottomY) - 1}
          y={bottomY}
          width={l.width}
          hot={0.55}
        />
        {/* Перелив: раскалённые кометы бегут от внешнего угла к игровому табло - по низу и по верху. */}
        <Comet
          pts={[
            [K * bottomY + 1, bottomY],
            [innerX(bottomY) - 1, bottomY],
          ]}
          color={t.neon}
          width={l.width + 1}
          dur={l.run}
        />
        <Comet
          pts={[
            [2, 1],
            [SIDE_W - s - 3, 1],
          ]}
          color={t.neon}
          width={2}
          dur={l.run * 1.3}
          delay={l.run * 0.5}
        />
      </g>
      {burst > 0 && (
        // Взят матч: плашка вспыхивает, по нижнему неону прокатывается широкая волна.
        <g key={burst} filter={`url(#${id("glow")})`}>
          <polygon
            points={para(0, SIDE_W - s, 0, h)}
            fill={t.core}
            className="duel-flash"
          />
          <Comet
            pts={[
              [K * bottomY + 1, bottomY],
              [innerX(bottomY) - 1, bottomY],
            ]}
            color={t.neon}
            width={7}
            dur={0.9}
            once
          />
          <Comet
            pts={[
              [2, 1],
              [SIDE_W - s - 3, 1],
            ]}
            color={t.neon}
            width={4}
            dur={0.9}
            once
          />
        </g>
      )}

      <g className="duel-flare">
        <ellipse
          cx={sepX(yB) + 2}
          cy={yB}
          rx="16"
          ry="3.5"
          fill={`url(#${id("flare")})`}
        />
        <ellipse
          cx={sepX(yT) + 2}
          cy={yT}
          rx="12"
          ry="2.5"
          fill={`url(#${id("flare")})`}
        />
        <ellipse
          cx={innerX(yT) - 6}
          cy={1}
          rx="18"
          ry="2.5"
          fill={`url(#${id("flare")})`}
        />
        <ellipse
          cx={K * bottomY + (SIDE_W - s) * 0.55}
          cy={bottomY}
          rx="60"
          ry="4"
          fill={`url(#${id("flare")})`}
        />
      </g>
    </g>
  );
}

/** Золотая рамка вокруг игрового табло: по внешним скошенным краям и по низу, со ступенькой под центральным блоком. */
function GoldFrame({
  g,
  w,
  uid,
  burstTone,
  burst,
}: {
  g: SideGeo;
  w: number;
  uid: string;
  burstTone: Tone | null;
  burst: number;
}) {
  const { h, s, gameLeft: L } = g;
  const o = GOLD_OFFSET;
  const yK = h + o; // под блоками киллов
  const yC = h * GAME_CENTER_BOTTOM + o; // под центральным блоком
  const killEnd = w * GAME_KILL_BLOCK + s; // низ правого края блока киллов, от левого края табло
  const cStart = killEnd + GAME_CENTER_GAP / 2;
  // Левая половина рамки от верхнего угла к середине низа; правая - зеркально.
  const halfL: [number, number][] = [
    [L - o, 0],
    [L + K * yK - o, yK],
    [L + cStart, yK],
    [L + cStart, yC],
    [L + w / 2, yC],
  ];
  const halfR = halfL.map(([x, y]) => [2 * L + w - x, y] as [number, number]);
  const pts = [...halfL.slice(0, -1), ...[...halfR].reverse().slice(1)]
    .map(([x, y]) => `${x},${y}`)
    .join(" ");
  const id = (n: string) => `${uid}gold${n}`;
  return (
    <>
      <defs>
        <filter
          id={id("glow")}
          filterUnits="userSpaceOnUse"
          x={-60}
          y={-40}
          width={g.total + 120}
          height={h + 100}
        >
          <feGaussianBlur stdDeviation="2" result="b1" />
          <feGaussianBlur stdDeviation="5" result="b2" in="SourceGraphic" />
          <feMerge>
            <feMergeNode in="b2" />
            <feMergeNode in="b1" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient
          id={id("line")}
          gradientUnits="userSpaceOnUse"
          x1={L}
          y1="0"
          x2={L + w}
          y2="0"
        >
          <stop offset="0" stopColor={GOLD.dark} />
          <stop offset="0.25" stopColor={GOLD.mid} />
          <stop offset="0.5" stopColor={GOLD.light} />
          <stop offset="0.75" stopColor={GOLD.mid} />
          <stop offset="1" stopColor={GOLD.dark} />
        </linearGradient>
      </defs>
      <g filter={`url(#${id("glow")})`}>
        <polyline
          points={pts}
          fill="none"
          stroke={`url(#${id("line")})`}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {/* Две кометы стекают от верхних углов и встречаются под центральным блоком. */}
        <Comet pts={halfL} color={GOLD.mid} width={3.5} dur={GOLD_RUN} />
        <Comet pts={halfR} color={GOLD.mid} width={3.5} dur={GOLD_RUN} />
      </g>
      {/* Вспышка в момент встречи комет. */}
      <ellipse
        className="duel-meet"
        cx={L + w / 2}
        cy={yC}
        rx={w * 0.16}
        ry="3"
        fill={GOLD.light}
        style={{ animationDuration: `${GOLD_RUN}s` }}
      />
      {burst > 0 && burstTone && (
        // Взят матч: рамка на секунду загорается цветом стороны, взявшей матч.
        <polyline
          key={burst}
          points={pts}
          fill="none"
          stroke={TONE[burstTone].neon}
          strokeWidth="4"
          strokeLinejoin="round"
          className="duel-gold-burst"
          filter={`url(#${id("glow")})`}
        />
      )}
    </>
  );
}

function SideText({
  g,
  p,
  right,
}: {
  g: SideGeo;
  p: DuelPlayer;
  right: boolean;
}) {
  const { h, s, total } = g;
  const mid = s / 2; // сдвиг скошенной линии на середине высоты
  const box = (l: number, r: number) =>
    right ? { left: total - r, width: r - l } : { left: l, width: r - l };
  return (
    <>
      <div
        className="absolute top-0 flex items-center justify-center font-display font-bold leading-none text-white"
        style={{
          ...box(g.scoreA + mid, g.scoreB + mid),
          height: h,
          fontSize: h * 0.8,
          textShadow: SCORE_SHADOW,
        }}
      >
        <Score value={p.score} />
      </div>
      <div
        className={`absolute top-0 flex items-center gap-3 ${right ? "flex-row-reverse" : ""}`}
        style={{ ...box(g.nameA + mid + 12, g.nameB + mid - 14), height: h }}
      >
        <Flag code={p.flag} />
        <Name name={p.name} size={h * 0.46} right={right} />
      </div>
    </>
  );
}

function leadOf(a: number, b: number): Lead {
  return a > b ? "win" : a < b ? "lose" : "tie";
}

function SideBoard({
  duel,
  w,
  h,
  uid,
}: {
  duel: DuelState;
  w: number;
  h: number;
  uid: string;
}) {
  const g = sideGeometry(w, h);
  const { left, right, leftIdx } = duelSides(duel);
  // Вспышки привязаны к игроку: смена сторон очко не изображает.
  const b0 = useBurst(duel.players[0].score);
  const b1 = useBurst(duel.players[1].score);
  const [burstL, burstR] = leftIdx === 0 ? [b0, b1] : [b1, b0];
  const [last, setLast] = useState<{
    b0: number;
    b1: number;
    tone: Tone | null;
  }>({ b0, b1, tone: null });
  if (last.b0 !== b0 || last.b1 !== b1) {
    // Тон рамки - сторона того, кто взял матч последним.
    const scorer = b0 !== last.b0 ? 0 : 1;
    setLast({ b0, b1, tone: scorer === leftIdx ? "blue" : "red" });
  }
  return (
    <div
      className="absolute top-0"
      style={{ left: -g.gameLeft, width: g.total, height: h }}
    >
      <svg
        width={g.total}
        height={h}
        overflow="visible"
        className="absolute left-0 top-0"
      >
        <SideFrame
          g={g}
          tone="blue"
          uid={uid}
          mirror={false}
          lead={leadOf(left.score, right.score)}
          burst={burstL}
        />
        <SideFrame
          g={g}
          tone="red"
          uid={uid}
          mirror
          lead={leadOf(right.score, left.score)}
          burst={burstR}
        />
        <GoldFrame
          g={g}
          w={w}
          uid={uid}
          burstTone={last.tone}
          burst={b0 + b1}
        />
      </svg>
      <SideText g={g} p={left} right={false} />
      <SideText g={g} p={right} right />
    </div>
  );
}

/* ---------- Вариант below: лента под игровым табло ---------- */

const BELOW_GAP = 4; // от низа игрового табло до ленты
const BELOW_SEG_GAP = 5; // щель между плашкой и центральной вставкой

/** Половина ленты, нарисованная как левая; правая - зеркалом. */
function BelowFrame({
  rw,
  rh,
  cw,
  tone,
  uid,
  mirror,
  lead,
  burst,
}: {
  rw: number;
  rh: number;
  cw: number;
  tone: Tone;
  uid: string;
  mirror: boolean;
  lead: Lead;
  burst: number;
}) {
  const l = LEAD[lead];
  const t = TONE[tone];
  const s = rh * K;
  const id = (n: string) => `${uid}b${tone}${n}`;
  const cL = rw / 2 - cw / 2; // левый край центральной вставки (верх)
  const plateB = cL - BELOW_SEG_GAP;
  const half = rw / 2;
  return (
    <g transform={mirror ? `translate(${rw} 0) scale(-1 1)` : undefined}>
      <defs>
        <ToneDefs
          id={id}
          tone={tone}
          x={-60}
          y={-40}
          width={rw + 120}
          height={rh + 100}
        />
      </defs>
      {/* Плашка игрока: «\» с обеих сторон, как блоки игры. */}
      <polygon points={para(0, plateB, 0, rh)} fill="#04060c" />
      <polygon
        points={para(2, plateB - 2, 2, rh - 2)}
        fill={`url(#${id("plate")})`}
      />
      <polygon
        points={para(2, plateB - 2, 2, rh / 2)}
        fill={`url(#${id("gloss")})`}
      />
      {/* Левая половина центральной вставки: сужается книзу, как центральный блок игры. */}
      <polygon
        points={`${cL},0 ${half},0 ${half},${rh} ${cL + s},${rh}`}
        fill="#06080e"
        opacity="0.94"
      />
      <polygon
        points={`${cL},0 ${half},0 ${half},${rh / 2} ${cL + s / 2},${rh / 2}`}
        fill={`url(#${id("gloss")})`}
      />

      <g filter={`url(#${id("glow")})`} opacity={l.opacity}>
        <Neon
          id={id("top")}
          tone={tone}
          x1={2}
          x2={plateB - 2}
          y={1}
          width={1.6}
          hot={0.7}
        />
        <line
          x1={plateB}
          y1={0}
          x2={plateB + s}
          y2={rh}
          stroke={t.core}
          strokeWidth="2"
        />
        <line
          x1={0}
          y1={0}
          x2={s}
          y2={rh}
          stroke={t.neon}
          strokeWidth="1.6"
          opacity="0.8"
        />
        <line
          x1={cL}
          y1={0}
          x2={cL + s}
          y2={rh}
          stroke={t.neon}
          strokeWidth="1.4"
        />
        {/* Нижний неон идёт под всей лентой, у середины встречается с цветом другой стороны. */}
        <Neon
          id={id("bottom")}
          tone={tone}
          x1={s}
          x2={half}
          y={rh + 1}
          width={l.width}
          hot={0.62}
        />
        <Comet
          pts={[
            [s, rh + 1],
            [half, rh + 1],
          ]}
          color={t.neon}
          width={l.width + 1}
          dur={l.run}
        />
        <Comet
          pts={[
            [2, 1],
            [plateB - 2, 1],
          ]}
          color={t.neon}
          width={2}
          dur={l.run * 1.3}
          delay={l.run * 0.5}
        />
      </g>
      {burst > 0 && (
        <g key={burst} filter={`url(#${id("glow")})`}>
          <polygon
            points={para(0, plateB, 0, rh)}
            fill={t.core}
            className="duel-flash"
          />
          <Comet
            pts={[
              [s, rh + 1],
              [half, rh + 1],
            ]}
            color={t.neon}
            width={7}
            dur={0.9}
            once
          />
        </g>
      )}
      <g className="duel-flare">
        <ellipse
          cx={plateB + s}
          cy={rh}
          rx="18"
          ry="3.5"
          fill={`url(#${id("flare")})`}
        />
        <ellipse
          cx={plateB * 0.7}
          cy={1}
          rx="26"
          ry="2.5"
          fill={`url(#${id("flare")})`}
        />
      </g>
    </g>
  );
}

function BelowBoard({
  duel,
  w,
  h,
  uid,
}: {
  duel: DuelState;
  w: number;
  h: number;
  uid: string;
}) {
  const rw = w * 1.55;
  const rh = Math.round(h * 0.7);
  const cw = rh * 3.7; // вставка «Счёт серии» вмещает 10 : 10
  const s = rh * K;
  const { left, right, leftIdx } = duelSides(duel);
  const b0 = useBurst(duel.players[0].score);
  const b1 = useBurst(duel.players[1].score);
  const [burstL, burstR] = leftIdx === 0 ? [b0, b1] : [b1, b0];
  const plateB = rw / 2 - cw / 2 - BELOW_SEG_GAP;
  const mid = s / 2;
  const nameBox = (r: boolean) => {
    const l = 14 + mid + 6;
    const rr = plateB + mid - 12;
    return r ? { left: rw - rr, width: rr - l } : { left: l, width: rr - l };
  };
  return (
    <div
      className="absolute"
      style={{
        top: h + BELOW_GAP,
        left: w / 2 - rw / 2,
        width: rw,
        height: rh + 4,
      }}
    >
      <svg
        width={rw}
        height={rh + 4}
        overflow="visible"
        className="absolute left-0 top-0"
      >
        <BelowFrame
          rw={rw}
          rh={rh}
          cw={cw}
          tone="blue"
          uid={uid}
          mirror={false}
          lead={leadOf(left.score, right.score)}
          burst={burstL}
        />
        <BelowFrame
          rw={rw}
          rh={rh}
          cw={cw}
          tone="red"
          uid={uid}
          mirror
          lead={leadOf(right.score, left.score)}
          burst={burstR}
        />
      </svg>
      {[left, right].map((p, i) => (
        <div
          key={i}
          className={`absolute top-0 flex items-center gap-2.5 ${i ? "flex-row-reverse" : ""}`}
          style={{ ...nameBox(!!i), height: rh }}
        >
          <Flag code={p.flag} />
          <Name name={p.name} size={rh * 0.5} right={!!i} />
        </div>
      ))}
      <div
        className="absolute top-0 flex flex-col items-center justify-center"
        style={{ left: rw / 2 - cw / 2, width: cw, height: rh }}
      >
        <span
          className="font-display text-white/85 uppercase leading-none tracking-wide"
          style={{ fontSize: rh * 0.23 }}
        >
          Счёт серии
        </span>
        <span
          className="font-display font-bold leading-none text-white"
          style={{
            fontSize: rh * 0.56,
            textShadow: SCORE_SHADOW,
            marginTop: rh * 0.04,
          }}
        >
          <Score value={left.score} />
          <span className="mx-[0.3em] text-white/70">:</span>
          <Score value={right.score} />
        </span>
      </div>
    </div>
  );
}

/* ---------- Сцена ---------- */

/** Макет игрового табло для превью в кабинете: по нему видно, как встанет наше. */
function GameGhost({ w, h }: { w: number; h: number }) {
  const s = h * K;
  const kt = w * GAME_KILL_BLOCK; // правый край блока киллов по верху
  const c0 = kt + s + GAME_CENTER_GAP / 2;
  const hc = h * GAME_CENTER_BOTTOM;
  return (
    <svg
      width={w}
      height={h}
      overflow="visible"
      className="absolute left-0 top-0"
    >
      <g fill="#6b6f80" opacity="0.85">
        <polygon points={para(0, kt, 0, h)} />
        <polygon
          points={`${kt + GAME_CENTER_GAP},0 ${w - kt - GAME_CENTER_GAP},0 ${w - c0},${hc} ${c0},${hc}`}
        />
        <polygon
          points={`${w - kt},0 ${w},0 ${w - s},${h} ${w - kt - s},${h}`}
        />
      </g>
      <g
        fill="#fff"
        fontFamily="sans-serif"
        fontWeight="700"
        textAnchor="middle"
      >
        <text x={kt / 2 + s / 2} y={h * 0.68} fontSize={h * 0.55}>
          0
        </text>
        <text x={w / 2} y={h * 0.42} fontSize={h * 0.28}>
          Цель: 40
        </text>
        <text x={w - kt / 2 - s / 2} y={h * 0.68} fontSize={h * 0.55}>
          0
        </text>
      </g>
    </svg>
  );
}

const BOARD_CSS = `@keyframes duel-pop{0%{transform:scale(1.55);opacity:.4}100%{transform:scale(1);opacity:1}}
.duel-pop{animation:duel-pop .35s ease-out}
@keyframes duel-flare{0%,100%{opacity:.7}50%{opacity:1}}
.duel-flare{animation:duel-flare 2.4s ease-in-out infinite}
@keyframes duel-glide{0%{cx:var(--x1);fill-opacity:0}12%{fill-opacity:1}88%{fill-opacity:1}100%{cx:var(--x2);fill-opacity:0}}
.duel-glide{fill-opacity:0;animation:duel-glide linear infinite}
.duel-glide-once{fill-opacity:0;animation:duel-glide ease-out 1}
@keyframes duel-meet{0%{opacity:.9}10%,84%{opacity:.25}97%{opacity:1}100%{opacity:.9}}
.duel-meet{opacity:.25;animation:duel-meet linear infinite}
@keyframes duel-flash{0%{opacity:.42}100%{opacity:0}}
.duel-flash{opacity:0;animation:duel-flash .8s ease-out 1}
@keyframes duel-gold-burst{0%,30%{opacity:1}100%{opacity:0}}
.duel-gold-burst{opacity:0;animation:duel-gold-burst 1.4s ease-out 1}
@media (prefers-reduced-motion:reduce){.duel-pop,.duel-flare,.duel-glide,.duel-meet{animation:none}.duel-glide,.duel-glide-once,.duel-motion{display:none}}`;

/** Табло на кадре 1920 в ширину: точка отсчёта - игровое табло по центру сверху (fit). ghost - макет игрового табло для превью. */
export function DuelStage({
  duel,
  ghost = false,
}: {
  duel: DuelState;
  ghost?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { w, h, top, scale } = duel.fit;
  return (
    <div className="absolute inset-x-0 flex justify-center" style={{ top }}>
      <style>{BOARD_CSS}</style>
      <div
        className="relative flex-none"
        style={{
          width: w,
          height: h,
          transform: `scale(${scale})`,
          transformOrigin: "top center",
        }}
      >
        {ghost && <GameGhost w={w} h={h} />}
        {duel.layout === "below" ? (
          <BelowBoard duel={duel} w={w} h={h} uid={uid} />
        ) : (
          <SideBoard duel={duel} w={w} h={h} uid={uid} />
        )}
      </div>
    </div>
  );
}
