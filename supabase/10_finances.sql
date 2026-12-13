-- ============================================================================
-- NSA — Étape 4 (5/5) : finances (Comptable)
-- À exécuter une fois dans : SQL Editor > New query > Run. Peut être relancé.
--
--   finance_categories : postes de recettes et de dépenses (modifiables)
--   finance_entries    : chaque recette ou dépense (payée ou attendue)
-- Accès : Comptable (écriture) ; Président, Réseau informatique, Coordination
-- (lecture). Ni les autres cadres ni les visiteurs ne voient les finances.
-- ============================================================================

create table if not exists public.finance_categories (
  id          text primary key,
  name        text not null,
  kind        text not null check (kind in ('recette','depense')),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.finance_categories (id, name, kind, sort_order) values
  ('inscriptions',  'Frais d''inscription des équipes', 'recette', 10),
  ('sponsoring',    'Sponsoring et partenariats',      'recette', 20),
  ('billetterie',   'Billetterie',                     'recette', 30),
  ('subventions',   'Subventions',                     'recette', 40),
  ('dons',          'Dons',                            'recette', 50),
  ('autre-recette', 'Autre recette',                   'recette', 90),
  ('arbitrage',     'Arbitrage',                       'depense', 110),
  ('terrains',      'Location des terrains',           'depense', 120),
  ('transport',     'Transport',                       'depense', 130),
  ('equipements',   'Achat d''équipements',            'depense', 140),
  ('communication', 'Communication et médias',         'depense', 150),
  ('indemnites',    'Indemnités et salaires',          'depense', 160),
  ('medical',       'Médical',                         'depense', 170),
  ('restauration',  'Restauration',                    'depense', 180),
  ('trophees',      'Trophées et récompenses',         'depense', 190),
  ('autre-depense', 'Autre dépense',                   'depense', 199)
on conflict (id) do nothing;

create table if not exists public.finance_entries (
  id              text primary key,
  kind            text not null check (kind in ('recette','depense')),
  category_id     text not null references public.finance_categories(id) on update cascade,
  label           text not null default '',
  amount          numeric(14,2) not null check (amount > 0),
  currency        text not null default 'USD' check (currency in ('USD','CDF','EUR')),
  entry_date      date not null default current_date,
  status          text not null default 'paye' check (status in ('paye','attendu')),
  payment_method  text not null default 'especes' check (payment_method in ('especes','mobile_money','banque','autre')),
  reference       text not null default '',          -- n° de reçu, de facture, de transaction
  scope           text not null default 'ALL' check (scope in ('ALL','HIGH_SCHOOL','UNIVERSITY')),
  team_id         text references public.teams(id) on delete set null,
  partner_id      text references public.partners(id) on delete set null,
  notes           text not null default '',
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index if not exists finance_entries_date_idx on public.finance_entries (entry_date desc);
create index if not exists finance_entries_cat_idx  on public.finance_entries (category_id);

alter table public.finance_categories enable row level security;
alter table public.finance_entries    enable row level security;
grant select, insert, update, delete on public.finance_categories, public.finance_entries to authenticated;

do $$
declare t text;
begin
  foreach t in array array['finance_categories','finance_entries'] loop
    execute format('drop policy if exists "%s_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete" on public.%I', t, t);
    execute format('create policy "%s_read" on public.%I for select to authenticated using (public.has_poste(''comptable'',''coordination''))', t, t);
    execute format('create policy "%s_insert" on public.%I for insert to authenticated with check (public.has_poste(''comptable''))', t, t);
    execute format('create policy "%s_update" on public.%I for update to authenticated using (public.has_poste(''comptable'')) with check (public.has_poste(''comptable''))', t, t);
    execute format('create policy "%s_delete" on public.%I for delete to authenticated using (public.has_poste(''comptable''))', t, t);
  end loop;
end $$;

select kind as type, count(*) as categories from public.finance_categories group by kind;
