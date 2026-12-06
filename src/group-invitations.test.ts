import { groupInviteLimit, sendInvitations } from './group-invitations';
import { httpSync } from './sync-client';

const player = (id: string) => ({ id, name: `Player ${id}`, username: null });

it('hides direct invitations on the HTTP fallback', () => {
  expect(httpSync('https://example.test').groupInvitations).toBeUndefined();
});

it('sends each distinct recipient once and reports partial delivery', async () => {
  const delivered = jest.fn(async (id: string) => {
    if (id === '2') throw new Error('Still offline');
    return 'pending' as const;
  });
  const result = await sendInvitations([player('1'), player('2'), player('1')], delivered);
  expect(delivered.mock.calls).toEqual([['1'], ['2']]);
  expect(result).toEqual({ sent: [player('1')], failed: [{ player: player('2'), message: 'Still offline' }] });
  await expect(sendInvitations(result.failed.map(({ player }) => player), async () => 'accepted'))
    .resolves.toEqual({ sent: [player('2')], failed: [] });
});

it('counts confirmed pending or accepted outcomes and never reports terminal failure as sent', async () => {
  const result = await sendInvitations([player('1'), player('2'), player('3')], async (id) =>
    id === '1' ? 'pending' : id === '2' ? 'accepted' : 'expired');
  expect(result.sent).toEqual([player('1'), player('2')]);
  expect(result.failed).toEqual([{ player: player('3'), message: 'The previous invitation was expired.' }]);
});

it('rejects oversized batches before sending any invitation', async () => {
  const delivered = jest.fn(async () => 'pending' as const);
  await expect(sendInvitations(Array.from({ length: groupInviteLimit + 1 }, (_, id) => player(String(id))), delivered))
    .rejects.toThrow('Choose up to 20 players');
  expect(delivered).not.toHaveBeenCalled();
});
