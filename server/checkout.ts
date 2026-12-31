import { createHash } from 'node:crypto';
import { GroupError, recordCardPayment } from '../src/groups';
import { perPlayerFee, playerCharge } from '../src/logic';
import { balance, isPlayerPaid } from '../src/payments';
import type { Group } from '../src/types';

export type CheckoutDraft = {
  amountCents: number;
  courtCents: number;
  groupId: string;
  sessionId: string;
  memberId: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
};

export type RetrievedCheckout = {
  id: string;
  paymentStatus: string;
  amountTotal: number;
  courtCents?: number;
  groupId: string;
  sessionId: string;
  memberId: string;
};

export type CardCheckout = {
  create(input: CheckoutDraft): Promise<{ id: string; url: string }>;
  retrieve(id: string): Promise<RetrievedCheckout>;
};

export function quoteCardPay(group: Group, memberId: string, sessionId: string) {
  const member = group.members.find((person) => person.id === memberId);
  if (!member || member.guest) throw new GroupError('Card pay is for someone in the app. Use Venmo if you are not in it.');
  const session = group.sessions.find((item) => item.id === sessionId);
  if (!session) throw new GroupError('That day is gone.');
  if (session.canceledAt != null) throw new GroupError('This game is canceled.', 409);
  if (session.rsvps?.[memberId] !== 'in') throw new GroupError('Mark in before you pay.');
  if (isPlayerPaid(session, memberId)) throw new GroupError("You're already paid.");
  const charge = playerCharge(balance(session, memberId, perPlayerFee(session)));
  if (charge.totalCents <= 0) throw new GroupError("There's no court fee for this game.");
  return { charge, description: `${group.name} court share` };
}

export function applyConfirmedCharge(group: Group, memberId: string, sessionId: string, retrieved: RetrievedCheckout): Group {
  if (retrieved.groupId !== group.id || retrieved.sessionId !== sessionId || retrieved.memberId !== memberId) {
    throw new GroupError('That payment is for a different day.');
  }
  if (retrieved.paymentStatus !== 'paid') throw new GroupError('The card has not gone through.');
  if (!retrieved.id || !Number.isSafeInteger(retrieved.amountTotal) || retrieved.amountTotal <= 0) {
    throw new GroupError('The card payment amount could not be verified.');
  }
  const { courtCents, amountTotal } = retrieved;
  const courtShare = courtCents && Number.isSafeInteger(courtCents) && courtCents > 0 && courtCents <= amountTotal ? courtCents / 100 : undefined;
  const id = `card_${createHash('sha256').update(retrieved.id).digest('hex')}`;
  return recordCardPayment(group, memberId, sessionId, { id, amountCents: amountTotal, courtShare });
}

export function allowedReturnUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'whosin:' || url.protocol === 'exp:' || url.protocol === 'exps:') return true;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const host = url.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (/^10\.\d+\.\d+\.\d+$/.test(host) || /^192\.168\.\d+\.\d+$/.test(host)) return true;
    return /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(host);
  } catch {
    return false;
  }
}

export function stripeCheckout(secretKey: string): CardCheckout {
  return {
    async create(input) {
      const body = formBody({
        mode: 'payment',
        'success_url': input.successUrl,
        'cancel_url': input.cancelUrl,
        'client_reference_id': input.memberId,
        'metadata[groupId]': input.groupId,
        'metadata[sessionId]': input.sessionId,
        'metadata[memberId]': input.memberId,
        'metadata[courtCents]': String(input.courtCents),
        'line_items[0][quantity]': '1',
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': String(input.amountCents),
        'line_items[0][price_data][product_data][name]': input.description,
      });
      const session = await stripeRequest(secretKey, '/checkout/sessions', body);
      if (!session.id || !session.url) throw new GroupError('The card company did not start the payment.');
      return { id: String(session.id), url: String(session.url) };
    },
    async retrieve(id) {
      const session = await stripeRequest(secretKey, `/checkout/sessions/${encodeURIComponent(id)}`, undefined, 'GET');
      const metadata = (session.metadata || {}) as Record<string, string>;
      return {
        id: String(session.id || id),
        paymentStatus: String(session.payment_status || ''),
        amountTotal: Number(session.amount_total || 0),
        courtCents: metadata.courtCents ? Number(metadata.courtCents) : undefined,
        groupId: metadata.groupId || '',
        sessionId: metadata.sessionId || '',
        memberId: metadata.memberId || '',
      };
    },
  };
}

function formBody(fields: Record<string, string>): string {
  return Object.entries(fields)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value).replace(/%7BCHECKOUT_SESSION_ID%7D/g, '{CHECKOUT_SESSION_ID}')}`)
    .join('&');
}

async function stripeRequest(secretKey: string, path: string, body?: string, method = 'POST'): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(`https://api.stripe.com/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${secretKey}`,
        ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      },
      body,
    });
  } catch {
    throw new GroupError("Can't reach the card company.");
  }
  const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!response.ok) throw new GroupError(payload.error?.message || 'The card company rejected that.');
  return payload as Record<string, unknown>;
}
