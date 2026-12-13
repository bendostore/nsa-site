-- ============================================================================
-- NSA — Étape 1 : postes des cadres et règles de sécurité
-- ----------------------------------------------------------------------------
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque.
--
-- Ce que fait ce script :
--   1. crée la table `staff` : un compte connecté = un cadre avec un poste ;
--   2. crée les fonctions qui disent quel poste a la personne connectée ;
--   3. remplace la règle « tout compte connecté peut tout modifier » par des
--      règles par poste ;
--   4. donne le poste « informatique » (accès total) aux comptes existants
--      listés en bas, pour que le site continue de fonctionner.
--
-- Codes des postes :
--   president, informatique, coordination, drh,
--   dir_sport, chef_sport, dir_logistique, dir_partenariat,
--   ambassadrice, comptable
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLE DES CADRES
-- ---------------------------------------------------------------------------
create table if not exists public.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null default '',
  poste      text not null check (poste in (
               'president','informatique','coordination','drh',
               'dir_sport','chef_sport','dir_logistique','dir_partenariat',
               'ambassadrice','comptable')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. FONCTIONS : poste de la personne connectée
--    security definer : elles lisent `staff` sans dépendre de ses propres règles.
-- ---------------------------------------------------------------------------
create or replace function public.my_poste()
returns text
language sql stable security definer set search_path = public
as $$
  select poste from public.staff where user_id = auth.uid() and active;
$$;

-- Vrai si la personne connectée a l'un des postes donnés.
-- Le président et l'informatique ont toujours accès à tout.
create or replace function public.has_poste(variadic postes text[])
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.my_poste() = any (postes || array['president','informatique']), false);
$$;

-- Vrai si la personne connectée est un cadre actif, quel que soit son poste.
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.my_poste() is not null;
$$;

grant execute on function public.my_poste()            to anon, authenticated;
grant execute on function public.has_poste(text[])     to anon, authenticated;
grant execute on function public.is_staff()            to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. RÈGLES DE LA TABLE STAFF
--    Chacun voit sa propre fiche ; la Direction voit tout le monde.
--    Seuls le président, l'informatique et la DRH gèrent les fiches,
--    et la DRH ne peut pas attribuer les postes président / informatique.
-- ---------------------------------------------------------------------------
alter table public.staff enable row level security;
grant select, insert, update, delete on public.staff to authenticated;

drop policy if exists "staff_read"   on public.staff;
drop policy if exists "staff_insert" on public.staff;
drop policy if exists "staff_update" on public.staff;
drop policy if exists "staff_delete" on public.staff;

create policy "staff_read" on public.staff for select to authenticated
  using (user_id = auth.uid() or public.has_poste('coordination','drh'));

create policy "staff_insert" on public.staff for insert to authenticated
  with check (
    public.has_poste('president')
    or (public.my_poste() = 'drh' and poste not in ('president','informatique'))
  );

create policy "staff_update" on public.staff for update to authenticated
  using (
    public.has_poste('president')
    or (public.my_poste() = 'drh' and poste not in ('president','informatique'))
  )
  with check (
    public.has_poste('president')
    or (public.my_poste() = 'drh' and poste not in ('president','informatique'))
  );

create policy "staff_delete" on public.staff for delete to authenticated
  using (public.has_poste('president'));

-- ---------------------------------------------------------------------------
-- 4. RÈGLES PAR POSTE SUR LES DONNÉES DU SITE
--    La lecture publique ne change pas (les visiteurs voient tout).
--    On retire « tout compte connecté peut tout modifier ».
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['teams','players','ties','sliders','settings'] loop
    execute format('drop policy if exists "%s_admin_write" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert" on public.%I', t, t);
    execute format('drop policy if exists "%s_update" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete" on public.%I', t, t);
  end loop;
end $$;

-- Équipes : Directeur des opérations sportives.
create policy "teams_insert" on public.teams for insert to authenticated
  with check (public.has_poste('dir_sport'));
