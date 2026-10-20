import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CardCheckout } from '../server/checkout';
import { startServer } from '../server/index';
import { createGroup } from './groups';
import { httpSync } from './sync-client';
import type { Profile } from './types';

const alex: Profile = { id: 'u_alex', name: 'Alex', venmo: '', cashapp: '' };
const blair: Profile = { id: 'u_blair', name: 'Blair', venmo: '', cashapp: '' };

describe('group server', () => {
  it('keeps an account across sign-ins and still opens the demo people', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-auth-'));
    const server = await startServer({ port: 0, file: path.join(dir, 'data.json') });
    try {
      const sync = httpSync(`http://127.0.0.1:${server.port}`);
      const maya = await sync.signIn('maya@demo.whos.in', 'demo');
      expect(maya.id).toBe('demo_maya');
      expect(maya.name).toBe('Maya');
      const created = await sync.signUp({ name: 'Alex', email: 'alex@example.com', password: 'secret1' });
      const again = await sync.signIn('Alex@Example.com', 'secret1');
      expect(again.id).toBe(created.id);
      expect(again.email).toBe('alex@example.com');
      await expect(sync.signIn('alex@example.com', 'wrong-password')).rejects.toThrow(/don't match/);
      const groups = await sync.list(maya.id);
      expect(groups.map((group) => group.name)).toEqual(expect.arrayContaining(['City league', 'Riverside open play']));
    } finally {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('shares a private group between two clients', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-'));
    const server = await startServer({ port: 0, file: path.join(dir, 'data.json') });
    try {
      const sync = httpSync(`http://127.0.0.1:${server.port}`);
      const group = await sync.saveNew(createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex }), alex.id);
      await sync.join(group.code, blair);
      const withSession = await sync.act(group.id, {
        type: 'create-session',
        actorId: alex.id,
        draft: {
          date: '2026-10-24',
          time: '08:00',
          venue: 'Memorial Park',
          courts: 1,
          cap: 4,
          totalCost: 20,
          splitMode: 'even',
          fixedPerPlayer: '',
        },
      });
      const sessionId = withSession.sessions[0].id;
      await sync.act(group.id, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
      const seen = await sync.list(alex.id);
      expect(seen[0].code).toBe(group.code);
      expect(seen[0].sessions[0].rsvps[blair.id]).toBe('in');
      await expect(sync.join('NOPE00', blair)).rejects.toThrow(/no group/i);
      await expect(sync.open(group.id, 'u_stranger')).rejects.toThrow(/private/);
      const openPlay = await sync.saveNew(
        createGroup({ name: 'Park open play', venue: 'Memorial Park', visibility: 'public', owner: alex }),
        alex.id,
      );
      await sync.act(openPlay.id, {
        type: 'create-session',
        actorId: alex.id,
        draft: {
          date: '2026-10-25',
          time: '09:00',
          venue: 'Memorial Park',
          courts: 2,
          cap: 8,
          totalCost: 0,
          splitMode: 'even',
          fixedPerPlayer: '',
        },
      });
      const found = await sync.search('park', 'u_stranger');
      expect(found.map((item) => item.id)).toContain(openPlay.id);
      expect(found.map((item) => item.id)).not.toContain(group.id);
      const preview = await sync.open(openPlay.id, 'u_stranger');
      expect(preview.code).toBe('');
      expect(preview.sessions).toHaveLength(1);
      await expect(sync.joinOpen(group.id, { id: 'u_stranger', name: 'Sam', venmo: '', cashapp: '' })).rejects.toThrow(/private/);
      const stranger = { id: 'u_stranger', name: 'Sam', venmo: '', cashapp: '' };
      const joined = await sync.joinOpen(openPlay.id, stranger);
      const day = joined.sessions[0];
      const replied = await sync.act(openPlay.id, { type: 'rsvp', actorId: stranger.id, sessionId: day.id, memberId: stranger.id, status: 'in' });
      expect(replied.sessions[0].rsvps[stranger.id]).toBe('in');
    } finally {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('marks a player paid only after the card charge is paid', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'whosin-pay-'));
    const charges = new Map<string, { paymentStatus: string; amountCents: number; groupId: string; sessionId: string; memberId: string }>();
    const cardCheckout: CardCheckout = {
      async create(input) {
        const id = `cs_test_${charges.size + 1}`;
        charges.set(id, { paymentStatus: 'unpaid', amountCents: input.amountCents, groupId: input.groupId, sessionId: input.sessionId, memberId: input.memberId });
        return { id, url: `https://checkout.stripe.test/${id}` };
      },
      async retrieve(id) {
        const row = charges.get(id);
        if (!row) throw new Error('That payment is gone.');
        return { id, paymentStatus: row.paymentStatus, amountTotal: row.amountCents, groupId: row.groupId, sessionId: row.sessionId, memberId: row.memberId };
      },
    };
    const server = await startServer({ port: 0, file: path.join(dir, 'data.json'), cardCheckout });
    try {
      const sync = httpSync(`http://127.0.0.1:${server.port}`);
      const group = await sync.saveNew(
        createGroup({ name: 'Tuesday night', venue: 'Memorial Park', owner: alex }),
        alex.id,
      );
      const withSession = await sync.act(group.id, {
        type: 'create-session',
        actorId: alex.id,
        draft: {
          date: '2026-10-24',
          time: '08:00',
          venue: 'Memorial Park',
          courts: 1,
          cap: 4,
          totalCost: 8,
          splitMode: 'even',
          fixedPerPlayer: '',
        },
      });
      const sessionId = withSession.sessions[0].id;
      await sync.join(group.code, blair);
      await sync.act(group.id, { type: 'rsvp', actorId: alex.id, sessionId, memberId: alex.id, status: 'in' });
      await sync.act(group.id, { type: 'rsvp', actorId: blair.id, sessionId, memberId: blair.id, status: 'in' });
      const started = await sync.startCheckout(group.id, blair.id, sessionId, 'http://localhost:8081/pay-return');
      expect(started.totalCents).toBe(494);
      await expect(sync.confirmCheckout(group.id, blair.id, sessionId, started.checkoutSessionId)).rejects.toThrow(/not gone through/);
      const open = await sync.open(group.id, alex.id);
      expect(open.sessions[0].paid[blair.id]).toBeUndefined();
      const row = charges.get(started.checkoutSessionId);
      if (row) row.paymentStatus = 'paid';
      const paid = await sync.confirmCheckout(group.id, blair.id, sessionId, started.checkoutSessionId);
      expect(paid.sessions[0].paid[blair.id]).toBe(true);
      await expect(sync.act(group.id, { type: 'toggle-paid', actorId: alex.id, sessionId, memberId: blair.id })).rejects.toThrow(/card/);
    } finally {
      await server.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});