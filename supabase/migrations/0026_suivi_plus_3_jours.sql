-- Suivi de livraison : troisieme reponse, "+3 jours".
--
-- Le client veut toujours sa commande, mais ne peut la recevoir que
-- dans trois jours ou plus. La ligne passe en jaune dans la liste.
alter table leads drop constraint if exists leads_followup_interest_check;
alter table leads add constraint leads_followup_interest_check
  check (followup_interest is null
         or followup_interest in ('interesse', 'pas_interesse', 'plus_3_jours'));
