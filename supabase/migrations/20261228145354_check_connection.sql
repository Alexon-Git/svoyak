create table public.todos (title text not null);
alter table public.todos enable row level security;
revoke all on public.todos from public, anon, authenticated;
grant select on public.todos to anon;
create policy read_connection_test on public.todos
  for select to anon using (true);
insert into public.todos (title) values ('Svoyak connection OK');
