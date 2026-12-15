-- ============================================================================
-- NSA — Feuilles de match, cartons, suspensions et indisponibilités
-- À exécuter APRÈS 15_competitions.sql, dans : SQL Editor > New query > Run.
-- Peut être relancé sans risque. Ne supprime aucune donnée.
--
--   match_events            : buts (avec passeur), cartons jaunes et rouges d'un match.
--   matches.sheet_validated : la feuille est validée par le Directeur ; tant qu'elle
--                             ne l'est pas, le public ne la voit pas.
--   player_unavailability   : blessure, maladie, raison personnelle, autre.
--                             Le public voit seulement « indisponible » et la date
--                             de retour (vue player_unavailability_public).
--   suspension_adjustments  : décisions du Directeur (+ ou - des matchs de suspension).
--   Règle de suspension réglable par catégorie (par défaut : 2 jaunes = 1 match,
--   rouge = 1 match).
--
--   Saisie : Chef et Directeur des opérations sportives. Validation, réouverture
--   et ajustements : Directeur (+ Président, Réseau informatique).
-- ============================================================================

-- 1. RÈGLE DE SUSPENSION PAR CATÉGORIE
alter table public.competition_categories add column if not exists yellow_limit int not null default 2 check (yellow_limit between 1 and 10);
alter table public.competition_categories add column if not exists yellow_ban   int not null default 1 check (yellow_ban between 0 and 10);
alter table public.competition_categories add column if not exists red_ban      int not null default 1 check (red_ban between 0 and 20);

-- 2. FEUILLE DE MATCH
alter table public.matches add column if not exists sheet_validated boolean not null default false;

create table if not exists public.match_events (
  id                text primary key,
  match_id          text not null references public.matches(id) on delete cascade,
  kind              text not null check (kind in ('but', 'jaune', 'rouge')),
  minute            int check (minute between 0 and 150),
  team_id           text not null references public.teams(id) on delete cascade,
  player_id         text references public.players(id) on delete set null,
  player_name       text not null default '',          -- gardé même si le joueur est supprimé
  assist_player_id  text references public.players(id) on delete set null,
  assist_name       text not null default '',
  penalty           boolean not null default false,
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now()
);
create index if not exists match_events_match_idx on public.match_events (match_id);
create index if not exists match_events_player_idx on public.match_events (player_id);

