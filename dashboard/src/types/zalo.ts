export type NavSection =
  | "overview"
  | "accounts"
  | "groups"
  | "friends"
  | "members"
  | "messaging"
  | "logs"
  | "settings";

export interface ZaloAccount {
  uid: string;
  name: string;
  phone: string;
  avatar: string;
  savedAt: string;
  live?: boolean;
  checkError?: string;
  checkReason?: string;
}

export interface MeResponse {
  loggedIn: boolean;
  uid?: string;
  name?: string;
  phone?: string;
  avatar?: string;
  savedAt?: string;
  error?: string;
  reason?: string;
  accounts?: ZaloAccount[];
}

export interface LoginStatus {
  status: "idle" | "waiting_qr" | "scanned" | "ok" | "error";
  qrDataUrl: string | null;
  uid: string | null;
  error: string | null;
}

export interface ZaloGroup {
  grid: string;
  name: string;
  total: number;
  max: number;
  avatar: string;
  isHidden: boolean;
  isReadOnly?: boolean;
  hasImportedReactions?: boolean;
  hasSavedActivity?: boolean;
  activityUpdatedAt?: string;
  isAdmin: boolean;
  link: string;
  ownerUid?: string;
  ownerUids?: string[];
  ownerName?: string;
}

export interface ZaloFriend {
  uid: string;
  name: string;
  zaloName: string;
  phone: string;
  avatar: string;
  ownerUid?: string;
  ownerUids?: string[];
  ownerName?: string;
}

export interface ZaloMember {
  uid: string;
  name: string;
  zaloName: string;
  isAdmin: boolean;
  fromChat: boolean;
  fromReaction?: boolean;
  reactionSource?: string;
  sources?: string[];
  membershipEvidence?: "current" | "observed";
  reactionMessageIds?: string[];
  reactionTypes?: number[];
  groupId?: string;
  fromBoard?: boolean;
  fromLink?: boolean;
  groupName?: string;
  avatar: string;
  lastSeen?: string;
}

export interface JobStatus {
  id?: number;
  type?: "invite" | "send" | "addfriend" | "join";
  running: boolean;
  stopRequested?: boolean;
  total?: number;
  done?: number;
  sent?: number;
  errors?: number;
  logs: string[];
}

export interface MultiScanStatus {
  running: boolean;
  totalGroups?: number;
  doneGroups?: number;
  currentGroup?: string;
  totalUnique?: number;
  totalFromChat?: number;
  failedGroups?: Array<{ grid: string; accountUid: string; error: string }>;
  members: ZaloMember[];
}

export interface RealtimeStatus {
  accountUid?: string;
  active: boolean;
  connecting?: boolean;
  count: number;
  error: string | null;
  members: ZaloMember[];
}

export interface PhoneSyncStatus {
  running: boolean;
  status: string;
  message: string;
  accountUid?: string;
  startedAt?: string;
  completedAt?: string;
  syncCompleted?: boolean;
  warning?: string;
  error?: string | null;
  days?: number;
}

export interface ZdbSyncStatus extends PhoneSyncStatus {
  grid?: string;
  groupName?: string;
  report?: {
    targetFiles?: number;
    rows?: number;
    reactorUids?: number;
    senderUids?: number;
  };
}

export interface ActivityEntry {
  id: string;
  time: string;
  title: string;
  detail: string;
  status: "success" | "warning" | "error" | "info";
}

export interface SystemSettings {
  maskSensitive: boolean;
  mergeAllAccounts: boolean;
  defaultInviteBatch: number;
  defaultInviteDelay: number;
  defaultSendDelay: number;
  defaultJoinDelay: number;
  defaultRepeatCount: number;
  defaultMaxTargets: number;
  defaultChatDepth: number;
}
