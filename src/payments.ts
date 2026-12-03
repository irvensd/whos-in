import type { Group, ManualPaymentMethod, PaymentRecord, Player, Session } from './types';

export const manualPaymentMethods: Record<ManualPaymentMethod, string> = {
  cash: 'Cash',
  venmo: 'Venmo',
  cashapp: 'Cash App',
  other: 'Other',
};

export function isManualPaymentMethod(method: unknown): method is ManualPaymentMethod {
  return typeof method === 'string' && Object.prototype.hasOwnProperty.call(manualPaymentMethods, method);
}

export function parsePaymentAmount(value: string): number | null {
  const amount = value.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(amount)) return null;
  const cents = Math.round(Number(amount) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function legacyPayments(paid: Session['paid'], players: Player[] = []): PaymentRecord[] {
  return Object.entries(paid || {}).filter(([, settled]) => settled === true).map(([memberId]) => ({
    id: `legacy_${memberId}`,
    memberId,
    memberName: players.find((player) => player.id === memberId)?.name || 'Former player',
    method: 'legacy',
    amountCents: null,
    recordedAt: null,
  }));
}

export function paymentRecords(session: Session): PaymentRecord[] {
  return session.payments ?? legacyPayments(session.paid);
}

export function playerPayment(session: Session, memberId: string): PaymentRecord | undefined {
  return paymentRecords(session).find((payment) => payment.memberId === memberId && payment.voidedAt == null);
}

export function isPlayerPaid(session: Session, memberId: string): boolean {
  return session.payments == null ? session.paid?.[memberId] === true : Boolean(playerPayment(session, memberId));
}

/** Cache membership and game details, never a runner's ledger or anyone else's status. */
export function cacheOwnPaymentStatus(group: Group, memberId?: string): Group {
  return {
    ...group,
    _paymentView: 'status',
    sessions: group.sessions.map((session) => {
      const { payments: _payments, paid: _paid, ...game } = session;
      return { ...game, paid: memberId && isPlayerPaid(session, memberId) ? { [memberId]: true } : {} };
    }),
  };
}

export function migrateGroupPayments(group: Group): Group {
  let updated = false;
  const sessions = group.sessions.map((session) => {
    if (session.payments && !session.paid) return session;
    updated = true;
    const { paid, ...rest } = session;
    return { ...rest, payments: session.payments ?? legacyPayments(paid, group.members) };
  });
  return updated ? { ...group, sessions } : group;
}
