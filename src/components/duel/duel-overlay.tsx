"use client";

import { useDuelFeed } from "@/lib/duel";
import { DuelStage } from "./duel-board";

export function DuelOverlay() {
  const duel = useDuelFeed();
  return (
    <main className="fixed inset-0 overflow-hidden">
      <DuelStage duel={duel} />
    </main>
  );
}
