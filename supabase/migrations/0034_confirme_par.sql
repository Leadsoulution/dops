-- Qui a confirme chaque commande.
--
-- La colonne "Assigne" montrait l'agente a qui la commande revient ;
-- l'equipe veut y lire qui l'a reellement confirmee (Confirme ou
-- EXPIDER). Le geste est retrouve dans le journal pour les commandes
-- deja traitees, puis pose a chaque nouvelle confirmation.
--
-- Un compte robot (le robot WhatsApp "Agent Ai") confirme au nom de
-- l'agente de la commande : il ne se paie pas a sa place.
--
-- Migration additive.

alter table public.profiles add column if not exists robot boolean not null default false;
update public.profiles set robot = true where name = 'Agent Ai';

alter table public.leads add column if not exists confirmed_by text;

-- Le dernier passage a Confirme ou EXPIDER depuis un autre statut ;
-- le nom du compte tel qu'il s'appelle aujourd'hui (Mariam -> M.Ai).
update public.leads l
set confirmed_by = c.nom
from (
  select distinct on (e.lead_id) e.lead_id, coalesce(p.name, e.actor_name) as nom
  from public.lead_events e
  left join public.profiles p on p.id = e.actor_id
  where e.field = 'Statut de confirmation'
    and e.new_value in ('Confirme', 'EXPIDER')
    and coalesce(e.old_value, '') not in ('Confirme', 'EXPIDER')
    and e.actor_id is not null
  order by e.lead_id, e.created_at desc
) c
where c.lead_id = l.id and l.confirmed_by is null;
