-- Чай на двоих · миграция: Web Push + фото в Storage
-- Запустить один раз в Supabase → SQL Editor (после основного скрипта из настроек приложения).
-- Идемпотентна: повторный запуск безопасен.

-- 1) Подписки на пуши (используется в js/09-extras.js: pushSubscribe / sendPushNotify)
create table if not exists public.push_subs (
  endpoint text primary key,
  owner text not null,
  p256dh text,
  auth text
);
alter table public.push_subs enable row level security;
drop policy if exists "duo push_subs" on public.push_subs;
create policy "duo push_subs" on public.push_subs for all to authenticated
  using (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));

-- 2) Бакет для фото (TEA_BUCKET = 'tea-media' в js/09-extras.js)
insert into storage.buckets (id, name, public) values ('tea-media','tea-media', true)
  on conflict (id) do nothing;

drop policy if exists "duo media insert" on storage.objects;
drop policy if exists "duo media update" on storage.objects;
drop policy if exists "duo media delete" on storage.objects;
create policy "duo media insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'tea-media' and auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "duo media update" on storage.objects for update to authenticated
  using (bucket_id = 'tea-media' and auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (bucket_id = 'tea-media' and auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "duo media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'tea-media' and auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
