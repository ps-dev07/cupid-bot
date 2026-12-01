import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { AppConfig } from "../types";

const ConfigSchema = z.object({
  enabled: z.boolean().default(true),
  moderatorRoleIds: z.array(z.string()).default([]),
  allowChannelIds: z.array(z.string()).default([]),
  errorChannelId: z.string().default(""),
  modLogChannelId: z.string().default(""),
  rateLimit: z
    .object({
      max: z.number().int().positive().default(5),
      windowMs: z.number().int().positive().default(10 * 60 * 1000)
    })
    .default({ max: 5, windowMs: 10 * 60 * 1000 }),
  redactLogs: z.boolean().default(true),
  dmRecipient: z.boolean().default(true)
});

export function getConfigPath(): string {
  return process.env.CONFIG_PATH || path.join(process.cwd(), "config", "config.json");
}

export function loadConfig(configPath: string): AppConfig {
  if (!fs.existsSync(configPath)) {
    throw new Error(`Config file not found at ${configPath}`);
  }
  const raw = fs.readFileSync(configPath, "utf8");
  const parsed = JSON.parse(raw);
  return ConfigSchema.parse(parsed);
}

export function saveConfig(configPath: string, config: AppConfig): void {
  const dir = path.dirname(configPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

export { ConfigSchema };
