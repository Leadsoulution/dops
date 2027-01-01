-- Suivi de livraison : deux reponses de plus, "+1 jour" et "+2 jours".
--
-- Comme "+3 jours" : le client veut toujours sa commande, mais plus
-- tard. La ligne se colore d'un jaune propre a chaque delai.
alter table leads drop constraint if exists leads_followup_interest_check;
alter table leads add constraint leads_followup_interest_check
  check (followup_interest is null
         or followup_interest in ('interesse', 'pas_interesse',
                                  'plus_1_jour', 'plus_2_jours', 'plus_3_jours'));
