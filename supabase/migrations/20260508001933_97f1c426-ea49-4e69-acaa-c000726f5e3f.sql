
-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "users view own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "users insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "users update own profile" on public.profiles for update to authenticated using (auth.uid() = id);

-- Cloud data: one row per user, stores all syncable blobs as JSON
create table public.user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  history jsonb not null default '[]'::jsonb,
  price_history jsonb not null default '{}'::jsonb,
  frequency jsonb not null default '{}'::jsonb,
  markets jsonb not null default '[]'::jsonb,
  current_market text,
  budget numeric not null default 0,
  lang text not null default 'pt',
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
create policy "users view own data" on public.user_data for select to authenticated using (auth.uid() = user_id);
create policy "users insert own data" on public.user_data for insert to authenticated with check (auth.uid() = user_id);
create policy "users update own data" on public.user_data for update to authenticated using (auth.uid() = user_id);
create policy "users delete own data" on public.user_data for delete to authenticated using (auth.uid() = user_id);

-- Touch updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger user_data_touch before update on public.user_data for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- Auto-create profile + user_data row on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', new.email));
  insert into public.user_data (user_id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
