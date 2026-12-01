export interface GiftType {
  id: string;
  name: string;
  emoji: string;
}

export interface AppConfig {
  enabled: boolean;
  moderatorRoleIds: string[];
  allowChannelIds: string[];
  errorChannelId: string;
  modLogChannelId: string;
  rateLimit: {
    max: number;
    windowMs: number;
  };
  redactLogs: boolean;
  dmRecipient: boolean;
}

export interface SendFlowState {
  recipientId?: string;
  channelId?: string;
  giftType?: string;
  content?: string;
}
