-- ============================================================================
-- NSA — Étape 4 (4/5) : actualités (Ambassadrice) et réseaux sociaux
-- À exécuter une fois dans : SQL Editor > New query > Run. Peut être relancé.
-- ============================================================================

create table if not exists public.news (
  id            text primary key,
  title         text not null,
  summary       text not null default '',
  body          text not null default '',          -- texte simple, paragraphes séparés par une ligne vide
  cover_url     text,
  scope         text not null default 'ALL' check (scope in ('ALL','HIGH_SCHOOL','UNIVERSITY')),
  status        text not null default 'brouillon' check (status in ('brouillon','publie')),
  pinned        boolean not null default false,     -- mise en avant
  published_at  timestamptz not null default now(),  -- date d'affichage (peut être programmée)
  author_id     uuid default auth.uid(),
  author_name   text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists news_public_idx on public.news (status, published_at desc);

alter table public.news enable row level security;
grant select on public.news to anon, authenticated;
grant insert, update, delete on public.news to authenticated;

drop policy if exists "news_public_read" on public.news;
drop policy if exists "news_insert" on public.news;
drop policy if exists "news_update" on public.news;
drop policy if exists "news_delete" on public.news;

-- Public : articles publiés dont la date est arrivée. Cadres : tout (brouillons compris).
create policy "news_public_read" on public.news for select to anon, authenticated
  using ((status = 'publie' and published_at <= now()) or public.is_staff());
-- Ambassadrice et Coordination écrivent (+ Président, Réseau informatique).
create policy "news_insert" on public.news for insert to authenticated with check (public.has_poste('ambassadrice','coordination'));
create policy "news_update" on public.news for update to authenticated
  using (public.has_poste('ambassadrice','coordination')) with check (public.has_poste('ambassadrice','coordination'));
create policy "news_delete" on public.news for delete to authenticated using (public.has_poste('ambassadrice','coordination'));

-- Nouveaux réseaux sociaux (l'Ambassadrice les gère déjà : clés « social_… »).
insert into public.settings (key, value) values
  ('social_facebook',''), ('social_x',''), ('social_linkedin',''), ('social_whatsapp','')
on conflict (key) do nothing;

do $$ begin
  begin execute 'alter publication supabase_realtime add table public.news'; exception when others then null; end;
end $$;

select count(*) as actualites from public.news;
