"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Clock,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Check,
  CheckCircle2,
  Pencil,
  Phone,
  RotateCcw,
  Truck,
} from "lucide-react";
import type { FollowUpLead } from "@/lib/supabase/follow-up";
import {
  messageKeyFor,
  messageLabelFor,
  templateFor,
  whatsappAppChat,
  whatsappAppLink,
  whatsappLink,
  whatsappNumber,
} from "@/lib/whatsapp";
import { openWhatsapp } from "@/lib/open-outside";
import { markLabel } from "@/lib/follow-up";
import { copyProductPhoto } from "@/lib/product-photo";
import { whatsappDuProjet } from "@/lib/projets";
import { useWhatsappProjets } from "@/lib/use-whatsapp-projets";
import AnchoredMenu from "./AnchoredMenu";

/**
 * Les commandes qui attendent un geste.
 *
 * Deux files, deux metiers. Avant l'expedition, un client qu'on
 * n'arrive pas a joindre. Apres, un colis qui stagne chez le
 * transporteur et qui deviendra un retour si personne n'appelle.
 *
 * Les plus anciennes en tete : c'est le dossier de douze jours qu'il
 * faut traiter, pas celui d'hier.
 */

type Onglets = "confirmation" | "livraison" | "traite";
type Data = Record<Onglets, FollowUpLead[]>;

const nf = new Intl.NumberFormat("fr-FR");

