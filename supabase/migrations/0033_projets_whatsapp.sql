-- Le WhatsApp de chaque projet.
--
-- Chaque projet ecrit a ses clients depuis son propre numero. Un lien
-- ne peut pas choisir le numero qui envoie : il choisit l'application.
-- Sur Android, "whatsapp" ouvre WhatsApp et "business" ouvre WhatsApp
-- Business, chacune avec son numero. Le numero est garde pour
-- l'afficher a l'agente.
--
-- Migration additive.

alter table public.projects
  add column if not exists whatsapp_app text not null default 'whatsapp'
    check (whatsapp_app in ('whatsapp', 'business')),
  add column if not exists whatsapp_numero text;
