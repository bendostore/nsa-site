-- ============================================================================
-- NSA — Journal d'activité (réservé au Réseau informatique)
-- À exécuter une fois dans : SQL Editor > New query > Run. Peut être relancé.
--
-- Chaque ajout, modification ou suppression sur les tables du site est noté
-- automatiquement (par la base elle-même, impossible à contourner depuis le
-- site) : qui, quand, quoi, et les valeurs avant / après.
-- Seul le poste « informatique » peut lire le journal ; personne ne peut le
-- modifier ni l'effacer depuis le site.
-- ============================================================================

create table if not exists public.activity_log (
  id           bigserial primary key,
  at           timestamptz not null default now(),
  actor_id     uuid,
  actor_name   text not null default '',
  actor_poste  text not null default '',
  action       text not null check (action in ('ajout','modification','suppression','connexion','mot_de_passe')),
  table_name   text not null,
  record_id    text not null default '',
  record_label text not null default '',
  changes      jsonb not null default '{}'::jsonb
);
create index if not exists activity_log_at_idx on public.activity_log (at desc);
create index if not exists activity_log_actor_idx on public.activity_log (actor_id, at desc);
create index if not exists activity_log_table_idx on public.activity_log (table_name, at desc);

alter table public.activity_log enable row level security;
grant select on public.activity_log to authenticated;
grant usage, select on sequence public.activity_log_id_seq to authenticated;

drop policy if exists "activity_log_read" on public.activity_log;
-- Lecture : uniquement le Réseau informatique (pas même le Président).
create policy "activity_log_read" on public.activity_log for select to authenticated
  using (public.my_poste() = 'informatique');
-- Écriture depuis le site : seulement « connexion » et « mot_de_passe », pour soi-même.
-- Tout le reste est écrit par le déclencheur (et la fonction serveur).
drop policy if exists "activity_log_self_insert" on public.activity_log;
grant insert on public.activity_log to authenticated;
create policy "activity_log_self_insert" on public.activity_log for insert to authenticated
  with check (actor_id = auth.uid() and action in ('connexion','mot_de_passe') and public.is_staff());

-- Le nom et le poste de l'auteur viennent toujours de la table staff (impossibles à falsifier).
create or replace function public.log_fill_actor()
returns trigger language plpgsql security definer set search_path = public as $$
declare who record;
begin
  if auth.uid() is not null then
    new.actor_id := auth.uid();
    select s.full_name, s.poste, s.email into who from public.staff s where s.user_id = auth.uid();
    new.actor_name := coalesce(nullif(who.full_name, ''), who.email, '');
    new.actor_poste := coalesce(who.poste, '');
    new.at := now();
  end if;
  return new;
end $$;
drop trigger if exists log_fill_actor on public.activity_log;
create trigger log_fill_actor before insert on public.activity_log
  for each row execute function public.log_fill_actor();

-- Raccourcit les textes très longs pour garder un journal léger.
create or replace function public.log_trim(v jsonb)
returns jsonb language sql immutable as $$
  select case when jsonb_typeof(v) = 'string' and length(v #>> '{}') > 300
              then to_jsonb(left(v #>> '{}', 300) || '…') else v end;
$$;

create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  o jsonb; n jsonb; d jsonb := '{}'::jsonb; k text;
  uid uuid := auth.uid();
  who record;
  rid text; rlabel text; act text;
begin
  if TG_OP = 'UPDATE' then
    o := to_jsonb(old); n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at') and (o -> k) is distinct from (n -> k) then
        d := d || jsonb_build_object(k, jsonb_build_object('avant', public.log_trim(o -> k), 'apres', public.log_trim(n -> k)));
      end if;
    end loop;
    if d = '{}'::jsonb then return new; end if;     -- enregistrement sans changement réel
    act := 'modification';
  elsif TG_OP = 'INSERT' then
    n := to_jsonb(new); act := 'ajout';
    for k in select jsonb_object_keys(n) loop d := d || jsonb_build_object(k, public.log_trim(n -> k)); end loop;
  else
    o := to_jsonb(old); act := 'suppression';
    for k in select jsonb_object_keys(o) loop d := d || jsonb_build_object(k, public.log_trim(o -> k)); end loop;
  end if;

  rid := coalesce(n->>'id', o->>'id', n->>'key', o->>'key', n->>'user_id', o->>'user_id', n->>'partner_id', o->>'partner_id', '');
  rlabel := coalesce(n->>'name', o->>'name', n->>'title', o->>'title', n->>'full_name', o->>'full_name',
                     n->>'label', o->>'label', n->>'key', o->>'key', n->>'email', o->>'email', '');
  if rlabel = '' and coalesce(n->>'first_name', o->>'first_name') is not null then
    rlabel := trim(coalesce(n->>'first_name', o->>'first_name') || ' ' || coalesce(n->>'last_name', o->>'last_name', ''));
  end if;

  select s.full_name, s.poste, s.email into who from public.staff s where s.user_id = uid;
  insert into public.activity_log (actor_id, actor_name, actor_poste, action, table_name, record_id, record_label, changes)
  values (uid,
          coalesce(nullif(who.full_name, ''), who.email,
                   case when uid is null and current_user = 'anon' then 'Visiteur du site'
                        when uid is null then 'Supabase (administration)' else '' end),
          coalesce(who.poste, ''), act, TG_TABLE_NAME, rid, left(rlabel, 200), d);
  return coalesce(new, old);
end $$;

-- Pose le déclencheur sur toutes les tables du site qui existent.
do $$
declare t text;
begin
  foreach t in array array[
    'teams','players','ties','sliders','settings','staff','matches',
    'equipment','equipment_moves','equipment_categories',
    'partners','partner_details','partner_contracts','news',
    'finance_entries','finance_categories','contact_messages','announcements'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists log_activity on public.%I', t);
      execute format('create trigger log_activity after insert or update or delete on public.%I for each row execute function public.log_activity()', t);
    end if;
  end loop;
end $$;

select count(*) as lignes_du_journal from public.activity_log;