export default function SuiviPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<Onglets>("confirmation");
  const [marquage, setMarquage] = useState<string | null>(null);
  /**
   * Les modeles de messages, comme dans la fiche d'appel.
   *
   * Tant qu'ils ne sont pas arrives, le bouton attend : partir sur les
   * modeles par defaut enverrait au client un texte que personne n'a
   * valide, alors qu'un modele enregistre existe peut-etre.
   */
  const [templates, setTemplates] = useState<{
    map: Record<string, string>;
    loaded: boolean;
  }>({ map: {}, loaded: false });

  async function load() {
    try {
      const body = await fetch("/api/follow-up").then((r) => r.json());
      if (body.error) setError(body.error);
      else {
        setData(body as Data);
        setError(null);
      }
    } catch {
      setError("Liste indisponible.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/follow-up")
      .then((r) => r.json())
      .then((body) => {
        if (cancelled) return;
        if (body.error) setError(body.error);
        else setData(body as Data);
      })
      .catch(() => {
        if (!cancelled) setError("Liste indisponible.");
      });

    fetch("/api/settings/whatsapp")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((body) => {
        if (!cancelled) {
          setTemplates({ map: body?.templates ?? {}, loaded: true });
        }
      })
      .catch(() => {
        // Reglages injoignables : on se rabat sur les modeles par
        // defaut plutot que de bloquer le bouton indefiniment.
        if (!cancelled) setTemplates({ map: {}, loaded: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Un cran de plus au compteur. Le serveur decide de la valeur : deux
   * agents sur la meme commande poseraient sinon le meme chiffre.
   */
  async function marquer(lead: FollowUpLead) {
    setMarquage(lead.id);
    setError(null);
    try {
      const res = await fetch("/api/follow-up", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Marquage refuse.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inattendue.");
    } finally {
      setMarquage(null);
    }
  }

  const liste = data?.[onglet] ?? [];
  const enRetard = liste.filter((l) => l.late).length;

  return (
    <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-h2 font-semibold text-gray-900">
          <CalendarClock className="h-5 w-5 text-gray-400" />
          Suivi
        </h1>
        <p className="text-[12.5px] text-gray-500">
          Les commandes qui attendent un appel, les plus anciennes d&apos;abord.
        </p>
      </div>

      {/* Les deux files, comme deux pastilles. */}
      {/*
        Les trois files se partagent la largeur, en parts egales.
        Laissees libres elles depassaient la fenetre d'un telephone, et
        passer a la ligne laissait une rangee a moitie vide sous une
        rangee pleine. Un tiers chacune tient partout et donne trois
        cibles franches au pouce.
      */}
      <div className="mb-4 grid grid-cols-3 gap-2">
        <Onglet
          actif={onglet === "confirmation"}
          onClick={() => setOnglet("confirmation")}
          icon={<Phone className="h-3.5 w-3.5" />}
          label="Confirmation"
          // Un tiers de telephone ne tient pas "Confirmation" en entier.
          labelCourt="Confirm."
          count={data?.confirmation.length}
        />
        <Onglet
          actif={onglet === "livraison"}
          onClick={() => setOnglet("livraison")}
          icon={<Truck className="h-3.5 w-3.5" />}
          label="Livraison"
          count={data?.livraison.length}
        />
        {/* Les dossiers marques, au repos pour vingt-quatre heures. */}
        <Onglet
          actif={onglet === "traite"}
          onClick={() => setOnglet("traite")}
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          label="Traite"
          count={data?.traite.length}
        />
      </div>

      {error && (
        <p className="mb-4 flex items-start gap-2 rounded-lg border-2 border-red-300 bg-red-50 px-3 py-2.5 text-[12.5px] font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      {!data && !error && (
        <p className="flex items-center gap-2 py-10 text-[13px] text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Lecture des dossiers...
        </p>
      )}

      {data && enRetard > 0 && (
        <p className="mb-3 flex items-center gap-2 text-[12.5px] text-red-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            <span className="font-semibold">{nf.format(enRetard)}</span> en
            retard sur {nf.format(liste.length)}.
          </span>
        </p>
      )}

      {data && liste.length === 0 && (
        <p className="rounded-xl border border-gray-200 bg-white py-16 text-center text-[13px] text-gray-400">
          {onglet === "traite"
            ? "Aucun dossier au repos."
            : "Rien a relancer dans cette file."}
        </p>
      )}

      <div className="space-y-3">
        {liste.map((lead) => (
          <Carte
            key={lead.id}
            lead={lead}
            repos={onglet === "traite"}
            busy={marquage === lead.id}
            onMarquer={() => void marquer(lead)}
            templates={templates}
          />
        ))}
      </div>
    </main>
  );
}

function Onglet({
  actif,
  onClick,
  icon,
  label,
  labelCourt,
  count,
}: {
  actif: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  /** Repli pour les petits ecrans, quand le nom entier ne tient pas. */
  labelCourt?: string;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center justify-center gap-1.5 rounded-full px-2 py-2.5 text-[12.5px] font-medium transition-colors sm:gap-2 sm:px-4 sm:text-[13px] ${
        actif
          ? "bg-blue-600 text-white"
          : "border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
      }`}
    >
      {icon}
      {labelCourt ? (
        <>
          <span className="sm:hidden">{labelCourt}</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        label
      )}
      <span
        className={`rounded-full px-1.5 py-0.5 text-[11.5px] font-semibold ${
          actif ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
        }`}
      >
        {count === undefined ? "-" : nf.format(count)}
      </span>
    </button>
  );
}

/**
 * La couleur d'un statut, pleine et sombre.
 *
 * Le mot seul ne suffit pas a trier du regard une liste de soixante
 * dossiers : "Reporte" et "Pas de reponse" n'appellent pas le meme
 * geste, et la couleur les separe avant la lecture.
 *
 * Le rapprochement se fait par mot-cle, pas par egalite : le
 * transporteur ecrit "Pas de reponse ( Suivi )" la ou la confirmation
 * ecrit "Pas de rep 3", et les deux disent la meme chose.
 */
const STATUT_COULEURS: [RegExp, string][] = [
  [/annul|refus/i, "bg-red-600"],
  [/report|postpon/i, "bg-orange-500"],
  [/injoign|unreach|voicemail/i, "bg-amber-600"],
  [/pas de rep|no.?answer|aucune r/i, "bg-slate-600"],
  [/whatsapp/i, "bg-emerald-600"],
  [/attente|waiting|rappel/i, "bg-blue-600"],
  [/retour|return/i, "bg-rose-700"],
];

function couleurStatut(statut: string): string {
  const trouve = STATUT_COULEURS.find(([motif]) => motif.test(statut));
  // Gris sombre par defaut : lisible, et ne pretend pas a un sens.
  return trouve ? trouve[1] : "bg-gray-700";
}

/**
 * Un dossier.
 *
 * Deux colonnes sur grand ecran : ce qu'il faut savoir a gauche, ce
 * qu'on peut faire a droite. Sur telephone elles s'empilent, les
 * actions en dernier — on lit avant d'agir.
 */
function Carte({
  lead,
  repos,
  busy,
  onMarquer,
  templates,
}: {
  lead: FollowUpLead;
  /** Vrai dans l'onglet Traite : le dossier attend son retour. */
  repos: boolean;
  busy: boolean;
  onMarquer: () => void;
  templates: { map: Record<string, string>; loaded: boolean };
}) {
  const tel = lead.phone?.trim();
  const livreurRef = useRef<HTMLButtonElement>(null);
  const [menuLivreur, setMenuLivreur] = useState(false);
  const [photo, setPhoto] = useState<"copie" | "absente" | null>(null);

  /*
   * Le message du client : le meme modele que dans Leads & Commandes.
   *
   * La cle se deduit des statuts bruts — statut de confirmation, ou
   * code du transporteur une fois le colis parti — exactement comme
   * dans la fiche d'appel. Deux ecrans qui ecriraient deux textes
   * differents pour la meme commande finiraient par se contredire
   * devant le client.
   */
  const messageKey = messageKeyFor({
    status: lead.confirmationStatus,
    deliveryStatusCode: lead.deliveryStatusCode,
  });
  const modele = templateFor(messageKey, templates.map);
  // Chaque projet ecrit a ses clients depuis son propre WhatsApp.
  const appProjet = whatsappDuProjet(lead.projetId, useWhatsappProjets());

  /**
   * La photo du produit part avec le message.
   *
   * Un lien wa.me ne transporte que du texte : l'image passe par le
   * presse-papier, d'ou un appui long la sort dans la conversation. La
   * conversation s'ouvre dans tous les cas — un presse-papier refuse ne
   * doit pas retenir l'agent devant un bouton qui ne fait rien.
   */
  async function whatsappClient() {
    if (!tel) return;
    setPhoto(null);
    try {
      await copyProductPhoto(lead.id);
      setPhoto("copie");
    } catch {
      setPhoto("absente");
    }
    openWhatsapp(
      whatsappAppLink(lead, modele, appProjet),
      whatsappLink(lead, modele)
    );
  }

  /** Ce qu'un livreur a besoin de lire : le colis, et pour qui. */
  const messageLivreur = [
    lead.trackingNumber ? `Colis ${lead.trackingNumber}` : "",
    [lead.client, lead.ville].filter(Boolean).join(" - "),
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <article className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      {/*
        Un trait en tete plutot qu'un cadre entier : il signale le
        retard sans cerner la carte de rouge, ce qui rendait une liste
        de soixante dossiers illisible.
      */}
      <div
        className={`h-1 w-full ${lead.late ? "bg-red-500" : "bg-gray-200"}`}
      />
      <div className="flex flex-col lg:flex-row">
        {/* --- Ce qu'il faut savoir --------------------------------- */}
        <div className="min-w-0 flex-1 p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold text-gray-900">
              {lead.client}
            </h2>
            {lead.late && (
              <span className="flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-[11.5px] font-medium text-red-700">
                <AlertTriangle className="h-3 w-3" />
                EN RETARD
              </span>
            )}
            {/*
              Le statut a droite, en gras et sombre : c'est ce qu'on
              cherche en parcourant la liste, et une pastille pale
              perdue entre le nom et la reference se lisait en dernier.
            */}
            {repos && (
              <span className="flex items-center gap-1 rounded-md bg-gray-100 px-2 py-0.5 text-[11.5px] font-medium text-gray-600">
                {lead.kind === "livraison" ? (
                  <Truck className="h-3 w-3" />
                ) : (
                  <Phone className="h-3 w-3" />
                )}
                {lead.kind === "livraison" ? "Livraison" : "Confirmation"}
              </span>
            )}
            <span className="ml-auto flex items-center gap-2">
              <span
                className={`rounded-md px-2.5 py-1 text-[12px] font-bold text-white ${couleurStatut(lead.status)}`}
              >
                {lead.status}
              </span>
              <span className="rounded-md border border-gray-200 px-2 py-0.5 font-mono text-[11.5px] text-gray-500">
                {lead.reference}
              </span>
            </span>
          </div>

          <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-gray-500">
            {tel && (
              <span className="flex items-center gap-1 font-mono">
                <Phone className="h-3 w-3 shrink-0" />
                {tel}
              </span>
            )}
            {lead.ville && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3 w-3 shrink-0" />
                {lead.ville}
              </span>
            )}
            {(lead.adresse || lead.quartier) && (
              <span className="min-w-0 truncate">
                {[lead.adresse, lead.quartier].filter(Boolean).join(", ")}
              </span>
            )}
          </p>

          <div className="mb-3 flex items-center gap-3 rounded-lg bg-gray-50 p-3">
            {lead.productImage ? (
              <Image
                src={lead.productImage}
                alt=""
                width={44}
                height={44}
                className="h-11 w-11 shrink-0 rounded-lg object-cover"
                unoptimized
              />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-200 text-[10px] font-medium text-gray-500">
                {lead.productLabel || <Package className="h-4 w-4" />}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-gray-800">
                {lead.productName || "Produit inconnu"}
              </p>
              <p className="text-[12px] text-gray-500">x{lead.itemCount}</p>
            </div>
            <p className="shrink-0 font-mono text-[14px] font-semibold text-gray-900">
              {lead.amount}
            </p>
          </div>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-gray-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 shrink-0" />
              Cree : {lead.date}
            </span>
            {lead.source && (
              <span className="flex items-center gap-1">
                <Globe className="h-3 w-3 shrink-0" />
                {lead.source}
              </span>
            )}
            {lead.trackingNumber && (
              <span className="font-mono">{lead.trackingNumber}</span>
            )}
          </p>

          {lead.note && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] italic text-amber-900">
              <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              &laquo;&nbsp;{lead.note}&nbsp;&raquo;
            </p>
          )}
        </div>

        {/* --- Ce qu'on peut faire ---------------------------------- */}
        <div className="shrink-0 border-t border-gray-100 bg-white p-4 lg:w-60 lg:border-l lg:border-t-0">
          <div
            className={`mb-3 rounded-lg px-3 py-2 text-[12px] ${
              lead.late ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-600"
            }`}
          >
            <p className="flex items-center gap-1.5 font-medium">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" />
              Derniere action
            </p>
            <p className="mt-0.5">
              {lead.daysWaiting === 0
                ? "aujourd'hui"
                : `il y a ${lead.daysWaiting} jour${lead.daysWaiting > 1 ? "s" : ""}`}
            </p>
          </div>

          {tel ? (
            <a
              href={`tel:${tel}`}
              className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-[13px] font-medium text-white hover:bg-blue-700"
            >
              <Phone className="h-4 w-4" />
              Appeler maintenant
            </a>
          ) : (
            <p className="mb-2 rounded-lg border border-gray-200 py-2 text-center text-[12px] text-gray-400">
              Pas de numero
            </p>
          )}

          {tel && (
            <>
              <button
                onClick={() => void whatsappClient()}
                disabled={!templates.loaded}
                title={modele}
                className="mb-1 flex w-full items-center justify-center gap-2 rounded-lg bg-[#25D366] py-2 text-[12.5px] font-medium text-white hover:bg-[#1eb855] disabled:opacity-60"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                {templates.loaded ? "WhatsApp" : "Lecture des messages..."}
              </button>
              {templates.loaded && (
                <p className="mb-1 truncate text-center text-[11px] text-gray-400">
                  {messageLabelFor(messageKey)}
                </p>
              )}
              {photo && (
                <p
                  className={`mb-2 text-center text-[11px] ${
                    photo === "copie" ? "text-emerald-700" : "text-amber-700"
                  }`}
                >
                  {photo === "copie"
                    ? "Photo copiee : appui long pour la coller."
                    : "Photo indisponible, le message part sans elle."}
                </p>
              )}
            </>
          )}

          <div className="flex gap-2">
            {lead.delivererPhone && (
              <>
                {/*
                  Deux gestes possibles vers le livreur, et pas le meme
                  selon l'heure : on l'appelle quand c'est urgent, on
                  lui ecrit quand il roule. Le bouton ouvrait l'appel
                  d'office, ce qui tranchait a la place de l'agent.
                */}
                <button
                  ref={livreurRef}
                  onClick={() => setMenuLivreur((v) => !v)}
                  title={lead.deliverer ?? "Livreur"}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
                >
                  <Truck className="h-3.5 w-3.5" />
                  Livreur
                </button>
                <AnchoredMenu
                  open={menuLivreur}
                  anchorRef={livreurRef}
                  onClose={() => setMenuLivreur(false)}
                  width={196}
                >
                  <p className="truncate px-3 pb-1 pt-1.5 text-[11px] font-semibold tracking-wide text-gray-400">
                    {lead.deliverer ?? "LIVREUR"}
                  </p>
                  <a
                    href={`tel:${lead.delivererPhone}`}
                    onClick={() => setMenuLivreur(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
                  >
                    <Phone className="h-3.5 w-3.5 text-blue-600" />
                    Appeler
                    <span className="ml-auto font-mono text-[11px] text-gray-400">
                      {lead.delivererPhone}
                    </span>
                  </a>
                  <button
                    onClick={() => {
                      setMenuLivreur(false);
                      openWhatsapp(
                        whatsappAppChat(lead.delivererPhone!, messageLivreur),
                        `https://wa.me/${whatsappNumber(lead.delivererPhone!)}?text=${encodeURIComponent(messageLivreur)}`
                      );
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" />
                    WhatsApp
                    {lead.trackingNumber && (
                      <span className="ml-auto font-mono text-[11px] text-gray-400">
                        {lead.trackingNumber}
                      </span>
                    )}
                  </button>
                </AnchoredMenu>
              </>
            )}
            <a
              href={`/?lead=${lead.id}`}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white py-2 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              Ouvrir
            </a>
          </div>

          {/*
            Le marquage. Au repos, le bouton laisse place a la raison
            de l'attente : appuyer une seconde fois le meme jour ferait
            sauter un tour au dossier sans qu'on l'ait rappele.
          */}
          {repos ? (
            <p className="mt-2 flex items-center justify-center gap-1.5 rounded-lg bg-white py-2 text-[12px] text-gray-500">
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Traite {lead.followUpCount} fois &mdash; revient demain
            </p>
          ) : (
            <button
              onClick={onMarquer}
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 py-2 text-[12.5px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {markLabel(lead.followUpCount)}
            </button>
          )}

          {lead.trackingNumber && (
            <p className="mt-2 flex items-center justify-center gap-1 text-[11.5px] text-gray-400">
              <RotateCcw className="h-3 w-3" />
              {lead.deliverer ?? "Livreur non attribue"}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
