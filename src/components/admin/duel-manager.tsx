"use client";

import * as React from "react";
import { api, errorText } from "@/lib/api";
import { Panel } from "@/components/ui/card";
import { SectionHead } from "@/components/ui/section-head";
import { DuelStage } from "@/components/duel/duel-board";
import {
  DEFAULT_DUEL,
  duelFlagOptions,
  DUEL_NAME_MAX,
  DUEL_SCORE_MAX,
  duelSides,
  withDefaults,
  type DuelFit,
  type DuelLayout,
  type DuelPlayer,
  type DuelState,
} from "@/lib/duel";

const FLAGS = duelFlagOptions();
const SAVE_DELAY_MS = 400; // ник и подгонка уходят на сервер после паузы в наборе
const PREVIEW_SCALE = 0.5; // превью - верх кадра 1920 в половину размера

const LAYOUTS: [DuelLayout, string][] = [
  ["side", "Сбоку от счёта"],
  ["below", "Под счётом"],
];

/** Поля подгонки под игровое табло: подпись, шаг. */
const FIT_FIELDS: [keyof DuelFit, string, number][] = [
  ["w", "Ширина игрового табло, px", 1],
  ["h", "Высота игрового табло, px", 1],
  ["top", "Отступ сверху, px", 1],
  ["scale", "Масштаб", 0.05],
];

