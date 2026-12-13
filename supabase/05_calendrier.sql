-- ============================================================================
-- NSA — Étape 4 (1/5) : calendrier des matchs (Directeur de la logistique)
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque.
-- ============================================================================

create table if not exists public.matches (
  id           text primary key,
  competition  text not null check (competition in ('HIGH_SCHOOL','UNIVERSITY')),
  tie_id       text references public.ties(id) on delete set null,   -- confrontation du tableau (facultatif)
  leg          smallint check (leg in (1, 2)),                       -- aller / retour (facultatif)
  team_a_id    text references public.teams(id) on delete set null,
  team_b_id    text references public.teams(id) on delete set null,
  starts_at    timestamptz not null,
  venue        text not null default '',
  status       text not null default 'prevu' check (status in ('prevu','reporte','annule','termine')),
  notes        text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists matches_comp_date_idx on public.matches (competition, starts_at);

alter table public.matches enable row level security;
grant select on public.matches to anon, authenticated;
grant insert, update, delete on public.matches to authenticated;

drop policy if exists "matches_public_read" on public.matches;
drop policy if exists "matches_insert" on public.matches;
drop policy if exists "matches_update" on public.matches;
drop policy if exists "matches_delete" on public.matches;

-- Tout le monde voit le calendrier.
create policy "matches_public_read" on public.matches for select to anon, authenticated using (true);
-- Le Directeur de la logistique le gère (le Président et le Réseau informatique aussi).
create policy "matches_insert" on public.matches for insert to authenticated
  with check (public.has_poste('dir_logistique'));
create policy "matches_update" on public.matches for update to authenticated
  using (public.has_poste('dir_logistique')) with check (public.has_poste('dir_logistique'));
create policy "matches_delete" on public.matches for delete to authenticated
  using (public.has_poste('dir_logistique'));

-- Mise à jour en direct chez les visiteurs.
do $$ begin
  begin execute 'alter publication supabase_realtime add table public.matches'; exception when others then null; end;
end $$;

select count(*) as matchs_au_calendrier from public.matches;
