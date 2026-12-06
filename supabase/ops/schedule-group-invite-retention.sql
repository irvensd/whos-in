-- Install as the database owner when deploying direct group invitations.
create extension if not exists pg_cron;
select cron.schedule('whosin-group-invitation-retention', '25 3 * * *',
  'select whosin_private.purge_group_invitations()');
