do $$
declare
  g jsonb := '{"feeLocked":15,"payments":[{"memberId":"a","method":"cash","amountCents":500},{"memberId":"b","amountCents":1500},{"memberId":"a","amountCents":1000,"voidedAt":1}]}';
begin
  assert whosin_private.status(g,'a') = '{"a":500}'::jsonb;
  assert whosin_private.status(g,'b') = '{"b":true}'::jsonb;
  assert whosin_private.status(g,'c') = '{}'::jsonb;
  assert whosin_private.status(g #- '{payments,2,voidedAt}','a') = '{"a":true}'::jsonb;
end $$;
