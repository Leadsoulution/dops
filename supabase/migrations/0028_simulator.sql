-- La page Simulator est une nouvelle case a cocher dans les acces d'un
-- compte. Sans ceci, personne ne la verrait le jour de sa sortie : on
-- l'ouvre aux administrateurs, qui la donnent ensuite a qui ils veulent.
update public.profiles
  set page_access = array_append(coalesce(page_access, '{}'), 'simulator')
  where role = 'Admin'
    and not ('simulator' = any (coalesce(page_access, '{}')));
