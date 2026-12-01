import fs from "node:fs";
import path from "node:path";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);

export function pickImage(imagesRoot: string, giftType: string): string | null {
  const dir = path.join(imagesRoot, giftType);
  if (!fs.existsSync(dir)) {
    return null;
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => IMAGE_EXTENSIONS.has(path.extname(name).toLowerCase()))
    .map((name) => path.join(dir, name));
  if (files.length === 0) {
    return null;
  }
  const index = Math.floor(Math.random() * files.length);
  return files[index] || null;
}
