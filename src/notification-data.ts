import { readInvite } from './invites';

export const gameAlertChannel = 'game-updates';

export type GameAlertData = { type: 'game-alert'; groupId: string; sessionId: string };

export function gameAlertRouteParams(data?: Record<string, unknown>) {
  if (data?.type !== 'game-alert' || typeof data.groupId !== 'string' || typeof data.sessionId !== 'string') return null;
  const game = readInvite({ groupId: data.groupId, sessionId: data.sessionId });
  return game?.groupId ? { id: game.groupId, sessionId: game.sessionId } : null;
}
