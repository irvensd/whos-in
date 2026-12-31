begin;
set local role authenticated;
select public.count_app_failure('render');
select public.count_app_failure('render');
select public.count_app_failure('unexpected');
reset role;
do $$
begin
  assert (select sum(occurrences) from whosin_private.app_failures where category = 'render') = 2;
  assert not exists (select from whosin_private.app_failures where category = 'unexpected');
  assert not has_table_privilege('authenticated','whosin_private.app_failures','select');
  assert not has_function_privilege('anon','public.count_app_failure(text)','execute');
end $$;
rollback;
