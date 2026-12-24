-- Page Finance : le profit reel.
--
-- Trois tables neuves, rien d'autre : aucune ligne existante n'est
-- modifiee ni supprimee. Les anciennes tables `expenses` et
-- `capital_movements` restent telles quelles.
--
-- RLS est active sans aucune politique : seul le serveur, avec la cle
-- secrete, lit et ecrit ces tables, et il les reserve aux
-- administrateurs.

-- Une charge : son nom et ce qui la declenche (un lead, une commande
-- confirmee, livree ou retournee, ou un montant fixe par mois).
create table if not exists public.finance_charges (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) > 0),
  base text not null
    check (base in ('lead', 'confirmee', 'livree', 'retournee', 'fixe')),
  active boolean not null default true,
  ordre integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.finance_charges enable row level security;

-- Les montants d'une charge dans le temps. `depuis` vide : le montant
-- vaut pour tout l'historique.
create table if not exists public.finance_charge_montants (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid not null references public.finance_charges (id) on delete cascade,
  montant numeric(12, 2) not null check (montant >= 0),
  depuis date,
  created_at timestamptz not null default now()
);

alter table public.finance_charge_montants enable row level security;

create index if not exists finance_charge_montants_charge_idx
  on public.finance_charge_montants (charge_id);

-- Les depenses saisies : la publicite (Ad Spend), par jour ou par
-- semaine, et les autres frais. Le montant couvre les jours `debut` a
-- `fin` compris.
create table if not exists public.finance_depenses (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('pub', 'autre')),
  plateforme text
    check (plateforme is null
           or plateforme in ('meta', 'tiktok', 'snapchat', 'google', 'autre')),
  libelle text,
  montant numeric(12, 2) not null check (montant >= 0),
  debut date not null,
  fin date not null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (fin >= debut),
  check (type <> 'pub' or plateforme is not null),
  check (type <> 'autre' or length(trim(coalesce(libelle, ''))) > 0)
);

alter table public.finance_depenses enable row level security;

create index if not exists finance_depenses_jours_idx
  on public.finance_depenses (debut, fin);

-- Les quatre charges de depart, sans montant : elles s'affichent
-- "A renseigner" jusqu'a la premiere saisie.
insert into public.finance_charges (nom, base, ordre)
select v.nom, v.base, v.ordre
from (values
  ('Call Center', 'livree', 1),
  ('Shipping', 'livree', 2),
  ('Fulfillment', 'confirmee', 3),
  ('Product', 'livree', 4)
) as v (nom, base, ordre)
where not exists (select 1 from public.finance_charges);
