-- ============================================================================
-- NSA — Étape 2 : e-mail des cadres dans la table staff
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque.
-- ============================================================================

-- L'e-mail de chaque cadre, pour l'afficher dans l'onglet « Cadres ».
alter table public.staff add column if not exists email text not null default '';

-- Remplit l'e-mail des cadres déjà enregistrés.
update public.staff s set email = u.email
from auth.users u
where u.id = s.user_id and (s.email = '' or s.email is null);

-- Un cadre ne peut pas changer son propre poste ni se réactiver lui-même :
-- la règle « staff_update » ne l'autorise déjà que pour la Direction.
-- Ici on empêche en plus un gestionnaire de se retirer à lui-même son accès.
create or replace function public.staff_protect_self()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id = auth.uid() and (new.poste <> old.poste or new.active <> old.active) then
    raise exception 'Vous ne pouvez pas modifier votre propre poste ou statut.';
  end if;
  return new;
end $$;

drop trigger if exists staff_protect_self on public.staff;
create trigger staff_protect_self before update on public.staff
  for each row execute function public.staff_protect_self();

select email, full_name, poste, active from public.staff order by created_at;
