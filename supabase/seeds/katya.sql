-- Copy the pack only, retaining the original question order. No player or host data.
with source as (select v from public.svoyak_data where k='727934' and v->>'roomName' ilike 'Katya%.siq'),
rounds as (select jsonb_build_object('name',r->'name','final',r->'final','cells',(select jsonb_agg(c-'used' order by j) from jsonb_array_elements(r->'cells') with ordinality as x(c,j))) as r,i from source, lateral jsonb_array_elements(v->'rounds') with ordinality as x(r,i)),
cells as (select c from rounds, lateral jsonb_array_elements(r->'cells') c),
media as (select distinct ref from cells, lateral (values(c->>'image'),(c->>'picture')) f(ref) where ref is not null),
payload as (select jsonb_build_object('rounds', jsonb_agg(r order by i)) as v from rounds having count(*)=3 and (select count(*) from cells)=31 and (select count(*) from media)=40 and (select count(*) from media join public.svoyak_data d on d.k=ref where d.v->>'src' like 'data:image/%')=40), saved as (insert into public.svoyak_data(k,v,expires) select 'preset:katya',v,'infinity'::timestamptz from payload on conflict(k) do nothing returning k)
update public.svoyak_data set expires='infinity'::timestamptz where k in (select ref from media) and exists(select from saved);
