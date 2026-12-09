-- Taches de l'equipe, sur le modele de ClickUp : une tache a un statut
-- (a faire, en cours, termine), une priorite, une echeance, une ou
-- plusieurs personnes assignees, des sous-taches et des commentaires.
--
-- Qui voit quoi : un administrateur voit toutes les taches ; un agent
-- ne voit que celles ou il est assigne. Le tri est fait par le serveur,
-- dans la requete : filtrer a l'affichage enverrait quand meme les
-- taches des autres jusqu'au navigateur.
--
-- RLS est active sans aucune politique : seul le serveur, avec la cle
-- secrete, lit et ecrit ces tables. La cle publique n'y a pas acces.

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  -- Une sous-tache pointe vers sa tache. Supprimer la tache emporte ses
  -- sous-taches : seules, elles ne voudraient plus rien dire.
  parent_id uuid references public.tasks (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text,
  status text not null default 'a_faire'
    check (status in ('a_faire', 'en_cours', 'termine')),
  priority text
    check (priority is null
           or priority in ('urgente', 'haute', 'normale', 'basse')),
  assignee_ids uuid[] not null default '{}',
  due_date date,
  -- Ordre dans une colonne du tableau : un nombre a virgule permet de
  -- glisser une tache entre deux autres sans renumeroter toute la liste.
  position double precision not null default 0,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.tasks enable row level security;

create index if not exists tasks_assignees_idx
  on public.tasks using gin (assignee_ids);
create index if not exists tasks_parent_idx on public.tasks (parent_id);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid,
  author_name text,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

alter table public.task_comments enable row level security;

create index if not exists task_comments_task_idx
  on public.task_comments (task_id, created_at);
