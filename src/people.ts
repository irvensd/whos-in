export type PlayerIdentity = { id: string; name: string; username: string | null; skillLevel?: string; avatarVersion?: string };

export type PlayerConnection = {
  requestId: string;
  player: PlayerIdentity;
  status: 'incoming' | 'outgoing' | 'connected';
  favorite?: boolean;
  connectedAt?: string | null;
};

export type PlayerDirectory = { username: string | null; connections: PlayerConnection[] };
export const invitePreferences = ['players', 'connections', 'nobody'] as const;
export type InvitePreference = typeof invitePreferences[number];
export type InteractionPreferences = { allowRequests: boolean; groupInvites: InvitePreference; gameInvites: InvitePreference };
export type SafetyPreferences = InteractionPreferences & { visibility: 'players' | 'connections' };
export type PlayerSafety = SafetyPreferences & { blocked: PlayerIdentity[] };
export const defaultInteractionPreferences: InteractionPreferences = {
  allowRequests: true, groupInvites: 'connections', gameInvites: 'connections',
};

export function validSafetyPreferences(value: Record<string, unknown>): value is SafetyPreferences {
  return (value.visibility === 'players' || value.visibility === 'connections') && typeof value.allowRequests === 'boolean'
    && invitePreferences.some((item) => item === value.groupInvites) && invitePreferences.some((item) => item === value.gameInvites);
}

export function invitationAllowed(preference: InvitePreference, connected: boolean, blocked: boolean): boolean {
  return !blocked && (preference === 'players' || (preference === 'connections' && connected));
}

export const reportReasons = {
  harassment: 'Harassment or bullying',
  spam: 'Spam or unwanted invitations',
  impersonation: 'Fake account or impersonation',
  profile_content: 'Inappropriate profile content',
  unsafe_conduct: 'Unsafe or inappropriate conduct',
  other: 'Other',
} as const;
export type ReportReason = keyof typeof reportReasons;
export const reportStatuses = { submitted: 'Submitted', under_review: 'Under review', resolved: 'Resolved', dismissed: 'Dismissed' } as const;
export type PlayerReport = { id: string; reason: ReportReason; status: keyof typeof reportStatuses; createdAt: string; playerName: string | null };

export function validReport(reason: string, description: string): reason is ReportReason {
  return Object.hasOwn(reportReasons, reason) && Array.from(description.trim()).length <= 1000;
}

export type PlayerAction =
  | { type: 'username'; username: string }
  | { type: 'request'; playerId: string }
  | { type: 'cancel' | 'remove'; requestId: string }
  | { type: 'respond'; requestId: string; accept: boolean };

const reservedUsernames = new Set(['admin', 'administrator', 'help', 'moderator', 'support', 'system', 'who_s_in', 'whosin']);

export function claimableUsername(value: string): string | null {
  const username = normalizeUsername(value);
  return username && !reservedUsernames.has(username) && !username.startsWith('demo_') ? username : null;
}

export const usernameHelp = 'Use 3–24 letters, numbers, or underscores.';

export const usernameClaimHelp = 'Use 3–24 letters, numbers, or underscores. Some system names are reserved.';

export function normalizeUsername(value: string): string | null {
  const candidate = value.trim().replace(/^@/, '');
  return /^[a-zA-Z0-9_]{3,24}$/.test(candidate) ? candidate.toLowerCase() : null;
}
