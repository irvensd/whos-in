import { applyGroupAction, createGroup, moveSessionIndoors } from './groups';
import { previewInviteGroup, publicInviteOrigin, webInviteUrl } from './invites';

const alex = { id: 'alex', name: 'Alex', venmo: '', cashapp: '' };

describe('invite preview', () => {
  it('shows the court people will use and not the payment record', () => {
    let group = createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex, visibility: 'private' });
    group = applyGroupAction(group, { type: 'update-settings', actorId: alex.id, settings: { backupVenue: 'Life Time' } });
    group = applyGroupAction(group, { type: 'create-session', actorId: alex.id, draft: {
      date: '2026-12-03', time: '18:00', venue: 'Memorial Park', courts: 1, cap: 4, totalCost: 10, splitMode: 'even', fixedPerPlayer: '',
    } });
    const sessionId = group.sessions[0].id;
    group = moveSessionIndoors(group, alex.id, sessionId, new Date(2026, 11, 3, 12));
    const preview = previewInviteGroup([group], { code: group.code, sessionId });
    expect(preview).toMatchObject({ name: 'Tuesday night', venue: 'Life Time', summary: '0 of 4 in' });
    expect(JSON.stringify(preview)).not.toContain('Alex');
    expect(previewInviteGroup([group], { groupId: group.id, sessionId })).toBeNull();
  });

  it('shares an https page when the phone has no custom invite address', () => {
    const href = webInviteUrl(publicInviteOrigin, { code: 'ABC123', sessionId: 'game' });
    expect(href).toBe('https://who-s-in.vercel.app/invite?code=ABC123&sessionId=game');
  });
});