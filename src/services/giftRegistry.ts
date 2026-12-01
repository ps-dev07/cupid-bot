import fs from "node:fs";
import type { GiftType } from "../types";

const DEFAULT_GIFTS: GiftType[] = [
  { id: "flowers", name: "Flowers", emoji: "💐" },
  { id: "candies", name: "Candies", emoji: "🍬" },
  { id: "hearts", name: "Hearts", emoji: "💖" },
  { id: "kisses", name: "Kisses", emoji: "💋" },
  { id: "teddy", name: "Teddy", emoji: "🧸" },
  { id: "card", name: "Card", emoji: "💌" },
  { id: "iou", name: "IOU", emoji: "📜" }
];

export function loadGiftRegistry(imagesRoot: string): GiftType[] {
  const gifts = new Map(DEFAULT_GIFTS.map((gift) => [gift.id, gift]));
  if (fs.existsSync(imagesRoot)) {
    const entries = fs.readdirSync(imagesRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const id = entry.name;
      if (!gifts.has(id)) {
        gifts.set(id, { id, name: titleCase(id), emoji: "🎁" });
      }
    }
  }
  return Array.from(gifts.values());
}

export function getGiftLabel(gifts: GiftType[], id?: string): string {
  if (!id || id === "none") {
    return "No gift";
  }
  const gift = gifts.find((entry) => entry.id === id);
  return gift ? `${gift.emoji} ${gift.name}` : id;
}

function titleCase(value: string): string {
  return value
    .split(/[-_\s]+/)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}
