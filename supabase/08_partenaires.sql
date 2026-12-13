-- ============================================================================
-- NSA — Étape 4 (3/5) : partenaires (Directeur de partenariat)
-- À exécuter une fois dans : SQL Editor > New query > Run. Peut être relancé.
--
--   partners           : ce que le public voit (nom, logo, site, niveau…)
--   partner_details    : coordonnées du contact (interne)
--   partner_contracts  : contrats, montants, dates (interne)
-- ============================================================================

create table if not exists public.partners (
  id           text primary key,
  name         text not null,
  tier         text not null default 'officiel' check (tier in ('principal','officiel','soutien','media')),
  logo_url     text,
  website      text not null default '',
  description  text not null default '',
  scope        text not null default 'ALL' check (scope in ('ALL','HIGH_SCHOOL','UNIVERSITY')),
  visible      boolean not null default true,     -- affiché sur le site public
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);

create table if not exists public.partner_details (
  partner_id     text primary key references public.partners(id) on delete cascade,
  contact_name   text not null default '',
  contact_role   text not null default '',
  contact_email  text not null default '',
  contact_phone  text not null default '',
  notes          text not null default ''
);

create table if not exists public.partner_contracts (
  id           text primary key,
  partner_id   text not null references public.partners(id) on delete cascade,
  title        text not null,
  start_date   date,
  end_date     date,
  amount       numeric(14,2),
  currency     text not null default 'USD' check (currency in ('USD','CDF','EUR')),
  in_kind      text not null default '',          -- apport en nature (matériel, boissons…)
  status       text not null default 'negociation' check (status in ('negociation','signe','termine','annule')),
  notes        text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists partner_contracts_partner_idx on public.partner_contracts (partner_id, start_date desc);

alter table public.partners          enable row level security;
alter table public.partner_details   enable row level security;
alter table public.partner_contracts enable row level security;
grant select on public.partners to anon, authenticated;
grant select, insert, update, delete on public.partners, public.partner_details, public.partner_contracts to authenticated;

do $$
declare t text;
begin
  foreach t in array array['partners','partner_details','partner_contracts'] loop
    execute format('drop policy if exists "%s_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_public_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete" on public.%I', t, t);
    execute format('create policy "%s_insert" on public.%I for insert to authenticated with check (public.has_poste(''dir_partenariat''))', t, t);
    execute format('create policy "%s_update" on public.%I for update to authenticated using (public.has_poste(''dir_partenariat'')) with check (public.has_poste(''dir_partenariat''))', t, t);
    execute format('create policy "%s_delete" on public.%I for delete to authenticated using (public.has_poste(''dir_partenariat''))', t, t);
  end loop;
end $$;

-- Public : uniquement les partenaires affichés. Cadres : tous.
create policy "partners_public_read" on public.partners for select to anon, authenticated
  using (visible or public.is_staff());
-- Dossier et contrats : partenariat, comptable, coordination (+ président, informatique).
create policy "partner_details_read" on public.partner_details for select to authenticated
  using (public.has_poste('dir_partenariat','comptable','coordination'));
create policy "partner_contracts_read" on public.partner_contracts for select to authenticated
  using (public.has_poste('dir_partenariat','comptable','coordination'));

do $$ begin
  begin execute 'alter publication supabase_realtime add table public.partners'; exception when others then null; end;
end $$;

select count(*) as partenaires from public.partners;
