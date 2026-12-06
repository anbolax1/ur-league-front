"use client";

/* Ручное табло дуэли для OBS: два игрока, счёт хранится у игрока, а не у стороны.
   Источник правды - сервер: оверлей слушает тот же WS, что и основной, и берёт сообщения type=duel. */

import * as React from "react";
import { api } from "@/lib/api";
import { overlayWsUrl } from "@/lib/ws";

export interface DuelPlayer {
  name: string;
  /** Двухбуквенный код страны (kz, ru) или пусто. */
  flag: string;
  score: number;
}

/** side - ленты по бокам игрового табло, below - лента под ним. */
export type DuelLayout = "side" | "below";

/** Подгонка под игровое табло: его размер на кадре 1920×1080, отступ сверху и масштаб. */
export interface DuelFit {
  w: number;
  h: number;
  top: number;
  scale: number;
}

export interface DuelState {
  players: [DuelPlayer, DuelPlayer];
  /** true - первый игрок справа (стороны поменяли). */
  swapped: boolean;
  layout: DuelLayout;
  fit: DuelFit;
}

export const DUEL_NAME_MAX = 24;
export const DUEL_SCORE_MAX = 99;

export const DEFAULT_DUEL: DuelState = {
  players: [
    { name: "Игрок 1", flag: "kz", score: 0 },
    { name: "Игрок 2", flag: "ru", score: 0 },
  ],
  swapped: false,
  layout: "side",
  fit: { w: 417, h: 58, top: 0, scale: 1 },
};

/** Старое состояние без новых полей дополняется значениями по умолчанию. */
export function withDefaults(d: Partial<DuelState>): DuelState {
  return {
    ...DEFAULT_DUEL,
    ...d,
    fit: { ...DEFAULT_DUEL.fit, ...(d.fit ?? {}) },
  } as DuelState;
}

/** Игроки по сторонам: слева - синяя плашка, справа - красная. */
export function duelSides(d: DuelState): {
  left: DuelPlayer;
  right: DuelPlayer;
  leftIdx: 0 | 1;
  rightIdx: 0 | 1;
} {
  const leftIdx = d.swapped ? 1 : 0;
  const rightIdx = d.swapped ? 0 : 1;
  return {
    left: d.players[leftIdx],
    right: d.players[rightIdx],
    leftIdx,
    rightIdx,
  };
}

/** Коды стран, для которых есть флаг в /public/flags (набор flag-icons). */
const FLAG_CODES = `
ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz
ca cc cd cf cg ch ci ck cl cm cn co cp cr cu cv cw cx cy cz de dg dj dk dm do dz ec ee eg eh er es et eu fi fj
fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu ic id ie il im in io iq
ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk
ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn
pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th
tj tk tl tm tn to tr tt tv tw tz ua ug um un us uy uz va vc ve vg vi vn vu wf ws xk ye yt za zm zw
`
  .trim()
  .split(/\s+/);

/** Частые у нас страны - в начале списка, остальные по алфавиту. */
export const POPULAR_FLAGS = [
  "kz",
  "ru",
  "ua",
  "by",
  "uz",
  "kg",
  "tj",
  "tm",
  "az",
  "am",
  "ge",
  "md",
  "tr",
];

/** Страны для выбора флага с русскими названиями из встроенного справочника браузера. */
export function duelFlagOptions(): {
  popular: [string, string][];
  all: [string, string][];
} {
  const dn = new Intl.DisplayNames(["ru"], { type: "region" });
  const name = (c: string) => dn.of(c.toUpperCase()) ?? c.toUpperCase();
  const all = FLAG_CODES.map((c) => [c, name(c)] as [string, string]).sort(
    (x, y) => x[1].localeCompare(y[1], "ru"),
  );
  return { popular: POPULAR_FLAGS.map((c) => [c, name(c)]), all };
}

const POLL_MS = 5000;

/** Живое табло: снимок по GET, дальше правки по WS; без WS - опрос. */
export function useDuelFeed(): DuelState {
  const [duel, setDuel] = React.useState<DuelState>(DEFAULT_DUEL);

  React.useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let reconnect: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const seed = () =>
      api
        .get<DuelState>("/duel")
        .then((d) => active && d?.players && setDuel(withDefaults(d)))
        .catch(() => {});

    function connect() {
      const url = overlayWsUrl();
      if (!url) {
        poll ??= setInterval(() => void seed(), POLL_MS);
        return;
      }
      try {
        ws = new WebSocket(url);
      } catch {
        poll ??= setInterval(() => void seed(), POLL_MS);
        return;
      }
      ws.onmessage = (ev) => {
        try {
          const o = JSON.parse(ev.data as string) as {
            type?: string;
            duel?: DuelState;
          };
          if (o.type === "duel" && o.duel?.players)
            setDuel(withDefaults(o.duel));
        } catch {
          /* не наше сообщение */
        }
      };
      ws.onopen = () => {
        attempts = 0;
        void seed(); // за время обрыва табло могли поменять
        if (poll) {
          clearInterval(poll);
          poll = null;
        }
      };
      ws.onclose = () => {
        if (!active) return;
        attempts += 1;
        if (attempts >= 3) poll ??= setInterval(() => void seed(), POLL_MS);
        reconnect = setTimeout(connect, Math.min(1000 * attempts, 8000));
      };
      ws.onerror = () => ws?.close();
    }

    void seed();
    connect();
    return () => {
      active = false;
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      if (poll) clearInterval(poll);
      if (reconnect) clearTimeout(reconnect);
    };
  }, []);

  return duel;
}
