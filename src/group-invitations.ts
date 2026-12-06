import type { PlayerIdentity } from './people';
import type { GroupVisibility } from './types';

export const groupInviteLimit = 20;
export const groupInviteStatus = {
  pending: 'Pending', accepted: 'Accepted', declined: 'Declined', canceled: 'Canceled', expired: 'Expired',
} as const;
export type GroupInviteStatus = keyof typeof groupInviteStatus;
export type GroupInviteDecision = 'accept' | 'decline' | 'cancel';

export type GroupInvitation = {
  id: string;
  groupName: string;
  visibility: GroupVisibility;
  venue: string;
  inviter: Pick<PlayerIdentity, 'name' | 'username'>;
  memberCount: number;
  createdAt: string;
  expiresAt: string;
};

export type GroupInvitationInbox = { invitations: GroupInvitation[]; pendingCount: number };
export type HostGroupInvitation = { id: string; player: PlayerIdentity | null; status: GroupInviteStatus; createdAt: string };
export type GroupInvitationHistory = { invitations: HostGroupInvitation[]; nextPage: number | null };
export type EligibleInvitationGroup = { id: string; name: string };
export type InvitationAttempts = { sent: PlayerIdentity[]; failed: { player: PlayerIdentity; message: string }[] };

export async function sendInvitations(
  players: PlayerIdentity[],
  send: (playerId: string) => Promise<GroupInviteStatus>,
): Promise<InvitationAttempts> {
  const unique = new Map(players.map((player) => [player.id, player]));
  if (unique.size > groupInviteLimit) throw new Error('Choose up to 20 players per send.');
  const result: InvitationAttempts = { sent: [], failed: [] };
  for (const player of unique.values()) {
    try {
      const status = await send(player.id);
      if (status === 'pending' || status === 'accepted') result.sent.push(player);
      else result.failed.push({ player, message: `The previous invitation was ${status}.` });
    } catch (error) {
      result.failed.push({ player, message: error instanceof Error ? error.message : 'Could not send the invitation.' });
    }
  }
  return result;
}
