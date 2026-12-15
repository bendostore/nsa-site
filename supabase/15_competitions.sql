-- ============================================================================
-- NSA — Compétitions gérables depuis l'espace cadres
-- À exécuter dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque. Ne supprime aucune donnée.
--
--   competitions            : une compétition par édition (ex. « Kin Premier Cup », saison 2026).
--                             Les éditions terminées restent consultables (archives).
--   competition_categories  : les catégories à l'intérieur (High School, University…).
--                             Une compétition peut n'en avoir qu'une seule.
--                             Chaque catégorie a son format :
--                               elimination : tableau à élimination directe
--                               championnat : tout le monde se rencontre, classement
--                               groupes     : groupes avec classement, puis tableau
--
--   Les données existantes (High School et University) deviennent les deux
--   catégories de « Kin Premier Cup 2026 ». Rien n'est déplacé : leurs codes
--   (HIGH_SCHOOL, UNIVERSITY) restent les mêmes partout.
-- ============================================================================

-- 1. TABLES
create table if not exists public.competitions (
  id          text primary key,
  name        text not null,
  season      text not null default '',
  status      text not null default 'en_cours' check (status in ('a_venir','en_cours','terminee')),
  image_url   text not null default '',
  description text not null default '',
  featured    boolean not null default false,      -- celle qu'on voit en arrivant sur le site
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.competition_categories (
  id              text primary key,                 -- code utilisé partout (HIGH_SCHOOL, kpc-2027-u17…)
  competition_id  text not null references public.competitions(id) on update cascade on delete restrict,
  name            text not null,
  format          text not null default 'elimination' check (format in ('elimination','championnat','groupes')),
  theme           text not null default 'violet' check (theme in ('violet','bleu')),
  edition_label   text not null default '',          -- sous-titre affiché sous « National Sports Association »
  trophy_url      text not null default '',
  qualifiers      int  not null default 2 check (qualifiers between 1 and 8),  -- qualifiés par groupe
  sort_order      int  not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists competition_categories_comp_idx on public.competition_categories (competition_id, sort_order);

-- 2. MIGRATION : Kin Premier Cup 2026 = High School + University
insert into public.competitions (id, name, season, status, featured, sort_order)
values ('kin-premier-cup-2026', 'Kin Premier Cup', '2026', 'en_cours', true, 10)
on conflict (id) do nothing;

insert into public.competition_categories (id, competition_id, name, format, theme, edition_label, trophy_url, sort_order)
select 'HIGH_SCHOOL', 'kin-premier-cup-2026', 'High School', 'elimination', 'violet',
       coalesce((select value from public.settings where key = 'edition_HIGH_SCHOOL'), ''),
       coalesce((select value from public.settings where key = 'trophy_HIGH_SCHOOL'), ''), 10
on conflict (id) do nothing;
insert into public.competition_categories (id, competition_id, name, format, theme, edition_label, trophy_url, sort_order)
select 'UNIVERSITY', 'kin-premier-cup-2026', 'University', 'elimination', 'bleu',
       coalesce((select value from public.settings where key = 'edition_UNIVERSITY'), ''),
       coalesce((select value from public.settings where key = 'trophy_UNIVERSITY'), ''), 20
on conflict (id) do nothing;

-- 3. PLUS DE LISTE FIGÉE : les anciennes vérifications « HIGH_SCHOOL ou UNIVERSITY »
--    sont retirées, et remplacées par un lien vers une vraie catégorie.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.teams'::regclass, 'public.ties'::regclass, 'public.sliders'::regclass,
                         'public.matches'::regclass, 'public.partners'::regclass, 'public.news'::regclass,
                         'public.finance_entries'::regclass)
      and pg_get_constraintdef(c.oid) like '%HIGH_SCHOOL%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

do $$ begin
  alter table public.teams   add constraint teams_category_fk   foreign key (competition) references public.competition_categories(id) on update cascade on delete restrict;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ties    add constraint ties_category_fk    foreign key (competition) references public.competition_categories(id) on update cascade on delete cascade;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.sliders add constraint sliders_category_fk foreign key (competition) references public.competition_categories(id) on update cascade on delete cascade;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.matches add constraint matches_category_fk foreign key (competition) references public.competition_categories(id) on update cascade on delete restrict;
exception when duplicate_object then null; end $$;

-- Portée des partenaires, actualités et finances : « ALL » ou une catégorie existante.
create or replace function public.scope_check()
returns trigger language plpgsql as $$
begin
  if new.scope is distinct from 'ALL'
     and not exists (select 1 from public.competition_categories where id = new.scope) then
    raise exception 'Compétition inconnue : %', new.scope;
  end if;
  return new;
end $$;
drop trigger if exists partners_scope_check on public.partners;
create trigger partners_scope_check before insert or update of scope on public.partners for each row execute function public.scope_check();
drop trigger if exists news_scope_check on public.news;
create trigger news_scope_check before insert or update of scope on public.news for each row execute function public.scope_check();
drop trigger if exists finance_scope_check on public.finance_entries;
create trigger finance_scope_check before insert or update of scope on public.finance_entries for each row execute function public.scope_check();

-- 4. GROUPES ET MATCHS HORS TABLEAU
alter table public.teams   add column if not exists group_label text not null default '';   -- A, B, C… (format « groupes »)
alter table public.matches add column if not exists score_a int check (score_a >= 0);         -- score d'un match hors tableau
alter table public.matches add column if not exists score_b int check (score_b >= 0);

-- La Chef des opérations sportives saisit les scores des matchs hors tableau
-- (comme elle saisit ceux du tableau) ; elle ne touche ni aux dates, ni aux équipes, ni aux terrains.
drop policy if exists "matches_update" on public.matches;
create policy "matches_update" on public.matches for update to authenticated
  using (public.has_poste('dir_sport', 'chef_sport')) with check (public.has_poste('dir_sport', 'chef_sport'));
create or replace function public.matches_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_poste('dir_sport') then
    if (new.competition, new.tie_id, new.leg, new.team_a_id, new.team_b_id, new.starts_at, new.venue, new.notes)
       is distinct from (old.competition, old.tie_id, old.leg, old.team_a_id, old.team_b_id, old.starts_at, old.venue, old.notes) then
      raise exception 'Seul le Directeur des opérations sportives modifie la programmation des matchs';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists matches_guard on public.matches;
create trigger matches_guard before update on public.matches for each row execute function public.matches_guard();

-- 5. TABLEAU CRÉÉ TOUT SEUL : une nouvelle catégorie à élimination (ou à groupes
--    puis élimination) reçoit ses 15 confrontations vides (8 huitièmes, 4 quarts,
--    2 demies, la finale en match sec).
create or replace function public.category_create_ties()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.format in ('elimination', 'groupes') then
    insert into public.ties (id, competition, round, idx, is_single_match)
    select new.id || '-r16-' || i, new.id, 'round16', i, false from generate_series(0,7) i
    union all select new.id || '-qf-' || i, new.id, 'qf', i, false from generate_series(0,3) i
    union all select new.id || '-sf-' || i, new.id, 'sf', i, false from generate_series(0,1) i
    union all select new.id || '-final-0', new.id, 'final', 0, true
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists category_create_ties on public.competition_categories;
create trigger category_create_ties after insert or update of format on public.competition_categories
  for each row execute function public.category_create_ties();

-- 6. RÈGLES : tout le monde lit (archives comprises) ;
--    le Directeur des opérations sportives gère (+ Président, Réseau informatique).
alter table public.competitions           enable row level security;
alter table public.competition_categories enable row level security;
grant select on public.competitions, public.competition_categories to anon, authenticated;
grant insert, update, delete on public.competitions, public.competition_categories to authenticated;

do $$
declare t text;
begin
  foreach t in array array['competitions','competition_categories'] loop
    execute format('drop policy if exists "%s_public_read" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete" on public.%I', t, t);
    execute format('create policy "%s_public_read" on public.%I for select to anon, authenticated using (true)', t, t);
    execute format('create policy "%s_insert" on public.%I for insert to authenticated with check (public.has_poste(''dir_sport''))', t, t);
    execute format('create policy "%s_update" on public.%I for update to authenticated using (public.has_poste(''dir_sport'')) with check (public.has_poste(''dir_sport''))', t, t);
    execute format('create policy "%s_delete" on public.%I for delete to authenticated using (public.has_poste(''dir_sport''))', t, t);
  end loop;
end $$;

-- 7. JOURNAL : les compétitions sont suivies comme le reste (si 12_journal.sql est lancé).
do $$ begin
  if exists (select 1 from pg_proc where proname = 'log_activity' and pronamespace = 'public'::regnamespace) then
    drop trigger if exists log_activity on public.competitions;
    create trigger log_activity after insert or update or delete on public.competitions
      for each row execute function public.log_activity();
    drop trigger if exists log_activity on public.competition_categories;
    create trigger log_activity after insert or update or delete on public.competition_categories
      for each row execute function public.log_activity();
  end if;
end $$;

-- 8. TEMPS RÉEL (comme les autres tables publiques), si la publication existe.
do $$ begin
  begin execute 'alter publication supabase_realtime add table public.competitions'; exception when others then null; end;
  begin execute 'alter publication supabase_realtime add table public.competition_categories'; exception when others then null; end;
end $$;

select c.name as competition, c.season, k.name as categorie, k.format,
       (select count(*) from public.teams t where t.competition = k.id) as equipes,
       (select count(*) from public.ties x where x.competition = k.id) as confrontations
from public.competition_categories k join public.competitions c on c.id = k.competition_id
order by c.sort_order, k.sort_order;
