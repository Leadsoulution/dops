-- Projets, suite : le logo, et les donnees qu'on filtre par projet.
--
-- Migration additive : rien n'est supprime. Les produits et les
-- depenses deja saisis vont dans le premier projet (Loora), comme les
-- commandes l'ont fait en 0030.

alter table public.projects
  add column if not exists logo text;

-- Le projet d'un produit. Vide : le produit sert a tous les projets.
alter table public.products
  add column if not exists project_id uuid references public.projects (id) on delete set null;

create index if not exists products_project_id_idx on public.products (project_id);

update public.products
set project_id = (select id from public.projects order by created_at, id limit 1)
where project_id is null;

-- Le projet d'une depense (Ad Spend, autres). Chaque boutique a ses
-- campagnes : la pub de l'une ne doit pas peser sur le profit de l'autre.
alter table public.finance_depenses
  add column if not exists project_id uuid references public.projects (id) on delete restrict;

create index if not exists finance_depenses_project_id_idx on public.finance_depenses (project_id);

update public.finance_depenses
set project_id = (select id from public.projects order by created_at, id limit 1)
where project_id is null;
