-- Nombre exact de lignes par table du schema public.
--
-- Sert a comparer deux sauvegardes : si "leads" passe de 2299 a 12,
-- la sauvegarde de la veille est celle qu'il faut restaurer, pas la
-- derniere. Les comptes approximatifs de pg_stat_user_tables ne
-- suffisent pas pour ca, d'ou le vrai count(*) par table.
--
-- La base fait 26 Mo : la requete est instantanee.

select table_name || ' ' || (xpath('/row/n/text()', compte))[1]::text
from (
  select c.relname as table_name,
         query_to_xml(
           format('select count(*) as n from %I.%I', 'public', c.relname),
           false, true, ''
         ) as compte
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
) t
order by table_name;
