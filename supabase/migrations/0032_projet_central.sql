-- Le projet central.
--
-- Un projet central regroupe les commandes de tous les projets : ouvrir
-- Loora montre aussi celles de Carolina et des suivants, et une agente
-- affectee a Loora les voit toutes. Les autres projets ne montrent que
-- les leurs. Un seul projet central a la fois.
--
-- Migration additive : une colonne, et le projet Carolina.

alter table public.projects
  add column if not exists central boolean not null default false;

create unique index if not exists projects_un_seul_central_idx
  on public.projects (central) where central;

update public.projects set central = true
where lower(nom) = 'loora'
  and not exists (select 1 from public.projects where central);

insert into public.projects (nom, couleur)
select 'Carolina', '#db2777'
where not exists (select 1 from public.projects where lower(nom) = 'carolina');
