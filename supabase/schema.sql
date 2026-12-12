create extension if not exists pgcrypto;

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  activity_slug text not null check (activity_slug in (
    'serigraphie', 'impression', 'papeterie', 'reliure',
    'cartonnage', 'librairie', 'fournitures-scolaires'
  )),
  request_type text not null check (request_type in ('devis', 'precommande')),
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 120),
  email text not null check (char_length(email) <= 254 and email ~* '^[^@ ]+@[^@ ]+\.[^@ ]+$'),
  phone text not null check (char_length(trim(phone)) between 3 and 40),
  quantity integer not null check (quantity between 1 and 10000),
  dimensions text check (dimensions is null or char_length(dimensions) <= 160),
  project_details text not null check (char_length(trim(project_details)) between 10 and 3000),
  desired_date date,
  fulfillment text not null check (fulfillment in ('a_convenir', 'retrait', 'livraison')),
  payment_preference text check (
    payment_preference is null or char_length(payment_preference) <= 100
  ),
  file_link text check (
    file_link is null
    or (char_length(file_link) <= 2000 and file_link ~* '^https://')
  ),
  privacy_consent boolean not null check (privacy_consent),
  deposit_percent smallint,
  deposit_paid boolean not null default false,
  quote_amount numeric(10, 2) check (quote_amount is null or quote_amount >= 0),
  status text not null default 'nouvelle' check (status in (
    'nouvelle', 'devis_en_cours', 'devis_envoye', 'acompte_a_regler',
    'acompte_recu', 'en_production', 'terminee', 'annulee'
  )),
  admin_notes text check (admin_notes is null or char_length(admin_notes) <= 3000),
  constraint deposit_matches_request check (
    (request_type = 'devis' and deposit_percent is null and not deposit_paid)
    or (request_type = 'precommande' and deposit_percent = 60)
  )
);

create index orders_created_at_desc_idx on public.orders (created_at desc);
create index orders_status_idx on public.orders (status);

grant usage on schema public to anon, authenticated;

create or replace function public.is_store_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_store_admin() from public;
grant execute on function public.is_store_admin() to anon, authenticated;

alter table public.admin_users enable row level security;
alter table public.orders enable row level security;

revoke all on public.admin_users from anon, authenticated;
revoke all on public.orders from anon, authenticated;

grant select on public.admin_users to authenticated;
grant insert on public.orders to anon;
grant select, update on public.orders to authenticated;

create policy "Store admins can read admin accounts"
on public.admin_users
for select
to authenticated
using (public.is_store_admin());

create policy "Visitors can submit limited order requests"
on public.orders
for insert
to anon
with check (
  status = 'nouvelle'
  and quote_amount is null
  and admin_notes is null
  and deposit_paid = false
  and created_at between now() - interval '1 minute' and now() + interval '1 minute'
);

create policy "Store admins can read orders"
on public.orders
for select
to authenticated
using (public.is_store_admin());

create policy "Store admins can update orders"
on public.orders
for update
to authenticated
using (public.is_store_admin())
with check (public.is_store_admin());
