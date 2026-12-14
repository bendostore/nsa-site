-- ============================================================================
-- NSA — Composition des équipes (terrain dans la fiche d'équipe)
-- À exécuter dans : Supabase > SQL Editor > New query > Run.
-- Peut être relancé sans risque. Ne supprime aucune donnée.
--
--   players.starter : le joueur fait partie du onze de départ.
--   Les Directeur et Chef des opérations sportives le cochent dans la fiche
--   d'équipe (droits déjà en place sur la table players). Tant qu'aucun
--   titulaire n'est coché, le site propose une composition automatique.
-- ============================================================================

alter table public.players add column if not exists starter boolean not null default false;

select count(*) as joueurs, count(*) filter (where starter) as titulaires from public.players;
