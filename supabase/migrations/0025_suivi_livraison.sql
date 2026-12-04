-- Suivi de livraison : la reponse du client quand un agent le rappelle
-- apres un echec de livraison (injoignable, retour, annulation).
--
-- Ces quatre colonnes vivent sur la commande, et non dans un journal,
-- parce que la liste doit les lire pour colorer chaque ligne : un
-- agent qui ouvre l'ecran doit voir d'un coup d'oeil quels clients ont
-- deja ete appeles, et par qui. C'est tout l'interet de la
-- fonctionnalite — un seul appel par client, pas un par agent.
--
-- followup_interest ne prend que deux valeurs, verifiees ici plutot
-- que seulement dans l'application : la base est aussi ecrite par des
-- scripts, et une troisieme valeur casserait la couleur sans prevenir.
alter table leads add column if not exists followup_interest text;
alter table leads add column if not exists followup_by text;
alter table leads add column if not exists followup_at timestamptz;
alter table leads add column if not exists followup_note text;

alter table leads drop constraint if exists leads_followup_interest_check;
alter table leads add constraint leads_followup_interest_check
  check (followup_interest is null
         or followup_interest in ('interesse', 'pas_interesse'));
