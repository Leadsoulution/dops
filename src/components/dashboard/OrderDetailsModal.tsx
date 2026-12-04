"use client";

import { useEffect, useState } from "react";
import { currentProfile } from "@/lib/session";
import Image from "next/image";
import {
  AlertCircle,
  Check,
  ClipboardList,
  Loader2,
  MapPin,
  Copy,
  ExternalLink,
  MessageCircle,
  Pencil,
  Phone,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import type { LeadEvent } from "@/lib/supabase/lead-events";

/** "14 sept. 2026, 16:36", a l'heure du Maroc. */
function formatEventDate(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Casablanca",
  }).format(d);
}
import {
  deliveryStatusStyles,
  paymentStatusStyle,
  type Lead,
  type LeadStatus,
} from "./leads-data";
import { displayAmount } from "@/lib/amount";
import { orderLines } from "@/lib/order-lines";
import { whatsappAppChat, whatsappNumber } from "@/lib/whatsapp";
import { openWhatsapp } from "@/lib/open-outside";
import { trackingUrl } from "@/lib/forcelog/tracking-steps";
import CallOutcomePanel from "./CallOutcomePanel";
import DeliveryFollowUpPanel from "./DeliveryFollowUpPanel";
import type { ReponseSuivi } from "@/lib/suivi-livraison";

const tabs = [
  "Historique des statuts",
  "Historique des modifications",
  "Tracking & attribution",
  "Historique client",
] as const;

