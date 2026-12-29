-- Projets
--
-- Un projet est une boutique, une marque : ses commandes arrivent par
-- ses propres sources (une boutique WooCommerce, un formulaire de
-- landing page) et ne sont travaillees que par les agentes qui y sont
-- affectees. Les agentes, elles, gardent un seul espace de
-- confirmation ou se melent les commandes de tous leurs projets.
--
-- Migration additive : rien n'est supprime ni modifie au-dela de
-- l'ajout du projet. Les commandes existantes vont toutes dans un
-- premier projet, "Loora", et les agentes actuelles y sont affectees
-- pour que rien ne change pour elles.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  couleur text not null default '#2563eb',
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists projects_nom_idx on public.projects (lower(nom));

alter table public.projects enable row level security;

grant select, insert, update, delete on public.projects to service_role;

insert into public.projects (nom, couleur)
select 'Loora', '#2563eb'
where not exists (select 1 from public.projects);

-- Le projet d'une commande. Supprimer un projet qui a des commandes
-- est refuse : on le desactive.
alter table public.leads
  add column if not exists project_id uuid references public.projects (id) on delete restrict;

create index if not exists leads_project_id_idx on public.leads (project_id);

update public.leads
set project_id = (select id from public.projects order by created_at, id limit 1)
where project_id is null;

-- Toute commande a un projet. Celle qui arrive sans (une source pas
-- encore rattachee, un traitement interne) prend le premier projet
-- actif : mieux vaut un projet par defaut qu'une commande que
-- personne ne voit.
create or replace function public.leads_projet_par_defaut()
returns trigger
language plpgsql
as $$
begin
  if new.project_id is null then
    new.project_id := (
      select id from public.projects
      order by actif desc, created_at, id
      limit 1
    );
  end if;
  return new;
end;
$$;

drop trigger if exists leads_projet_par_defaut on public.leads;
create trigger leads_projet_par_defaut
  before insert on public.leads
  for each row execute function public.leads_projet_par_defaut();

-- Les projets d'un compte. Vide : l'agente ne voit aucune commande.
-- Un administrateur n'est pas concerne, il voit tout.
alter table public.profiles
  add column if not exists projets uuid[] not null default '{}';

update public.profiles
set projets = array[(select id from public.projects order by created_at, id limit 1)]
where role <> 'Admin' and projets = '{}';
