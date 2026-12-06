import { DuelOverlay } from "@/components/duel/duel-overlay";

/* Табло дуэли для OBS: /overlay/duel, источник «Браузер» 1920×1080. Вид и подгонка под игровое табло -
   в «Кабинет → Табло дуэли», сохраняются на сервере. */

export const metadata = { title: "Табло дуэли — Лига Ultimate Royale" };

export default function DuelOverlayPage() {
  return <DuelOverlay />;
}
