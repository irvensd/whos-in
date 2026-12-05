-- Run as the database owner after provisioning the two Vault secrets.
-- The job stores names only. Never paste the token into this file.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  endpoint text;
  token_present boolean;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name = 'whosin_avatar_cleanup_url';
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'whosin_avatar_cleanup_token' and length(decrypted_secret) >= 32
  ) into token_present;
  if not token_present or endpoint is null or endpoint !~ (
    '^(https://[a-z0-9]+[.]supabase[.]co|http://supabase_kong_[a-zA-Z0-9_-]+:8000)/functions/v1/player-avatar[?]sweep=1$'
  ) then
    raise exception 'Configure the Who’s In avatar cleanup URL and token in Vault before scheduling.';
  end if;
end
$$;

select cron.schedule('whosin-avatar-cleanup', '*/15 * * * *', $job$
  select net.http_post(
    url := endpoint.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || credential.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
  from vault.decrypted_secrets endpoint
  join vault.decrypted_secrets credential on credential.name = 'whosin_avatar_cleanup_token'
  where endpoint.name = 'whosin_avatar_cleanup_url'
    and length(credential.decrypted_secret) >= 32
    and endpoint.decrypted_secret ~ (
      '^(https://[a-z0-9]+[.]supabase[.]co|http://supabase_kong_[a-zA-Z0-9_-]+:8000)/functions/v1/player-avatar[?]sweep=1$'
    );
$job$);
commit;
