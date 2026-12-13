-- ============================================================================
-- NSA — Étape 4 (6/6) : Coordination — messages de contact et annonces internes
-- À exécuter une fois dans : SQL Editor > New query > Run. Peut être relancé.
-- ============================================================================

-- 1. MESSAGES DU FORMULAIRE DE CONTACT
create table if not exists public.contact_messages (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 120),
  email          text not null check (char_length(email) between 3 and 200),
  phone          text not null default '' check (char_length(phone) <= 40),
  subject        text not null default 'general' check (subject in ('general','inscription','partenariat','presse','benevolat','autre')),
  message        text not null check (char_length(message) between 5 and 5000),
  status         text not null default 'nouveau' check (status in ('nouveau','en_cours','traite','archive')),
  assigned_poste text,                                  -- poste à qui le message est transmis
  internal_note  text not null default '',
  handled_by     text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists contact_messages_date_idx on public.contact_messages (created_at desc);

alter table public.contact_messages enable row level security;
grant insert on public.contact_messages to anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;

drop policy if exists "contact_public_insert" on public.contact_messages;
drop policy if exists "contact_read" on public.contact_messages;
drop policy if exists "contact_update" on public.contact_messages;
drop policy if exists "contact_delete" on public.contact_messages;

-- N'importe quel visiteur peut écrire, mais seulement un message « nouveau » non transmis.
create policy "contact_public_insert" on public.contact_messages for insert to anon, authenticated
  with check (status = 'nouveau' and assigned_poste is null and internal_note = '' and handled_by = '');
-- La Coordination voit tout ; un poste voit les messages qu'on lui a transmis.
create policy "contact_read" on public.contact_messages for select to authenticated
  using (public.has_poste('coordination') or (assigned_poste is not null and assigned_poste = public.my_poste()));
create policy "contact_update" on public.contact_messages for update to authenticated
  using (public.has_poste('coordination') or (assigned_poste is not null and assigned_poste = public.my_poste()))
  with check (public.has_poste('coordination') or (assigned_poste is not null and assigned_poste = public.my_poste()));
create policy "contact_delete" on public.contact_messages for delete to authenticated
  using (public.has_poste('coordination'));

-- 2. ANNONCES INTERNES AUX CADRES
create table if not exists public.announcements (
  id           text primary key,
  title        text not null,
  body         text not null default '',
  audience     text[] not null default '{}',            -- postes visés ; vide = tous les cadres
  pinned       boolean not null default false,
  expires_at   date,                                     -- après cette date, l'annonce disparaît
  author_name  text not null default '',
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now()
);
alter table public.announcements enable row level security;
grant select, insert, update, delete on public.announcements to authenticated;

drop policy if exists "ann_read" on public.announcements;
drop policy if exists "ann_insert" on public.announcements;
drop policy if exists "ann_update" on public.announcements;
drop policy if exists "ann_delete" on public.announcements;
create policy "ann_read" on public.announcements for select to authenticated
  using (public.is_staff() and (cardinality(audience) = 0 or public.my_poste() = any(audience) or public.has_poste('coordination')));
create policy "ann_insert" on public.announcements for insert to authenticated with check (public.has_poste('coordination'));
create policy "ann_update" on public.announcements for update to authenticated using (public.has_poste('coordination')) with check (public.has_poste('coordination'));
create policy "ann_delete" on public.announcements for delete to authenticated using (public.has_poste('coordination'));

select (select count(*) from public.contact_messages) as messages, (select count(*) from public.announcements) as annonces;
