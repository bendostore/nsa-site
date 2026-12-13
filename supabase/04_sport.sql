-- ============================================================================
-- NSA — Étape 3 : répartition du sport entre le Directeur et le Chef
-- À exécuter une fois dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque.
--
--   - Le Chef saisit les scores ; ses scores sont marqués « à valider ».
--   - Le Directeur (et le Président / Réseau informatique) valide.
--   - Seul le Directeur choisit les équipes des huitièmes de finale
--     (les tours suivants se remplissent tout seuls avec les vainqueurs).
-- ============================================================================

-- 1. Suivi de la validation des scores.
alter table public.ties add column if not exists validated boolean not null default true;
alter table public.ties add column if not exists entered_by uuid;

-- 2. Le site enregistre le tableau d'un bloc (« upsert ») : il faut donc que
--    le Chef ait aussi le droit d'insertion, sinon ses scores sont refusés.
--    Les 15 confrontations existent déjà, il ne peut donc rien créer de nouveau
--    (chaque confrontation a un identifiant unique).
drop policy if exists "ties_insert" on public.ties;
create policy "ties_insert" on public.ties for insert to authenticated
  with check (public.has_poste('dir_sport','chef_sport'));

-- 3. Garde-fou côté base, même si quelqu'un contourne le site.
create or replace function public.ties_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p text := public.my_poste();
  scores_changed boolean :=
    (new.leg1_a, new.leg1_b, new.leg2_a, new.leg2_b, new.pen_a, new.pen_b)
    is distinct from
    (old.leg1_a, old.leg1_b, old.leg2_a, old.leg2_b, old.pen_a, old.pen_b);
begin
  if p = 'chef_sport' then
    if new.round = 'round16'
       and (new.team_a_id is distinct from old.team_a_id or new.team_b_id is distinct from old.team_b_id) then
      raise exception 'Seul le Directeur des opérations sportives choisit les équipes du tableau.';
    end if;
    if new.is_single_match is distinct from old.is_single_match then
      raise exception 'Seul le Directeur des opérations sportives change le format d''un match.';
    end if;
    if scores_changed then
      new.validated := false;          -- score du Chef : à valider
      new.entered_by := auth.uid();
    else
      new.validated := old.validated;  -- le Chef ne peut pas valider
      new.entered_by := old.entered_by;
    end if;
  elsif p in ('dir_sport','president','informatique') and scores_changed then
    new.validated := true;             -- score saisi par le Directeur : validé
    new.entered_by := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists ties_guard on public.ties;
create trigger ties_guard before update on public.ties
  for each row execute function public.ties_guard();

select count(*) as confrontations, count(*) filter (where not validated) as a_valider from public.ties;
