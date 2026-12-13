-- ============================================================================
-- NSA — Étape 4 (2/5, suite) : inventaire prêt à grandir
-- À exécuter APRÈS 06_equipements.sql, dans : SQL Editor > New query > Run.
-- Peut être relancé sans risque. Ne supprime aucune donnée.
--
--   - Catégories gérées par la logistique (plus de liste figée dans le code).
--   - Chaque catégorie se suit soit « à l'unité » (caméras, ordinateurs…,
--     un appareil = une fiche avec marque, modèle, n° de série, code),
--     soit « par quantité » (ballons, chasubles…).
--   - Date de retour prévue sur les sorties.
-- ============================================================================

-- 1. CATÉGORIES
create table if not exists public.equipment_categories (
  id          text primary key,
  name        text not null,
  tracking    text not null default 'lot' check (tracking in ('lot','unite')),
  code_prefix text not null default '',        -- préfixe des codes d'inventaire (ex. CAM)
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.equipment_categories (id, name, tracking, code_prefix, sort_order) values
  ('cameras',     'Caméras et appareils photo',  'unite', 'CAM', 10),
  ('informatique','Ordinateurs et tablettes',    'unite', 'INF', 20),
  ('sono',        'Sono, micros et affichage',   'unite', 'SON', 30),
  ('medical',     'Matériel médical',            'lot',   'MED', 40),
  ('ballons',     'Ballons',                     'lot',   'BAL', 50),
  ('tenues',      'Maillots et tenues',          'lot',   'TEN', 60),
  ('chasubles',   'Chasubles',                   'lot',   'CHA', 70),
  ('terrain',     'Buts, filets, plots',         'lot',   'TER', 80),
  ('autre',       'Autre',                       'lot',   'AUT', 90)
on conflict (id) do nothing;

-- Les catégories déjà utilisées par d'anciens équipements existent forcément.
insert into public.equipment_categories (id, name)
select distinct e.category, e.category from public.equipment e
where not exists (select 1 from public.equipment_categories c where c.id = e.category)
on conflict (id) do nothing;

-- 2. FICHES D'ÉQUIPEMENT : nouvelles colonnes
alter table public.equipment add column if not exists brand          text not null default '';
alter table public.equipment add column if not exists model          text not null default '';
alter table public.equipment add column if not exists serial_number  text not null default '';
alter table public.equipment add column if not exists inventory_code text not null default '';
alter table public.equipment add column if not exists purchase_date  date;

-- La catégorie d'un équipement doit exister.
do $$ begin
  alter table public.equipment add constraint equipment_category_fk
    foreign key (category) references public.equipment_categories(id) on update cascade;
exception when duplicate_object then null; end $$;

-- Deux appareils ne peuvent pas avoir le même n° de série ni le même code.
create unique index if not exists equipment_serial_uniq on public.equipment (lower(serial_number)) where serial_number <> '';
create unique index if not exists equipment_code_uniq   on public.equipment (lower(inventory_code)) where inventory_code <> '';
create index if not exists equipment_category_idx on public.equipment (category);

-- 3. SORTIES : date de retour prévue
alter table public.equipment_moves add column if not exists due_at date;

-- 4. RÈGLES : mêmes droits que l'inventaire
alter table public.equipment_categories enable row level security;
grant select, insert, update, delete on public.equipment_categories to authenticated;
drop policy if exists "equipment_categories_staff_read" on public.equipment_categories;
drop policy if exists "equipment_categories_insert" on public.equipment_categories;
drop policy if exists "equipment_categories_update" on public.equipment_categories;
drop policy if exists "equipment_categories_delete" on public.equipment_categories;
create policy "equipment_categories_staff_read" on public.equipment_categories for select to authenticated using (public.is_staff());
create policy "equipment_categories_insert" on public.equipment_categories for insert to authenticated with check (public.has_poste('dir_logistique'));
create policy "equipment_categories_update" on public.equipment_categories for update to authenticated using (public.has_poste('dir_logistique')) with check (public.has_poste('dir_logistique'));
create policy "equipment_categories_delete" on public.equipment_categories for delete to authenticated using (public.has_poste('dir_logistique'));

select c.name as categorie, c.tracking as suivi, count(e.id) as equipements
from public.equipment_categories c left join public.equipment e on e.category = c.id
group by c.id, c.name, c.tracking, c.sort_order order by c.sort_order;
