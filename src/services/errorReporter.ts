import { type Client } from "discord.js";
import { serializeError, truncate } from "../utils/errors";
import { isTextSendable, type TextSendableChannel } from "../utils/discord";

export async function reportError(options: {
  client: Client;
  channelId: string;
  correlationId: string;
  context: Record<string, unknown>;
  error: unknown;
}): Promise<void> {
  const { client, channelId, correlationId, context, error } = options;
  if (!channelId) {
    return;
  }
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!isTextSendable(channel)) {
    return;
  }
  const { message, stack } = serializeError(error);
  const payload = [
    `Error ID: ${correlationId}`,
    `Context: ${JSON.stringify(context)}`,
    `Message: ${message}`,
    stack ? `Stack: ${truncate(stack, 1200)}` : undefined
  ]
    .filter(Boolean)
    .join("\n");

  const sendable = channel as TextSendableChannel;
  await sendable.send({ content: truncate(payload, 1900) }).catch(() => undefined);
}
