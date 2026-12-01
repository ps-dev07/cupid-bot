export type MessageLike = {
  id: string;
  url: string;
};

export type TextSendableChannel = {
  send: (...args: unknown[]) => Promise<MessageLike>;
};

export function isTextSendable(channel: unknown): channel is TextSendableChannel {
  return Boolean(channel && typeof (channel as TextSendableChannel).send === "function");
}
