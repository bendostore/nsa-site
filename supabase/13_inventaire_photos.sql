-- ============================================================================
-- NSA — Inventaire : photos et sorties/retours par d'autres postes
-- À exécuter APRÈS 07_equipements_v2.sql (et 12_journal.sql s'il est déjà lancé),
-- dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque. Ne supprime aucune donnée.
--
--   - Chaque équipement peut avoir une photo (envoyée par la logistique).
--   - La Chef des opérations sportives et la Coordination peuvent enregistrer
--     une SORTIE ou un RETOUR, et rien d'autre : elles ne peuvent ni créer,
--     ni modifier, ni supprimer un équipement ou un mouvement.
--   - La base vérifie chaque mouvement : on ne sort pas plus que le disponible,
--     on ne rend pas plus que ce qui est sorti, et l'auteur ne peut pas être
--     falsifié.
-- ============================================================================

-- 1. PHOTO D'UN ÉQUIPEMENT
alter table public.equipment add column if not exists photo_url text not null default '';

-- 2. QUI PEUT ENREGISTRER UNE SORTIE OU UN RETOUR
--    (Président et Réseau informatique : toujours, via has_poste)
drop policy if exists "equipment_moves_insert" on public.equipment_moves;
create policy "equipment_moves_insert" on public.equipment_moves for insert to authenticated
  with check (public.has_poste('dir_logistique', 'chef_sport', 'coordination'));
-- Modifier ou supprimer un mouvement : la logistique seulement (inchangé).

-- 3. CONTRÔLE DE CHAQUE MOUVEMENT
create or replace function public.equipment_move_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  total int;
  sorti int;
begin
  -- Verrouille la fiche : deux sorties en même temps ne peuvent pas dépasser le stock.
  select quantity into total from public.equipment where id = new.equipment_id for update;
  if total is null then
    raise exception 'Équipement introuvable';
  end if;

  select greatest(0, coalesce(sum(case when kind = 'sortie' then quantity else -quantity end), 0))
    into sorti from public.equipment_moves where equipment_id = new.equipment_id;

  if new.kind = 'sortie' then
    if coalesce(trim(new.who), '') = '' then
      raise exception 'Indiquez à qui le matériel est confié';
    end if;
    if new.quantity > total - sorti then
      raise exception 'Seulement % disponible(s)', greatest(0, total - sorti);
    end if;
  else
    if new.quantity > sorti then
      raise exception 'Seulement % sorti(s)', sorti;
    end if;
  end if;

  -- L'auteur est toujours le cadre connecté ; seuls la logistique (et la
  -- direction) peuvent saisir une date passée, pour rattraper un oubli.
  if auth.uid() is not null then
    new.created_by := auth.uid();
    if not public.has_poste('dir_logistique') then
      new.moved_at := now();
    end if;
  end if;
  return new;
end $$;

drop trigger if exists equipment_move_check on public.equipment_moves;
create trigger equipment_move_check before insert on public.equipment_moves
  for each row execute function public.equipment_move_check();

select count(*) as equipements, count(*) filter (where photo_url <> '') as avec_photo
from public.equipment;
