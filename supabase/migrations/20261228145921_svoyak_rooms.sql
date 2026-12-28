create table public.svoyak_data (
 k text primary key,
 v jsonb not null,
 expires timestamptz not null default now() + interval '24 hours'
);
alter table public.svoyak_data enable row level security;
revoke all on public.svoyak_data from public, anon, authenticated;
create index svoyak_data_expires_idx on public.svoyak_data(expires);
lock table public.todos in access exclusive mode;
do $$
begin
 if (select count(*) from public.todos) <> 1 or not exists(select from public.todos where title='Svoyak connection OK') then
   raise exception 'Unexpected data in todos';
 end if;
end $$;
drop table public.todos;