function PlayerCard({
  p,
  tone,
  onName,
  onFlag,
  onBump,
}: {
  p: DuelPlayer;
  tone: "blue" | "red";
  onName: (v: string) => void;
  onFlag: (v: string) => void;
  onBump: (d: number) => void;
}) {
  const ring = tone === "blue" ? "border-[#2f7bff]" : "border-[#ff4d4d]";
  return (
    <div
      className={`flex flex-1 flex-col gap-3 rounded-lg border-2 p-4 ${ring}`}
    >
      <div className="text-xs font-semibold uppercase tracking-wider text-muted">
        {tone === "blue" ? "Слева · синий" : "Справа · красный"}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Никнейм
        <input
          className="input"
          value={p.name}
          maxLength={DUEL_NAME_MAX}
          onChange={(e) => onName(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Флаг
        <select
          className="input"
          value={p.flag}
          onChange={(e) => onFlag(e.target.value)}
        >
          <option value="">Без флага</option>
          <optgroup label="Частые">
            {FLAGS.popular.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Все страны">
            {FLAGS.all.map(([code, name]) => (
              <option key={`all-${code}`} value={code}>
                {name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="btn"
          onClick={() => onBump(-1)}
          disabled={p.score <= 0}
          aria-label="Минус один"
        >
          −1
        </button>
        <span className="min-w-[3ch] text-center font-display text-4xl tnum">
          {p.score}
        </span>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onBump(1)}
          disabled={p.score >= DUEL_SCORE_MAX}
          aria-label="Плюс один"
        >
          +1
        </button>
      </div>
    </div>
  );
}

export function DuelManager() {
  const [duel, setDuel] = React.useState<DuelState>(DEFAULT_DUEL);
  const [loaded, setLoaded] = React.useState(false);
  const [err, setErr] = React.useState("");
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    api
      .get<DuelState>("/duel")
      .then((d) => d?.players && setDuel(withDefaults(d)))
      .catch((e) => setErr(errorText(e)))
      .finally(() => setLoaded(true));
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const save = React.useCallback((next: DuelState) => {
    setDuel(next);
    setErr("");
    api.put<DuelState>("/duel", next).catch((e) => setErr(errorText(e)));
  }, []);

  /** Набор текста и чисел уходит на сервер после паузы, кнопки - сразу. */
  function commit(next: DuelState, debounce: boolean) {
    if (timer.current) clearTimeout(timer.current);
    if (!debounce) return save(next);
    setDuel(next);
    timer.current = setTimeout(() => save(next), SAVE_DELAY_MS);
  }

  function patch(idx: 0 | 1, change: Partial<DuelPlayer>, debounce = false) {
    const players = [...duel.players] as DuelState["players"];
    players[idx] = { ...players[idx], ...change };
    commit({ ...duel, players }, debounce);
  }

  const setFit = (key: keyof DuelFit, v: number) =>
    Number.isFinite(v) &&
    commit({ ...duel, fit: { ...duel.fit, [key]: v } }, true);

  const bump = (idx: 0 | 1, d: number) =>
    patch(idx, {
      score: Math.max(0, Math.min(DUEL_SCORE_MAX, duel.players[idx].score + d)),
    });
  const swap = () => save({ ...duel, swapped: !duel.swapped });
  const reset = () =>
    save({
      ...duel,
      players: duel.players.map((p) => ({
        ...p,
        score: 0,
      })) as DuelState["players"],
    });

  const { leftIdx, rightIdx } = duelSides(duel);
  // Высота превью: табло и лента под ним с запасом под свечение.
  const previewH =
    Math.max(0, duel.fit.top) + duel.fit.h * duel.fit.scale * 2 + 40;

  return (
    <div className="flex flex-col gap-4">
      <SectionHead title="Табло дуэли" />
      <Panel>
        <div className="mb-3 flex flex-wrap gap-2">
          {LAYOUTS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`btn ${duel.layout === value ? "btn-primary" : ""}`}
              onClick={() => save({ ...duel, layout: value })}
              aria-pressed={duel.layout === value}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mb-4 overflow-x-auto rounded-lg bg-[#2a2e38] p-3">
          <div
            style={{
              width: 1920 * PREVIEW_SCALE,
              height: previewH * PREVIEW_SCALE,
            }}
            className="overflow-hidden"
          >
            <div
              className="relative origin-top-left"
              style={{
                width: 1920,
                height: previewH,
                transform: `scale(${PREVIEW_SCALE})`,
              }}
            >
              <DuelStage duel={duel} ghost />
            </div>
          </div>
        </div>
        {err && <p className="mb-3 text-sm text-danger">{err}</p>}
        {!loaded ? (
          <p className="text-muted">Загрузка…</p>
        ) : (
          <>
            <div className="flex flex-col gap-4 md:flex-row">
              {/* Карточки идут в порядке сторон: счёт остаётся у игрока, меняется только место. */}
              <PlayerCard
                key={leftIdx}
                p={duel.players[leftIdx]}
                tone="blue"
                onName={(v) => patch(leftIdx, { name: v }, true)}
                onFlag={(v) => patch(leftIdx, { flag: v })}
                onBump={(d) => bump(leftIdx, d)}
              />
              <PlayerCard
                key={rightIdx}
                p={duel.players[rightIdx]}
                tone="red"
                onName={(v) => patch(rightIdx, { name: v }, true)}
                onFlag={(v) => patch(rightIdx, { flag: v })}
                onBump={(d) => bump(rightIdx, d)}
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className="btn" onClick={swap}>
                Поменять стороны
              </button>
              <button type="button" className="btn" onClick={reset}>
                Сбросить счёт 0 - 0
              </button>
            </div>
          </>
        )}
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Подгонка под игровое табло
          </summary>
          <p className="mt-2 text-sm text-muted">
            Если в OBS плашки встали не вплотную к игровому счёту или залезают
            на него - поправьте размер игрового табло в пикселях кадра
            1920×1080. Изменения сразу видны в эфире.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {FIT_FIELDS.map(([key, label, step]) => (
              <label key={key} className="flex flex-col gap-1 text-sm">
                {label}
                <input
                  type="number"
                  className="input"
                  step={step}
                  value={duel.fit[key]}
                  onChange={(e) => setFit(key, e.target.valueAsNumber)}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="btn mt-3"
            onClick={() => save({ ...duel, fit: DEFAULT_DUEL.fit })}
          >
            Вернуть по умолчанию
          </button>
        </details>
        <p className="mt-4 text-sm text-muted">
          Ссылка для OBS: <code>/overlay/duel</code> - источник «Браузер»,
          1920×1080.
        </p>
      </Panel>
    </div>
  );
}
