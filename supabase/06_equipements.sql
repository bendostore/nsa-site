-- ============================================================================
-- NSA — Étape 4 (2/5) : équipements (Directeur de la logistique)
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque.
--
--   equipment        : l'inventaire (ballons, maillots, filets, trousse…)
--   equipment_moves  : les sorties et les retours de matériel
-- Données internes : seuls les cadres connectés les voient (pas les visiteurs).
-- ============================================================================

create table if not exists public.equipment (
  id          text primary key,
  name        text not null,
  category    text not null default 'autre',
  quantity    int  not null default 0 check (quantity >= 0),   -- quantité possédée
  condition   text not null default 'bon' check (condition in ('bon','use','hs')),
  location    text not null default '',                        -- lieu de stockage
  notes       text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.equipment_moves (
  id            text primary key,
  equipment_id  text not null references public.equipment(id) on delete cascade,
  kind          text not null check (kind in ('sortie','retour')),
  quantity      int  not null check (quantity > 0),
  who           text not null default '',                      -- à qui / pour quel match
  notes         text not null default '',
  moved_at      timestamptz not null default now(),
  created_by    uuid default auth.uid()
);
create index if not exists equipment_moves_item_idx on public.equipment_moves (equipment_id, moved_at desc);

alter table public.equipment       enable row level security;
alter table public.equipment_moves enable row level security;
grant select, insert, update, delete on public.equipment, public.equipment_moves to authenticated;

do $$
declare t text;
begin
  foreach t in array array['equipment','equipment_moves'] loop
    execute format('drop policy if exists "%s_staff_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete" on public.%I', t, t);
    -- Lecture : tous les cadres actifs.
    execute format('create policy "%s_staff_read" on public.%I for select to authenticated using (public.is_staff())', t, t);
    -- Écriture : Directeur de la logistique (+ Président, Réseau informatique).
    execute format('create policy "%s_insert" on public.%I for insert to authenticated with check (public.has_poste(''dir_logistique''))', t, t);
    execute format('create policy "%s_update" on public.%I for update to authenticated using (public.has_poste(''dir_logistique'')) with check (public.has_poste(''dir_logistique''))', t, t);
    execute format('create policy "%s_delete" on public.%I for delete to authenticated using (public.has_poste(''dir_logistique''))', t, t);
  end loop;
end $$;

select count(*) as equipements from public.equipment;