create policy "teams_update" on public.teams for update to authenticated
  using (public.has_poste('dir_sport')) with check (public.has_poste('dir_sport'));
create policy "teams_delete" on public.teams for delete to authenticated
  using (public.has_poste('dir_sport'));

-- Joueurs, buteurs, passeurs : Directeur et Chef des opérations sportives.
-- Seul le Directeur supprime.
create policy "players_insert" on public.players for insert to authenticated
  with check (public.has_poste('dir_sport','chef_sport'));
create policy "players_update" on public.players for update to authenticated
  using (public.has_poste('dir_sport','chef_sport')) with check (public.has_poste('dir_sport','chef_sport'));
create policy "players_delete" on public.players for delete to authenticated
  using (public.has_poste('dir_sport'));

-- Tableau et scores : Directeur et Chef saisissent ; seul le Directeur crée ou supprime.
create policy "ties_insert" on public.ties for insert to authenticated
  with check (public.has_poste('dir_sport'));
create policy "ties_update" on public.ties for update to authenticated
  using (public.has_poste('dir_sport','chef_sport')) with check (public.has_poste('dir_sport','chef_sport'));
create policy "ties_delete" on public.ties for delete to authenticated
  using (public.has_poste('dir_sport'));

-- Slider : Ambassadrice et Coordination.
create policy "sliders_insert" on public.sliders for insert to authenticated
  with check (public.has_poste('ambassadrice','coordination'));
create policy "sliders_update" on public.sliders for update to authenticated
  using (public.has_poste('ambassadrice','coordination')) with check (public.has_poste('ambassadrice','coordination'));
create policy "sliders_delete" on public.sliders for delete to authenticated
  using (public.has_poste('ambassadrice','coordination'));

-- Réglages : la Coordination gère tout ;
-- l'Ambassadrice gère les réseaux sociaux ;
-- le Directeur sportif gère trophées, noms d'édition et icône de but.
create or replace function public.can_edit_setting(setting_key text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_poste('coordination')
      or (setting_key like 'social\_%' and public.has_poste('ambassadrice'))
      or ((setting_key like 'trophy\_%' or setting_key like 'edition\_%' or setting_key = 'ball_icon')
          and public.has_poste('dir_sport'));
$$;
grant execute on function public.can_edit_setting(text) to authenticated;

create policy "settings_insert" on public.settings for insert to authenticated
  with check (public.can_edit_setting(key));
create policy "settings_update" on public.settings for update to authenticated
  using (public.can_edit_setting(key)) with check (public.can_edit_setting(key));
create policy "settings_delete" on public.settings for delete to authenticated
  using (public.has_poste('coordination'));

-- Images (bucket media) : tout cadre actif peut envoyer une image.
drop policy if exists "media_admin_write"  on storage.objects;
drop policy if exists "media_admin_update" on storage.objects;
drop policy if exists "media_admin_delete" on storage.objects;
drop policy if exists "media_staff_write"  on storage.objects;
drop policy if exists "media_staff_update" on storage.objects;
drop policy if exists "media_staff_delete" on storage.objects;

create policy "media_staff_write" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());
create policy "media_staff_update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_staff());
create policy "media_staff_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_staff());

-- ---------------------------------------------------------------------------
-- 5. COMPTES EXISTANTS : accès total (poste informatique) pour commencer.
--    Un e-mail sans compte dans Authentication est simplement ignoré.
--    Les postes définitifs seront attribués depuis l'espace cadres (étape 2).
-- ---------------------------------------------------------------------------
insert into public.staff (user_id, full_name, poste)
select id, '', 'informatique'
from auth.users
where lower(email) in ('mayneik20@gmail.com', 'elbendo13@gmail.com')
on conflict (user_id) do nothing;

-- Vérification : liste des cadres enregistrés.
select u.email, s.poste, s.active from public.staff s join auth.users u on u.id = s.user_id;