export default function OrderDetailsModal({
  lead,
  onClose,
  onEdit,
  onStatusChange,
  onNoteChange,
  onFollowUpChange,
  onFollowUpNoteChange,
  onDelete,
}: {
  lead: Lead;
  onClose: () => void;
  onEdit: () => void;
  onStatusChange: (status: LeadStatus) => Promise<void> | void;
  onNoteChange?: (note: string) => Promise<void> | void;
  /**
   * Suivi de livraison. Absentes, le panneau s'affiche en lecture
   * seule plutot que de disparaitre : savoir qui a deja appele
   * reste utile meme sans le droit de repondre.
   */
  onFollowUpChange?: (reponse: ReponseSuivi | null) => Promise<void> | void;
  onFollowUpNoteChange?: (note: string) => Promise<void> | void;
  /** Absente pour qui n'a pas le droit de supprimer. */
  onDelete?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>(tabs[0]);
  const [lienCopie, setLienCopie] = useState(false);

  /*
   * Les articles de la commande, un par un.
   *
   * "2 x 300 MAD" se lisait comme six cents dirhams alors que la
   * commande en vaut trois cents : le compte d'articles n'est pas une
   * quantite d'un seul produit des que la commande en contient
   * plusieurs. Chaque article a donc sa ligne, et le total n'est annonce
   * qu'une fois.
   */
  const lignes = orderLines(lead);

  function copierLien(url: string) {
    void navigator.clipboard.writeText(url).then(() => {
      setLienCopie(true);
      setTimeout(() => setLienCopie(false), 2000);
    });
  }
  // L'etat retient pour quelle commande il a ete charge : le chargement
  // se deduit de cette comparaison, plutot que d'un drapeau pose
  // synchroniquement dans l'effet.
  const [loaded, setLoaded] = useState<{
    leadId: string;
    events: LeadEvent[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/leads/${lead.id}/events`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setLoaded({
          leadId: lead.id,
          events: Array.isArray(data.events) ? data.events : [],
        });
      })
      .catch(() => {
        // Historique indisponible : la fiche reste utilisable, et
        // l'onglet annonce simplement qu'il n'y a rien a montrer.
        if (!cancelled) setLoaded({ leadId: lead.id, events: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [lead.id]);

  /*
   * Qui regarde. Le nom d'une campagne dit a qui sait lire ce qu'elle
   * coute : il reste entre administrateurs. Le serveur protege deja la
   * section Advertising, c'est ici la meme regle.
   */
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    currentProfile().then((profile) => {
      if (!cancelled && profile) setIsAdmin(profile.role === "Admin");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const eventsLoading = loaded?.leadId !== lead.id;
  const events = loaded?.leadId === lead.id ? loaded.events : [];

  // L'onglet des statuts ne montre que les changements de statut ; celui
  // des modifications montre tout le reste. Deux questions differentes.
  const visibleEvents =
    activeTab === "Historique des statuts"
      ? events.filter(
          (e) => e.field === "Statut de confirmation" || e.field === "Creation"
        )
      : events.filter((e) => e.field !== "Statut de confirmation");

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 sm:px-4 sm:py-10">
      <div className="flex h-full w-full flex-col bg-white shadow-2xl sm:h-auto sm:max-w-lg sm:rounded-xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <ClipboardList className="mt-0.5 h-4 w-4 text-gray-700" />
            <div>
              <h2 className="text-h2 font-semibold text-gray-900">
                Details de la commande
              </h2>
              <p className="mt-0.5 max-w-sm text-[12.5px] text-gray-500">
                Vue operationnelle avec historique, attribution et contexte de
                la commande.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:max-h-[70vh] sm:flex-none">
          <div className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2.5">
            <div className="flex items-center gap-3">
              {lead.productImage ? (
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                  <Image
                    src={lead.productImage}
                    alt={lead.productName}
                    fill
                    sizes="80px"
                    className="object-cover"
                    unoptimized
                  />
                </div>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[11px] font-medium text-gray-400">
                  {lead.productLabel}
                </div>
              )}
              <div className="min-w-0">
                {lignes.length > 1 ? (
                  <>
                    <ul className="space-y-0.5">
                      {lignes.map((ligne, i) => (
                        <li
                          key={`${ligne.ref ?? ligne.name}-${i}`}
                          className="truncate text-[13px] font-medium text-gray-800"
                        >
                          {ligne.name}
                          {ligne.qty > 1 && (
                            <span className="ml-1.5 font-mono text-[12px] text-gray-400">
                              x{ligne.qty}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-0.5 text-[12px] text-gray-500">
                      {lignes.length} produits &middot; total{" "}
                      <span className="font-mono">
                        {displayAmount(lead.amount)}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[13px] font-medium text-gray-800">
                      {lead.productName}
                    </p>
                    <p className="text-[12px] text-gray-500">
                      <span className="font-mono">
                        {lead.itemCount ?? 1} x {displayAmount(lead.amount)}
                      </span>
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              {/*
                La campagne au-dessus du prix : c'est ce qui a paye ce
                client. Reserve aux administrateurs — l'equipe d'appel
                n'a pas a savoir combien coute un nom.
              */}
              {isAdmin && (lead.campaignName || lead.adName) && (
                <p className="mb-0.5 max-w-[160px] text-[11px] leading-tight">
                  <span
                    className="block truncate font-semibold text-gray-700"
                    title={lead.campaignName}
                  >
                    {lead.campaignName}
                  </span>
                  {lead.adName && lead.adName !== lead.campaignName && (
                    <span
                      className="block truncate text-gray-400"
                      title={lead.adName}
                    >
                      {lead.adName}
                    </span>
                  )}
                </p>
              )}
              <p className="font-mono text-[14px] font-semibold text-gray-900">
                {displayAmount(lead.amount)}
              </p>
            </div>
          </div>

          <CallOutcomePanel
            lead={lead}
            onStatusChange={onStatusChange}
            onNoteChange={onNoteChange}
          />

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-violet-700">
              <MapPin className="h-3 w-3" />
              ADRESSE
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border-2 border-violet-400 px-3 py-2.5 text-[12.5px]">
              <div>
                <p className="text-gray-400">Quartier</p>
                <p className="text-gray-700">{lead.quartier ?? "—"}</p>
              </div>
              <div>
                <p className="text-gray-400">Ville</p>
                <p className="text-gray-700">{lead.ville ?? "—"}</p>
              </div>
              <div className="col-span-2">
                <p className="text-gray-400">Adresse</p>
                <p className="text-gray-700">{lead.adresse ?? "—"}</p>
              </div>
            </div>
          </div>

          {/*
            Les quatre colonnes de livraison du tableau. Sur telephone la
            liste n'en montre aucune, faute de largeur : la fiche est le
            seul endroit ou les lire.
          */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-blue-700">
              <Truck className="h-3 w-3" />
              LIVRAISON
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-lg border-2 border-blue-400 px-3 py-2.5 text-[12.5px]">
              <div className="col-span-2">
                <p className="text-gray-400">Code suivi</p>
                {lead.trackingNumber ? (
                  <p className="font-mono font-medium text-gray-800">
                    {lead.trackingNumber}
                  </p>
                ) : lead.trackingError ? (
                  <p className="mt-0.5 flex items-start gap-1 font-medium text-red-600">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {lead.trackingError}
                  </p>
                ) : (
                  <p className="text-gray-300">&mdash;</p>
                )}
              </div>
              {lead.trackingNumber && (
                <div className="col-span-2">
                  <p className="text-gray-400">Lien de suivi client</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <a
                      href={trackingUrl(lead.trackingNumber)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate font-mono text-[12px] text-blue-600 hover:underline"
                    >
                      {trackingUrl(lead.trackingNumber)}
                    </a>
                    <button
                      onClick={() => copierLien(trackingUrl(lead.trackingNumber!))}
                      className="flex shrink-0 items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-[11.5px] text-gray-600 hover:bg-gray-50"
                    >
                      {lienCopie ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {lienCopie ? "Copie" : "Copier"}
                    </button>
                    <a
                      href={trackingUrl(lead.trackingNumber)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex shrink-0 items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-[11.5px] text-gray-600 hover:bg-gray-50"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Ouvrir
                    </a>
                  </div>
                </div>
              )}

              <div>
                <p className="mb-1 text-gray-400">Statut livraison</p>
                {lead.deliveryStatus ? (
                  <span
                    className={`inline-block rounded-md px-2 py-1 text-[12px] font-medium ${
                      deliveryStatusStyles[lead.deliveryStatusCode ?? ""] ??
                      "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {lead.deliveryStatus}
                  </span>
                ) : (
                  <p className="text-gray-300">&mdash;</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-gray-400">Statut paiement</p>
                {lead.paymentStatus ? (
                  <span
                    className={`inline-block rounded-md px-2 py-1 text-[12px] font-medium ${paymentStatusStyle(
                      lead.paymentStatus
                    )}`}
                  >
                    {lead.paymentStatus}
                  </span>
                ) : (
                  <p className="text-gray-300">&mdash;</p>
                )}
              </div>
              <div className="col-span-2">
                <p className="text-gray-400">Date de livraison</p>
                {lead.deliveryDate ? (
                  <p className="font-mono text-gray-700">{lead.deliveryDate}</p>
                ) : (
                  <p className="text-gray-300">&mdash;</p>
                )}
              </div>

              {/*
                Le livreur.

                On le cherche pour le joindre, jamais pour lire son nom :
                les deux boutons passent donc avant le numero, et le
                numero reste affiche pour qui doit le recopier ailleurs.

                ForceLog n'attribue personne avant le ramassage : la case
                dit pourquoi elle est vide plutot que d'afficher un tiret
                qu'on prendrait pour une panne.
              */}
              <div className="col-span-2 border-t border-blue-200 pt-2.5">
                <p className="mb-1 text-gray-400">Livreur</p>
                {lead.deliverer || lead.delivererPhone ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-800">
                      {lead.deliverer ?? "Livreur"}
                    </span>
                    {lead.delivererPhone && (
                      <>
                        <a
                          href={`https://wa.me/${whatsappNumber(lead.delivererPhone)}`}
                          onClick={(e) => {
                            e.preventDefault();
                            openWhatsapp(
                              whatsappAppChat(lead.delivererPhone!),
                              `https://wa.me/${whatsappNumber(lead.delivererPhone!)}`
                            );
                          }}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#1eb855]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                        <a
                          href={`tel:${lead.delivererPhone.replace(/\s/g, "")}`}
                          className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Appeler
                        </a>
                        <span className="font-mono text-[12px] text-gray-500">
                          {lead.delivererPhone}
                        </span>
                      </>
                    )}
                  </div>
                ) : lead.trackingNumber ? (
                  <p className="text-[12px] text-gray-400">
                    Pas encore attribue par le transporteur.
                  </p>
                ) : (
                  <p className="text-gray-300">&mdash;</p>
                )}
              </div>
            </div>
          </div>

          <DeliveryFollowUpPanel
            lead={lead}
            onFollowUpChange={onFollowUpChange}
            onFollowUpNoteChange={onFollowUpNoteChange}
          />

          <div>
            <div className="grid grid-cols-2 gap-2 border-b border-gray-100 pb-2 sm:flex sm:items-center sm:gap-4 sm:gap-y-0 sm:pb-0">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`truncate rounded-md px-2 py-1.5 text-left text-[12px] font-medium transition-colors sm:rounded-none sm:border-b-2 sm:px-0 sm:py-0 sm:pb-2 sm:text-center ${
                    activeTab === tab
                      ? "bg-gray-100 text-gray-900 sm:bg-transparent sm:border-gray-900"
                      : "text-gray-400 hover:bg-gray-50 hover:text-gray-600 sm:border-transparent sm:hover:bg-transparent"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <div className="pt-3">
              {(activeTab === "Historique des statuts" ||
                activeTab === "Historique des modifications") && (
                <div>
                  {eventsLoading ? (
                    <p className="flex items-center gap-2 text-[12.5px] text-gray-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Lecture de l&apos;historique...
                    </p>
                  ) : visibleEvents.length === 0 ? (
                    <p className="text-[12.5px] text-gray-400">
                      {activeTab === "Historique des statuts"
                        ? "Aucun changement de statut enregistre."
                        : "Aucune modification enregistree pour cette commande."}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {visibleEvents.map((event) => (
                        <div key={event.id} className="flex gap-2.5">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-medium text-gray-700">
                              {event.field} &mdash; Par {event.actorName}
                            </p>
                            <p className="font-mono text-[11.5px] text-gray-400">
                              {formatEventDate(event.createdAt)}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-gray-500">
                              {event.oldValue
                                ? `${event.oldValue} vers ${event.newValue ?? "(vide)"}`
                                : (event.newValue ?? "")}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "Tracking & attribution" && (
                <div className="space-y-1.5 text-[12.5px] text-gray-600">
                  <p>
                    Source : <span className="font-medium">{lead.source}</span>
                  </p>
                  <p>
                    Assigne a :{" "}
                    <span className="font-medium">
                      {lead.assignedTo || "Personne"}
                    </span>
                  </p>
                  <p>
                    Derniere modification :{" "}
                    <span className="font-medium">
                      {lead.lastModifiedBy ?? "Aucune"}
                    </span>
                  </p>
                  <p>
                    Expedition :{" "}
                    <span className="font-medium">{lead.shipping}</span>
                  </p>
                </div>
              )}

              {activeTab === "Historique client" && (
                <div className="flex items-start gap-2 text-[12.5px] text-gray-400">
                  <User className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <p>
                    Aucune commande precedente n&apos;utilise ce telephone.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-gray-100 px-5 py-4 sm:flex-row sm:justify-end">
          {onDelete && (
            <button
              onClick={onDelete}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-[13px] font-medium text-red-600 hover:bg-red-50 sm:mr-auto sm:w-auto"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer la commande
            </button>
          )}
          <button
            onClick={onClose}
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 sm:w-auto"
          >
            Annuler
          </button>
          <button
            onClick={onEdit}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-blue-700 sm:w-auto"
          >
            <Pencil className="h-3.5 w-3.5" />
            Modifier les details
          </button>
        </div>
      </div>
    </div>
  );
}