-- 3. INDISPONIBILITÉS
create table if not exists public.player_unavailability (
  id          text primary key,
  player_id   text not null references public.players(id) on delete cascade,
  reason      text not null default 'autre' check (reason in ('blessure', 'maladie', 'personnel', 'autre')),
  start_date  date not null default current_date,
  end_date    date,                                    -- retour prévu (vide = inconnu)
  note        text not null default '',                -- privé : cadres seulement
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index if not exists player_unavailability_player_idx on public.player_unavailability (player_id);

-- Ce que voit le public : qui, depuis quand, jusqu'à quand. Jamais le motif ni la note.
create or replace view public.player_unavailability_public as
  select id, player_id, start_date, end_date from public.player_unavailability;

-- 4. AJUSTEMENTS DE SUSPENSION (décision du Directeur)
create table if not exists public.suspension_adjustments (
  id          text primary key,
  player_id   text not null references public.players(id) on delete cascade,
  matches     int  not null check (matches between -20 and 20 and matches <> 0),
  reason      text not null default '',
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists suspension_adjustments_player_idx on public.suspension_adjustments (player_id);

-- 5. RÈGLES D'ACCÈS
alter table public.match_events            enable row level security;
alter table public.player_unavailability   enable row level security;
alter table public.suspension_adjustments  enable row level security;
grant select on public.match_events, public.suspension_adjustments to anon, authenticated;
grant select on public.player_unavailability to authenticated;
grant select on public.player_unavailability_public to anon, authenticated;
grant insert, update, delete on public.match_events, public.player_unavailability, public.suspension_adjustments to authenticated;

drop policy if exists "match_events_read"   on public.match_events;
drop policy if exists "match_events_insert" on public.match_events;
drop policy if exists "match_events_update" on public.match_events;
drop policy if exists "match_events_delete" on public.match_events;
-- Le public voit les feuilles validées ; les cadres voient tout.
create policy "match_events_read" on public.match_events for select to anon, authenticated
  using (public.is_staff() or exists (select 1 from public.matches m where m.id = match_id and m.sheet_validated));
create policy "match_events_insert" on public.match_events for insert to authenticated
  with check (public.has_poste('dir_sport', 'chef_sport'));
create policy "match_events_update" on public.match_events for update to authenticated
  using (public.has_poste('dir_sport', 'chef_sport')) with check (public.has_poste('dir_sport', 'chef_sport'));
create policy "match_events_delete" on public.match_events for delete to authenticated
  using (public.has_poste('dir_sport', 'chef_sport'));

drop policy if exists "player_unavailability_read"   on public.player_unavailability;
drop policy if exists "player_unavailability_insert" on public.player_unavailability;
drop policy if exists "player_unavailability_update" on public.player_unavailability;
drop policy if exists "player_unavailability_delete" on public.player_unavailability;
create policy "player_unavailability_read" on public.player_unavailability for select to authenticated using (public.is_staff());
create policy "player_unavailability_insert" on public.player_unavailability for insert to authenticated with check (public.has_poste('dir_sport', 'chef_sport'));
create policy "player_unavailability_update" on public.player_unavailability for update to authenticated
  using (public.has_poste('dir_sport', 'chef_sport')) with check (public.has_poste('dir_sport', 'chef_sport'));
create policy "player_unavailability_delete" on public.player_unavailability for delete to authenticated using (public.has_poste('dir_sport', 'chef_sport'));

drop policy if exists "suspension_adjustments_read"   on public.suspension_adjustments;
drop policy if exists "suspension_adjustments_insert" on public.suspension_adjustments;
drop policy if exists "suspension_adjustments_delete" on public.suspension_adjustments;
create policy "suspension_adjustments_read" on public.suspension_adjustments for select to anon, authenticated using (true);
create policy "suspension_adjustments_insert" on public.suspension_adjustments for insert to authenticated with check (public.has_poste('dir_sport'));
create policy "suspension_adjustments_delete" on public.suspension_adjustments for delete to authenticated using (public.has_poste('dir_sport'));

-- 6. GARDE-FOUS
-- Une feuille validée ne se modifie plus, sauf par le Directeur.
-- L'auteur est toujours le cadre connecté.
create or replace function public.match_events_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare mid text := coalesce(new.match_id, old.match_id);
begin
  if auth.uid() is not null and not public.has_poste('dir_sport')
     and exists (select 1 from public.matches where id = mid and sheet_validated) then
    raise exception 'Feuille de match validée : seul le Directeur des opérations sportives peut la modifier';
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if new.kind <> 'but' then new.assist_player_id := null; new.assist_name := ''; new.penalty := false; end if;
    -- L'équipe doit jouer ce match.
    if not exists (select 1 from public.matches m where m.id = new.match_id
                   and new.team_id in (m.team_a_id, m.team_b_id)) then
      raise exception 'Cette équipe ne joue pas ce match';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists match_events_guard on public.match_events;
create trigger match_events_guard before insert or update or delete on public.match_events
  for each row execute function public.match_events_guard();

create or replace function public.author_fill()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists player_unavailability_author on public.player_unavailability;
create trigger player_unavailability_author before insert on public.player_unavailability for each row execute function public.author_fill();
drop trigger if exists suspension_adjustments_author on public.suspension_adjustments;
create trigger suspension_adjustments_author before insert on public.suspension_adjustments for each row execute function public.author_fill();

-- Seul le Directeur valide ou rouvre une feuille (complète le garde-fou de 15_competitions.sql).
create or replace function public.matches_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_poste('dir_sport') then
    if (new.competition, new.tie_id, new.leg, new.team_a_id, new.team_b_id, new.starts_at, new.venue, new.notes, new.sheet_validated)
       is distinct from (old.competition, old.tie_id, old.leg, old.team_a_id, old.team_b_id, old.starts_at, old.venue, old.notes, old.sheet_validated) then
      raise exception 'Seul le Directeur des opérations sportives modifie la programmation des matchs ou valide une feuille';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists matches_guard on public.matches;
create trigger matches_guard before update on public.matches for each row execute function public.matches_guard();

-- 7. JOURNAL ET TEMPS RÉEL
do $$
declare t text;
begin
  if exists (select 1 from pg_proc where proname = 'log_activity' and pronamespace = 'public'::regnamespace) then
    foreach t in array array['match_events', 'player_unavailability', 'suspension_adjustments'] loop
      execute format('drop trigger if exists log_activity on public.%I', t);
      execute format('create trigger log_activity after insert or update or delete on public.%I for each row execute function public.log_activity()', t);
    end loop;
  end if;
  foreach t in array array['match_events', 'suspension_adjustments'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t); exception when others then null; end;
  end loop;
end $$;

select (select count(*) from public.match_events) as evenements,
       (select count(*) from public.player_unavailability) as indisponibilites,
       (select count(*) from public.suspension_adjustments) as ajustements;
