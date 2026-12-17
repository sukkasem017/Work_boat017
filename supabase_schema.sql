-- Student Space schema (as applied to Supabase project "student-registration").
-- Run in Supabase Dashboard > SQL Editor on a NEW project. Review policies before production.

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now()
);
create table if not exists public.student_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  student_code text unique not null, full_name text not null,
  education_level text default 'ปวส.', department text, year_level text,
  email text, phone text, avatar_path text, school text default 'วิทยาลัยเทคนิคนางรอง',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.student_documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null, storage_path text not null unique, mime_type text, file_size bigint,
  document_category text default 'other', created_at timestamptz not null default now()
);
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  action text not null, description text,
  document_id uuid references public.student_documents(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists student_documents_owner_idx on public.student_documents(owner_id);
create index if not exists activity_logs_owner_idx on public.activity_logs(owner_id, created_at desc);
create index if not exists activity_logs_document_idx on public.activity_logs(document_id);

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger student_profiles_touch before update on public.student_profiles
for each row execute function public.touch_updated_at();

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create or replace function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

alter table public.user_roles enable row level security;
alter table public.student_profiles enable row level security;
alter table public.student_documents enable row level security;
alter table public.activity_logs enable row level security;

create policy "read own role" on public.user_roles for select to authenticated using ((select auth.uid()) = user_id);

create policy "student reads own profile" on public.student_profiles for select to authenticated using ((select auth.uid()) = id);
create policy "student inserts own profile" on public.student_profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "student updates own profile" on public.student_profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "admin manages profiles" on public.student_profiles for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "student manages own documents" on public.student_documents for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "admin manages documents" on public.student_documents for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "student reads own activity" on public.activity_logs for select to authenticated using ((select auth.uid()) = owner_id);
create policy "student adds own activity" on public.activity_logs for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "admin reads activity" on public.activity_logs for select to authenticated using ((select private.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-files','student-files', false, 10485760,
  array['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

create policy "student uploads into own folder" on storage.objects for insert to authenticated with check (bucket_id = 'student-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "student reads own files" on storage.objects for select to authenticated using (bucket_id = 'student-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "student deletes own files" on storage.objects for delete to authenticated using (bucket_id = 'student-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "admin reads all files" on storage.objects for select to authenticated using (bucket_id = 'student-files' and (select private.is_admin()));
create policy "admin deletes all files" on storage.objects for delete to authenticated using (bucket_id = 'student-files' and (select private.is_admin()));

-- Login: maps a username / student code to the auth email (always returns a value, so it does not reveal which codes exist)
create or replace function public.login_email(p_username text) returns text language plpgsql stable security definer set search_path = '' as $$
declare u text := lower(btrim(p_username)); e text;
begin
  if u is null or u = '' then return null; end if;
  if position('@' in u) > 0 then return u; end if;
  select lower(au.email) into e from public.student_profiles sp join auth.users au on au.id = sp.id where lower(sp.student_code) = u limit 1;
  return coalesce(e, u || '@student.studentspace.app');
end $$;
revoke all on function public.login_email(text) from public;
grant execute on function public.login_email(text) to anon, authenticated;

-- Create the first admin AFTER creating the user in Dashboard > Authentication > Users
-- (email: admin123@student.studentspace.app, strong password, tick "Auto Confirm User"):
-- insert into public.user_roles (user_id, role) select id, 'admin' from auth.users where email = 'admin123@student.studentspace.app'
-- on conflict (user_id) do update set role = 'admin';
