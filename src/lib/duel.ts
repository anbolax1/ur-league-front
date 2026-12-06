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
export function duelSides(d: DuelState): { left: DuelPlayer; right: DuelPlayer; leftIdx: 0 | 1; rightIdx: 0 | 1 } {
  const leftIdx = d.swapped ? 1 : 0;
  const rightIdx = d.swapped ? 0 : 1;
  return { left: d.players[leftIdx], right: d.players[rightIdx], leftIdx, rightIdx };
}

/** Страны для выбора флага; картинки лежат в /public/flags. */
export const DUEL_FLAGS: [string, string][] = [
  ["kz", "Казахстан"], ["ru", "Россия"], ["ua", "Украина"], ["by", "Беларусь"], ["uz", "Узбекистан"],
  ["kg", "Кыргызстан"], ["tj", "Таджикистан"], ["tm", "Туркменистан"], ["az", "Азербайджан"], ["am", "Армения"],
  ["ge", "Грузия"], ["md", "Молдова"], ["lv", "Латвия"], ["lt", "Литва"], ["ee", "Эстония"],
  ["pl", "Польша"], ["de", "Германия"], ["fr", "Франция"], ["gb", "Великобритания"], ["es", "Испания"],
  ["it", "Италия"], ["pt", "Португалия"], ["nl", "Нидерланды"], ["be", "Бельгия"], ["ch", "Швейцария"],
  ["at", "Австрия"], ["cz", "Чехия"], ["sk", "Словакия"], ["hu", "Венгрия"], ["ro", "Румыния"],
  ["bg", "Болгария"], ["rs", "Сербия"], ["hr", "Хорватия"], ["si", "Словения"], ["gr", "Греция"],
  ["tr", "Турция"], ["il", "Израиль"], ["sa", "Саудовская Аравия"], ["ae", "ОАЭ"], ["ir", "Иран"],
  ["iq", "Ирак"], ["eg", "Египет"], ["ma", "Марокко"], ["dz", "Алжир"], ["tn", "Тунис"],
  ["us", "США"], ["ca", "Канада"], ["mx", "Мексика"], ["br", "Бразилия"], ["ar", "Аргентина"],
  ["cl", "Чили"], ["co", "Колумбия"], ["cn", "Китай"], ["jp", "Япония"], ["kr", "Южная Корея"],
  ["in", "Индия"], ["id", "Индонезия"], ["vn", "Вьетнам"], ["th", "Таиланд"], ["ph", "Филиппины"],
  ["au", "Австралия"], ["nz", "Новая Зеландия"], ["za", "ЮАР"], ["ng", "Нигерия"], ["se", "Швеция"],
  ["no", "Норвегия"], ["fi", "Финляндия"], ["dk", "Дания"], ["ie", "Ирландия"],
];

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
          const o = JSON.parse(ev.data as string) as { type?: string; duel?: DuelState };
          if (o.type === "duel" && o.duel?.players) setDuel(withDefaults(o.duel));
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
