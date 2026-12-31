"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShoppingCart,
  Download,
  Upload,
  Plus,
  Search,
  Headset,
  SlidersHorizontal,
  Calendar,
  Truck,
  User,
  Tag,
  Megaphone,
  Building2,
  Package,
  Wallet,
  Inbox,
  Eye,
  Copy,
  UserPlus,
  RefreshCw,
  X,
  MapPin,
  Flag,
  Sparkles,
  CheckCircle2,
  PhoneCall,
  PhoneOff,
  PhoneMissed,
  CalendarClock,
  CalendarX,
  Clock,
  MessageCircle,
  FlaskConical,
  XCircle,
  ShoppingBag,
  Watch,
  Wind,
  Droplet,
  BatteryCharging,
  Loader2,
  AlertCircle,
  ChevronDown,
  FolderKanban,
} from "lucide-react";
import type { ComponentType } from "react";
import ProjetBadge from "./ProjetBadge";
import Image from "next/image";
import {
  tabs,
  matchesTab,
  dateRanges,
  parseLeadDate,
  splitLeadDate,
  sourceBadgeStyles,
  assigneeName,
  statusBadgeStyles,
  deliveryStatusStyles,
  paymentStatusStyle,
  type Lead,
  type LeadStatus,
} from "./leads-data";
import { carrierInfo, carrierOfLead } from "@/lib/carriers/registry";
import { displayAmount } from "@/lib/amount";
import { clientFlags } from "@/lib/client-history";
import {
  moroccoDate,
  moroccoDateShift,
  moroccoDayEnd,
  moroccoDayStart,
  moroccoMonthStart,
} from "@/lib/morocco-day";
import { PlatformLogo, SourceLogo, platformLabel } from "./PlatformLogo";
import { currentProfile } from "@/lib/session";
import { voitLesProjets } from "@/lib/projets";
import PhoneWithCopy from "./PhoneWithCopy";
import RowActionsMenu from "./RowActionsMenu";
import CreateCommandeModal, { generateReference } from "./CreateCommandeModal";
import OrderDetailsModal from "./OrderDetailsModal";
import { aBesoinDeSuivi, fondSuivi } from "@/lib/suivi-livraison";
import EditOrderModal from "./EditOrderModal";
import ChangeStatusModal from "./ChangeStatusModal";
import AssignModal from "./AssignModal";
import SelectDropdown from "./SelectDropdown";
import ConfirmDialog from "./ConfirmDialog";
import DateRangeCalendar from "./DateRangeCalendar";

/**
 * Le transporteur d'une commande, tel qu'il s'affiche.
 *
 * Il se lit sur la commande, jamais sur une constante : depuis que
 * Speedaf en prend une part, afficher "ForceLog" partout enverrait
 * chercher un colis chez qui ne l'a jamais eu. Une commande sans
 * transporteur ni numero de suivi n'est partie chez personne : elle
 * n'affiche rien plutot qu'un nom devine.
 */
function carrierLabel(lead: Lead): string | undefined {
  if (!lead.trackingNumber && !lead.carrier) return undefined;
  return carrierInfo(carrierOfLead(lead.carrier)).name;
}

function CarrierBadge({ lead, compact }: { lead: Lead; compact?: boolean }) {
  if (!carrierLabel(lead)) {
    return compact ? (
      <span />
    ) : (
      <span className="text-[12px] text-gray-300">&mdash;</span>
    );
  }
  const { name, logo } = carrierInfo(carrierOfLead(lead.carrier));
  return (
    <span
      className={`flex w-fit items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 font-medium ${logo.bg} ${logo.fg} ${compact ? "text-[11.5px]" : "text-[12px]"}`}
    >
      <Truck className="h-3 w-3" />
      {name}
    </span>
  );
}

/**
 * Commandes affichees d'un coup.
 *
 * Vingt-cinq lignes tiennent a l'ecran et se dessinent sans attendre.
 * Le tableau donne les pages suivantes par ses fleches ; sur telephone,
 * elles se chargent en atteignant la derniere carte, ou personne n'a
 * envie de viser une fleche.
 */
const PAGE_SIZE = 25;

/**
 * Icone d'un statut. Une fonction plutot qu'une table : les paliers
 * numerotes ("Pas de rep 3") partagent l'icone de leur famille, et une
 * table les repeterait cinq fois chacun.
 */
function statusIcon(status: LeadStatus): ComponentType<{ className?: string }> {
  if (status.startsWith("Pas de rep")) return PhoneOff;
  if (status.startsWith("Injoignable")) return PhoneMissed;
  switch (status) {
    case "Nouveau":
      return Sparkles;
    case "Confirme":
      return CheckCircle2;
    case "Rappel":
      return PhoneCall;
    case "Reportee":
      return CalendarClock;
    case "En attente":
      return Clock;
    case "Whatsapp":
      return MessageCircle;
    case "Annulee":
    case "Non commandee":
      return XCircle;
    case "Faux numero":
      return Flag;
    case "Expiree":
      return CalendarX;
    case "En double":
      return Copy;
    case "EXPIDER":
      return Truck;
    case "TESTE":
      return FlaskConical;
    default:
      return Sparkles;
  }
}

function productIcon(productName: string): ComponentType<{ className?: string }> {
  const name = productName.toLowerCase();
  if (name.includes("montre") || name.includes("watch")) return Watch;
  if (name.includes("diffuseur")) return Wind;
  if (name.includes("serum")) return Droplet;
  if (name.includes("powerbank")) return BatteryCharging;
  return ShoppingBag;
}

type ModalState =
  | { type: "create" }
  | { type: "details"; lead: Lead }
  /** `fromDetails` : ouverte depuis la fiche, elle y revient une fois enregistree. */
  | { type: "edit"; lead: Lead; fromDetails?: boolean }
  | { type: "status"; leadIds: string[] }
  | { type: "assign"; leadIds: string[] }
  | null;

/**
 * L'anteriorite du client, en un point de couleur.
 *
 * Avant le nom, parce que c'est ce qu'on veut savoir avant de lire le
 * nom. Des qu'une autre commande existe au meme numero, un point
 * s'affiche, quel que soit son statut : un client deja rappele en vain
 * et dont la commande a fini annulee passait auparavant pour un
 * inconnu, ce qui etait exactement l'inverse de ce qu'il fallait
 * montrer.
 *
 * Rien ne s'affiche pour une premiere commande : une place vide dit
 * "client inconnu", ce qui n'est pas la meme chose que "rien a
 * signaler".
 *
 * L'infobulle porte le sens : une couleur seule ne se lit pas, et un
 * agent daltonien ne verrait que cinq points gris.
 */
const DOTS = {
  failed: { color: "bg-red-500", title: "Deja une commande non livree" },
  delivered: { color: "bg-emerald-500", title: "Deja une commande livree" },
  rejected: {
    color: "bg-orange-400",
    title: "Deja une commande annulee, faux numero, non commandee ou en double",
  },
  pending: { color: "bg-amber-300", title: "Deja une commande a confirmer" },
  inTransit: {
    color: "bg-sky-400",
    title: "Deja une commande confirmee, encore en route",
  },
} as const;

function ClientDot({ flag }: { flag?: keyof typeof DOTS }) {
  if (!flag) return null;
  const dot = DOTS[flag];
  return (
    <span
      title={dot.title}
      aria-label={dot.title}
      className={`h-2 w-2 shrink-0 rounded-full ${dot.color}`}
    />
  );
}

/**
 * La date d'une commande, sur deux lignes.
 *
 * Le jour d'abord, l'heure en dessous et en retrait. Sur une colonne
 * ou l'on cherche un jour, l'heure collee derriere une virgule
 * allongeait la ligne et se lisait avant ce qu'on cherchait.
 *
 * Le format enregistre ne change pas : c'est lui que relisent les
 * filtres de periode, et le couper en base aurait casse le tri.
 */
function LeadDate({ date }: { date: string }) {
  const { day, time } = splitLeadDate(date);
  return (
    <>
      <span className="block">{day}</span>
      {time && <span className="block pl-4 text-[11.5px] text-gray-400">{time}</span>}
    </>
  );
}

/** L'entree du filtre pour une origine que personne n'a renseignee. */
const SANS_PLATEFORME = "Sans plateforme";

/** L'entree du filtre pour une commande qu'aucune campagne n'explique. */
const SANS_CAMPAGNE = "Sans campagne";

export default function LeadsCommandesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [leadsState, setLeadsState] = useState<Lead[]>([]);
  /*
   * L'etat courant, lisible depuis le minuteur.
   *
   * Le rafraichissement est installe une seule fois ; sans cette
   * reference il comparerait toujours la liste du premier rendu, et
   * redemanderait tout a chaque tour.
   */
  const leadsRef = useRef<Lead[]>([]);
  useEffect(() => {
    leadsRef.current = leadsState;
  }, [leadsState]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("Tous");
  const [activeRange, setActiveRange] = useState("Maximum");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [customRange, setCustomRange] = useState<{ start: Date; end: Date } | null>(
    null
  );
  const [filtersResetKey, setFiltersResetKey] = useState(0);
  const [filters, setFilters] = useState({
    projets: [] as string[],
    produits: [] as string[],
    sources: [] as string[],
    platform: [] as string[],
    campagne: [] as string[],
    agents: [] as string[],
    confirmation: [] as string[],
    livraison: [] as string[],
    transporteur: [] as string[],
    paiement: [] as string[],
  });
  /*
   * Le raccourci "A suivre". Il vit hors de `filters` parce que celui-ci
   * ne contient que des listes de valeurs, et que son compteur
   * additionne leurs longueurs : un booleen y rendrait NaN.
   */
  const [aSuivre, setASuivre] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sendingToForceLog, setSendingToForceLog] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<ModalState>(null);
  const [confirmDelete, setConfirmDelete] = useState<Lead | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<Lead | null>(null);
  const [confirmDuplicate, setConfirmDuplicate] = useState<Lead | null>(null);
  const [confirmRenvoi, setConfirmRenvoi] = useState<string[] | null>(null);
  const [renvoi, setRenvoi] = useState(false);
  /** Resultat d'un renvoi : ce qui est reparti, ce qui ne pouvait pas. */
  const [notice, setNotice] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  // Le projet d'une commande ne se montre pas aux agentes.
  const [voitProjets, setVoitProjets] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /**
   * Commandes affichees. La liste s'allonge plutot que de se paginer :
   * un bouton "Voir plus" sur ordinateur, le defilement sur telephone.
   */
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const mobileSentinel = useRef<HTMLDivElement>(null);

  // L'id d'une eventuelle arrivee depuis la recherche globale (?lead=<id>),
  // capture une seule fois : `searchParams` change d'identite a chaque
  // rendu et relancerait le chargement en boucle s'il etait une dependance.
  const deepLinkLeadId = useRef(searchParams.get("lead"));

  // Charge les commandes depuis la base, au montage uniquement.
  useEffect(() => {
    let cancelled = false;

    // Une seule requete au chargement : celle qui ramene les commandes.
    //
    // L'import de la boutique et la synchronisation du transporteur
    // partaient d'ici en meme temps. Ils interrogent des serveurs
    // distants, prennent plusieurs secondes, et monopolisaient le
    // serveur pendant que la requete utile attendait son tour : mesuree
    // a 0,7 s seule, elle montait a 7,7 s en leur compagnie.
    //
    // `OrderWatcher`, dans l'en-tete, s'en charge deja et les rejoue
    // regulierement. Les faire ici aussi ne les rendait pas plus frais,
    // seulement plus couteux.
    loadLeads();

    function loadLeads() {
    // Une reponse perdue laissait la roue tourner pour toujours : au bout
    // d'une minute on renonce, et l'erreur dit quoi faire.
    fetch("/api/leads", { signal: AbortSignal.timeout(60_000) })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.error) {
          setLoadError(data.error);
        } else {
          const loaded: Lead[] = data.leads ?? [];
          setLeadsState(loaded);
          const lead = deepLinkLeadId.current
            ? loaded.find((l) => l.id === deepLinkLeadId.current)
            : undefined;
          if (lead) setModal({ type: "details", lead });

        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(
            "Le serveur ne repond pas. Rechargez la page dans une minute."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Qui est connecte : seul un administrateur voit les suppressions.
  // Le serveur refuse de toute facon la requete aux autres.
  useEffect(() => {
    let cancelled = false;
    currentProfile().then((profile) => {
      if (!cancelled && profile) {
        setIsAdmin(profile.role === "Admin");
        setVoitProjets(voitLesProjets(profile));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Rafraichissement periodique.
   *
   * Une commande arrivee de la boutique, ou un statut change par un
   * collegue, doit apparaitre sans qu'on recharge la page. On regarde
   * donc toutes les vingt secondes -- une lecture, pas une
   * synchronisation : c'est la surveillance de l'en-tete qui interroge
   * la boutique et le transporteur, plus lentement.
   *
   * Ce qu'on relit est un apercu : six colonnes au lieu de quarante.
   * La liste entiere n'est redemandee que lorsque cet apercu differe
   * de ce qui est affiche. Relire deux mille commandes completes trois
   * fois par minute pour constater que rien n'avait bouge a coute au
   * projet son quota de trafic, et l'application s'est retrouvee
   * coupee.
   *
   * Rien ne tourne quand l'onglet est en arriere-plan : personne ne
   * regarde, et le telephone a mieux a faire.
   */
  useEffect(() => {
    let cancelled = false;

    const timer = setInterval(() => {
      if (document.hidden) return;
      fetch("/api/leads/apercu")
        .then((res) => res.json())
        .then(async (data) => {
          if (cancelled || !data.apercus) return;
          const apercus = data.apercus as {
            id: string;
            status: string;
            deliveryStatus?: string;
            paymentStatus?: string;
            trackingNumber?: string;
            assignedTo: string;
          }[];

          // La comparaison porte sur les memes champs qu'avant, rang
          // par rang : l'apercu arrive dans l'ordre de la liste.
          const identique =
            leadsRef.current.length === apercus.length &&
            leadsRef.current.every((lead, i) => {
              const a = apercus[i];
              return (
                a &&
                a.id === lead.id &&
                a.status === lead.status &&
                a.deliveryStatus === lead.deliveryStatus &&
                a.paymentStatus === lead.paymentStatus &&
                a.trackingNumber === lead.trackingNumber &&
                a.assignedTo === lead.assignedTo
              );
            });
          if (identique) return;

          const complet = await fetch("/api/leads").then((r) => r.json());
          if (cancelled || !complet.leads) return;
          setLeadsState(complet.leads as Lead[]);
        })
        .catch(() => {
          /* Reseau coupe : on reessaiera au prochain tour. */
        });
    }, 20000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (searchParams.get("lead")) {
      router.replace("/");
    }
  }, [searchParams, router]);

  /*
   * Bornes de la periode choisie, a l'heure du Maroc.
   *
   * Elles se calculaient sur l'horloge du poste : un navigateur regle
   * sur Paris ouvrait sa journee une heure avant Casablanca, et
   * "Aujourd'hui" ramassait la derniere heure de la veille.
   */
  function rangeBounds(): { from: Date | null; to: Date | null } {
    const today = moroccoDate();
    const plage = (premier: string, dernier: string) => ({
      from: moroccoDayStart(premier),
      to: moroccoDayEnd(dernier),
    });

    switch (activeRange) {
      case "Aujourd'hui":
        return plage(today, today);
      case "Hier": {
        const hier = moroccoDateShift(today, -1);
        return plage(hier, hier);
      }
      case "7 derniers jours":
        // Aujourd'hui compris, donc six jours en arriere.
        return plage(moroccoDateShift(today, -6), today);
      case "Ce mois-ci":
        return plage(moroccoMonthStart(today), today);
      case "Personnalisee":
        return customRange
          ? plage(
              moroccoDate(customRange.start),
              moroccoDate(customRange.end)
            )
          : { from: null, to: null };
      // "Maximum" couvre tout l'historique.
      default:
        return { from: null, to: null };
    }
  }

  const { from: rangeFrom, to: rangeTo } = rangeBounds();

  // "3 - 12 sept." tant que les deux dates sont dans le meme mois.
  const customRangeLabel = customRange
    ? `${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(
        customRange.start
      )} - ${new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "short",
      }).format(customRange.end)}`
    : null;

  function matchesRange(lead: Lead) {
    if (!rangeFrom && !rangeTo) return true;
    const date = parseLeadDate(lead.date);
    // Une date illisible ne doit pas faire disparaitre la commande.
    if (!date) return true;
    if (rangeFrom && date < rangeFrom) return false;
    if (rangeTo && date > rangeTo) return false;
    return true;
  }

  // La periode s'applique avant les onglets : leurs compteurs annoncent
  // ce que l'onglet contient reellement pour la periode affichee.
  const rangedLeads = leadsState.filter(matchesRange);

  const dynamicTabs = tabs.map((tab) => ({
    ...tab,
    count: rangedLeads.filter((lead) => matchesTab(tab, lead.status)).length,
  }));
  const activeTabDef = dynamicTabs.find((t) => t.label === activeTab) ?? dynamicTabs[0];
  const filteredLeads = rangedLeads.filter((lead) =>
    matchesTab(activeTabDef, lead.status)
  );

  // Les options proposees sont celles reellement presentes dans les
  // commandes chargees : inutile de proposer un filtre qui ne renverrait
  // jamais rien, et les statuts transporteur evoluent de leur cote.
  const uniqueValues = (pick: (lead: Lead) => string | undefined) =>
    [...new Set(rangedLeads.map(pick).filter((v): v is string => Boolean(v)))].sort();

  /*
   * Les valeurs proposees par les filtres dependent des commandes de
   * la periode, pas des filtres eux-memes : les recalculer a chaque
   * clic parcourait huit fois la liste pour rien.
   */
  const filterOptions = useMemo(
    () => ({
    produits: uniqueValues((l) => l.productName),
    sources: uniqueValues((l) => l.source),
    /*
     * Les plateformes presentes, plus "Sans plateforme". Sans cette
     * derniere entree, les commandes dont l'origine est inconnue —
     * l'immense majorite pour l'instant — ne pourraient pas etre
     * isolees, et le filtre ne servirait qu'a les cacher.
     */
    platform: [
      ...uniqueValues((l) => platformLabel(l.utmSource) ?? undefined),
      SANS_PLATEFORME,
    ],
    /*
     * Les campagnes rencontrees, plus "Sans campagne". Reserve aux
     * administrateurs : le nom d'une campagne dit combien elle coute a
     * qui sait lire, et cela ne regarde pas l'equipe d'appel.
     */
    campagne: isAdmin
      ? [...uniqueValues((l) => l.campaignName), SANS_CAMPAGNE]
      : [],
    // Le nom affiche dans la colonne : qui a confirme, sinon l'assignee.
    agents: uniqueValues((l) => l.confirmedBy?.trim() || l.assignedTo?.trim() || undefined),
    projets: uniqueValues((l) => l.projet),
    confirmation: uniqueValues((l) => l.status),
    livraison: uniqueValues((l) => l.deliveryStatus),
    transporteur: uniqueValues(carrierLabel),
    paiement: uniqueValues((l) => l.paymentStatus),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rangedLeads, isAdmin]
  );

  // Un filtre vide ne restreint rien ; plusieurs valeurs dans un meme
  // filtre s'additionnent (OU), et les differents filtres se cumulent (ET).
  const matchesFilters = (lead: Lead) =>
    (filters.projets.length === 0 || filters.projets.includes(lead.projet ?? "")) &&
    (filters.produits.length === 0 ||
      filters.produits.includes(lead.productName)) &&
    (filters.sources.length === 0 || filters.sources.includes(lead.source)) &&
    (filters.platform.length === 0 ||
      filters.platform.includes(
        platformLabel(lead.utmSource) ?? SANS_PLATEFORME
      )) &&
    (filters.campagne.length === 0 ||
      filters.campagne.includes(lead.campaignName ?? SANS_CAMPAGNE)) &&
    (filters.agents.length === 0 ||
      filters.agents.includes(lead.confirmedBy?.trim() || lead.assignedTo?.trim() || "")) &&
    (filters.confirmation.length === 0 ||
      filters.confirmation.includes(lead.status)) &&
    (filters.livraison.length === 0 ||
      filters.livraison.includes(lead.deliveryStatus ?? "")) &&
    /*
     * Une commande que personne n'a prise n'appartient a aucun
     * transporteur : demander Speedaf ne doit pas la ramener au
     * pretexte que ForceLog est le defaut du calcul.
     */
    (filters.transporteur.length === 0 ||
      filters.transporteur.includes(carrierLabel(lead) ?? "")) &&
    (filters.paiement.length === 0 ||
      filters.paiement.includes(lead.paymentStatus ?? "")) &&
    (!aSuivre || aBesoinDeSuivi(lead));

  const activeFilterCount =
    Object.values(filters).reduce((total, values) => total + values.length, 0) +
    (aSuivre ? 1 : 0);

  function resetFilters() {
    setFilters({
      produits: [],
      sources: [],
      agents: [],
      projets: [],
      confirmation: [],
      livraison: [],
      transporteur: [],
      paiement: [],
      platform: [],
      campagne: [],
    });
    setASuivre(false);
    // Les pastilles gardent leur selection en interne : les remonter est le
    // seul moyen de les remettre a zero en meme temps que l'etat du parent.
    setFiltersResetKey((k) => k + 1);
  }

  /*
   * L'anteriorite de chaque client, calculee sur la liste entiere et
   * non sur la page affichee : une commande de mars renseigne celle
   * d'aujourd'hui, et elle n'est pas forcement a l'ecran.
   */
  /*
   * L'anteriorite ne se recalcule que lorsque les commandes changent.
   *
   * Sans cette garde, chaque frappe dans la recherche et chaque clic
   * sur un filtre refaisaient le regroupement des sept cent quatre-
   * vingts commandes par numero de telephone — pour un resultat
   * identique a chaque fois.
   */
  const flags = useMemo(() => clientFlags(leadsState), [leadsState]);

  /*
   * Combien de commandes attendent un appel, dans la periode et
   * l'onglet courants. Le compte ignore les autres filtres, comme les
   * compteurs d'onglets : il doit dire ce qu'on trouverait en
   * appuyant, pas ce qui reste une fois tout restreint.
   */
  const nombreASuivre = filteredLeads.filter(aBesoinDeSuivi).length;

  const query = searchQuery.trim().toLowerCase();
  const visibleLeads = filteredLeads.filter(
    (lead) =>
      matchesFilters(lead) &&
      (!query ||
        lead.reference.toLowerCase().includes(query) ||
        lead.client.toLowerCase().includes(query) ||
        lead.phone.includes(query) ||
        // Le code de suivi est ce que le client cite au telephone : il
        // lit celui de son SMS, pas notre reference interne.
        (lead.trackingNumber ?? "").toLowerCase().includes(query))
  );

  // Changer d'onglet, de filtre, de periode ou de recherche redonne une
  // liste differente : rester a la page 7 d'un resultat qui n'en compte
  // plus que deux n'aurait pas de sens.
  const listKey =
    `${activeTab}|${activeRange}|${searchQuery}|${JSON.stringify(filters)}` +
    // La plage personnalisee compte autant que les autres : sans elle,
    // resserrer les dates laissait l'ecran sur une page qui n'existait
    // plus, donc vide.
    `|${customRange ? `${+customRange.start}-${+customRange.end}` : ""}`;
  // Ajustement pendant le rendu plutot que dans un effet : React
  // recommence aussitot avec la bonne page, sans afficher un instant la
  // mauvaise.
  const [lastListKey, setLastListKey] = useState(listKey);
  if (lastListKey !== listKey) {
    setLastListKey(listKey);
    setShownCount(PAGE_SIZE);
  }

  const shownLeads = visibleLeads.slice(0, shownCount);
  const hasMore = shownCount < visibleLeads.length;

  // Telephone : la suite se charge en arrivant au bas de la liste,
  // plutot qu'en visant une fleche au pouce.
  useEffect(() => {
    const target = mobileSentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShownCount((n) => n + PAGE_SIZE);
        }
      },
      // Declenche un peu avant le bord : la suite est prete quand on y
      // arrive, sans a-coup.
      { rootMargin: "300px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [shownLeads.length, hasMore]);


  const allVisibleSelected =
    visibleLeads.length > 0 && visibleLeads.every((l) => selectedIds.has(l.id));

  function toggleSelectAll() {
    setSelectedIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        visibleLeads.forEach((l) => next.delete(l.id));
        return next;
      }
      const next = new Set(prev);
      visibleLeads.forEach((l) => next.add(l.id));
      return next;
    });
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function sendToForceLog(lead: Lead) {
    setSendingToForceLog((prev) => new Set(prev).add(lead.id));
    try {
      const res = await fetch("/api/forcelog/parcels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: lead.reference,
          client: lead.client,
          phone: lead.phone,
          ville: lead.ville,
          adresse: lead.adresse,
          amount: lead.amount,
          productName: lead.productName,
          itemCount: lead.itemCount,
          parcelType: lead.parcelType,
          stockItems: lead.stockItems,
        }),
      });
      const data = await res.json();
      // Le resultat (code de suivi ou message d'erreur) est enregistre en
      // base pour qu'il survive au rechargement de la page.
      await persistChanges([lead.id], {
        trackingNumber: res.ok ? data.trackingNumber : undefined,
        trackingError: res.ok
          ? undefined
          : data.error ?? "Erreur ForceLog inconnue.",
        // Le serveur a pu relire le catalogue et changer le type de colis.
        ...(res.ok && data.parcelType
          ? { parcelType: data.parcelType, stockItems: data.stockItems }
          : {}),
      });
    } catch {
      await persistChanges([lead.id], {
        trackingNumber: undefined,
        trackingError: "Impossible de joindre le serveur.",
      });
    } finally {
      setSendingToForceLog((prev) => {
        const next = new Set(prev);
        next.delete(lead.id);
        return next;
      });
    }
  }

  /**
   * Applique un changement en base puis met l'ecran a jour.
   * L'ecran est mis a jour immediatement (optimiste) et remis dans son
   * etat precedent si la base refuse, pour que l'affichage ne mente
   * jamais sur ce qui est reellement enregistre.
   */
  async function reloadLeads() {
    try {
      const data = await fetch("/api/leads").then((r) => r.json());
      if (data.leads) setLeadsState(data.leads);
    } catch {
      /* La liste affichee reste celle connue. */
    }
  }

  async function persistChanges(ids: string[], changes: Partial<Lead>) {
    const previous = leadsState;
    setLeadsState((prev) =>
      prev.map((l) => (ids.includes(l.id) ? { ...l, ...changes } : l))
    );
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, changes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setLeadsState((prev) =>
        prev.map((l) => {
          const updated = (data.leads as Lead[]).find((u) => u.id === l.id);
          return updated ?? l;
        })
      );
      // La feuille de sauvegarde suit, sans faire attendre l'ecran : une
      // sauvegarde qui echoue ne doit pas donner l'impression que
      // l'enregistrement a echoue.
      void fetch("/api/sheets/sync", { method: "POST" }).catch(() => {});
    } catch (error) {
      setLeadsState(previous);
      setLoadError(
        error instanceof Error ? error.message : "Enregistrement impossible."
      );
    }
  }

  /**
   * Annule le colis chez Speedaf, puis vide le suivi de la commande.
   *
   * Rien n'est modifie a l'avance ici : c'est le transporteur qui dit
   * si le colis peut encore etre annule, et une ligne qui se viderait
   * avant sa reponse mentirait a chaque refus.
   */
  async function cancelShipment(lead: Lead) {
    setCancelling(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/shipment`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setLeadsState((prev) =>
        prev.map((l) => (l.id === lead.id ? (data.lead as Lead) : l))
      );
      setConfirmCancel(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Annulation impossible."
      );
    } finally {
      setCancelling(false);
    }
  }

  /**
   * Renvoie au transporteur des colis qui sont revenus.
   *
   * Un colis refuse ou rentre au depot est clos : son numero de suivi
   * ne bougera plus. Pour que le client soit servi il faut un colis
   * neuf — mais la commande, elle, reste la meme ici. En creer une
   * deuxieme compterait deux ventes et deux unites sorties du stock
   * pour un seul client.
   *
   * Les commandes qui ne peuvent pas repartir — colis encore en route,
   * commande deja livree, ville refusee — sont nommees dans le
   * compte rendu plutot que silencieusement ignorees.
   */
  async function renvoyer(ids: string[]) {
    setRenvoi(true);
    setNotice(null);
    try {
      const res = await fetch("/api/leads/reship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Renvoi impossible.");

      const repartis = (data.leads ?? []) as Lead[];
      setLeadsState((prev) =>
        prev.map((l) => repartis.find((r) => r.id === l.id) ?? l)
      );

      const refus = (data.refus ?? []) as { reference: string; raison: string }[];
      setNotice(
        [
          repartis.length > 0
            ? `${repartis.length} colis reparti${repartis.length > 1 ? "s" : ""}.`
            : "Aucun colis n'est reparti.",
          ...refus.map((r) => `${r.reference} : ${r.raison}`),
        ].join(" ")
      );
      setSelectedIds(new Set());
      setConfirmRenvoi(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Renvoi impossible.");
    } finally {
      setRenvoi(false);
    }
  }

  /**
   * Recree la commande a l'identique pour le meme client.
   *
   * Un client qui recommande, un colis refuse qu'on represente : tout
   * est deja connu, et ressaisir le nom, le numero, l'adresse, le
   * produit et le prix est long et se trompe.
   *
   * Est copie ce qui decrit la commande : le client, ou il habite, ce
   * qu'il achete, combien il paye. N'est pas copie ce que la premiere
   * a vecu : ni sa reference, ni son numero de suivi, ni son statut de
   * livraison, ni son transporteur. La copie repart a "Nouveau", comme
   * une commande qu'on vient de saisir.
   *
   * L'origine devient "Agent Manual" et la campagne n'est pas reprise :
   * la copie ne vient pas d'une publicite, et la lui attribuer ferait
   * porter deux commandes a une annonce qui n'en a amene qu'une.
   */
  async function duplicateLead(lead: Lead) {
    setDuplicating(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: generateReference(),
          client: lead.client,
          phone: lead.phone,
          ville: lead.ville,
          quartier: lead.quartier,
          adresse: lead.adresse,
          customerNote: lead.customerNote,
          productName: lead.productName,
          productLabel: lead.productLabel,
          itemCount: lead.itemCount,
          parcelType: lead.parcelType,
          stockItems: lead.stockItems,
          amount: lead.amount,
          assignedTo: lead.assignedTo,
          status: "Nouveau",
          shipping: "En attente",
          source: "Agent Manual",
          // La copie reste dans le projet de l'originale.
          projetId: lead.projetId,
          date: new Date().toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Duplication impossible.");
      // En tete de liste : c'est la plus recente, et c'est elle qu'on
      // vient de creer.
      setLeadsState((prev) => [data.lead, ...prev]);
      setConfirmDuplicate(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Duplication impossible."
      );
    } finally {
      setDuplicating(false);
    }
  }

  async function deleteLead(id: string) {
    const previous = leadsState;
    setLeadsState((prev) => prev.filter((l) => l.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    try {
      const res = await fetch(`/api/leads/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error);
      }
    } catch (error) {
      setLeadsState(previous);
      setLoadError(
        error instanceof Error ? error.message : "Suppression impossible."
      );
    }
  }

  function applyAssign(agent: string) {
    if (!modal || modal.type !== "assign") return;
    void persistChanges(modal.leadIds, { assignedTo: agent });
    setSelectedIds(new Set());
    setModal(null);
  }

  function applyStatus(status: string) {
    if (!modal || modal.type !== "status") return;
    if (status !== "Aucun changement") {
      void persistChanges(modal.leadIds, { status: status as LeadStatus });
    }
    setSelectedIds(new Set());
    setModal(null);
  }

  function exportCsv() {
    const headers = [
      "Reference",
      "Produit",
      "Client",
      "Telephone",
      "Source",
      "Assigne",
      "Montant",
      "Statut",
      "Date",
    ];
    const rows = visibleLeads.map((lead) => [
      lead.reference,
      lead.productName,
      lead.client,
      lead.phone,
      lead.source,
      lead.assignedTo?.trim() ?? "",
      // Le montant arrondi : celui qui sera reellement encaisse.
      displayAmount(lead.amount),
      lead.status,
      lead.date,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `leads-commandes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getRowActions(lead: Lead) {
    return {
      onViewDetails: () => setModal({ type: "details", lead }),
      onEdit: () => setModal({ type: "edit", lead }),
      onCopyReference: () => {
        navigator.clipboard?.writeText(lead.reference);
      },
      onCall: () => {
        window.location.href = `tel:${lead.phone}`;
      },
      onCopyContact: () => {
        navigator.clipboard?.writeText(lead.phone);
      },
      onDuplicate: () => setConfirmDuplicate(lead),
      onAssign: () => setModal({ type: "assign", leadIds: [lead.id] }),
      onChangeStatus: () => setModal({ type: "status", leadIds: [lead.id] }),
      onDelete: isAdmin ? () => setConfirmDelete(lead) : undefined,
      onSendToForceLog: () => sendToForceLog(lead),
      /*
       * Seuls les colis Speedaf s'annulent d'ici : ForceLog detient la
       * marchandise et nous ne savons pas encore ce que son API fait du
       * stock. Reserve aux administrateurs, comme la suppression.
       */
      onCancelShipment:
        isAdmin &&
        lead.trackingNumber &&
        carrierOfLead(lead.carrier) === "speedaf"
          ? () => setConfirmCancel(lead)
          : undefined,
    };
  }

  const selectedCount = selectedIds.size;

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="mb-5 hidden items-start justify-between lg:flex">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
            <ShoppingCart className="h-4 w-4 text-gray-600" />
          </div>
          <div>
            <h1 className="text-h1 font-semibold text-gray-900">
              Leads &amp; Commandes
            </h1>
            <p className="text-[13px] text-gray-500">
              <span className="font-mono">
                {leadsState.length.toLocaleString("fr-FR")}
              </span>{" "}
              {leadsState.length > 1 ? "leads au total" : "lead au total"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={exportCsv}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter
          </button>
          <button
            disabled
            title="Bientot disponible"
            className="flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-400 opacity-60"
          >
            <Upload className="h-3.5 w-3.5" />
            Importer Excel
          </button>
          <button
            onClick={() => setModal({ type: "create" })}
            className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-gray-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Creer commande
          </button>
        </div>
      </div>

      {loadError && (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-100 bg-red-50 px-3.5 py-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-red-700">
              Probleme d&apos;enregistrement
            </p>
            <p className="text-[11.5px] text-red-600">{loadError}</p>
          </div>
          <button
            onClick={() => setLoadError(null)}
            className="shrink-0 rounded-md p-1 text-red-400 hover:bg-red-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-100 bg-emerald-50 px-3.5 py-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
          <p className="min-w-0 flex-1 text-[12.5px] text-emerald-700">{notice}</p>
          <button
            onClick={() => setNotice(null)}
            className="shrink-0 rounded-md p-1 text-emerald-400 hover:bg-emerald-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="mb-4 flex items-center gap-5 overflow-x-auto border-b border-gray-200 lg:gap-6 lg:overflow-visible">
        {dynamicTabs.map((tab) =>
          tab.warn ? (
            <button
              key={tab.label}
              onClick={() => setActiveTab(tab.label)}
              title="Commandes marquees +3 jours"
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 text-[13.5px] transition-colors ${
                activeTab === tab.label
                  ? "border-gray-900 font-semibold text-gray-900"
                  : "border-transparent text-amber-600 hover:text-amber-700"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                  tab.count > 0
                    ? "bg-amber-500 text-white"
                    : "bg-gray-100 text-gray-500"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ) : tab.flagged ? (
            <button
              key={tab.label}
              onClick={() => setActiveTab(tab.label)}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 text-[13.5px] transition-colors ${
                activeTab === tab.label
                  ? "border-gray-900 font-semibold text-gray-900"
                  : "border-transparent text-red-500 hover:text-red-600"
              }`}
            >
              <Flag className="h-3.5 w-3.5" />
              {tab.label}
              <span className="rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-white">
                {tab.count}
              </span>
            </button>
          ) : (
            <button
              key={tab.label}
              onClick={() => setActiveTab(tab.label)}
              className={`whitespace-nowrap border-b-2 pb-2.5 text-[13.5px] transition-colors ${
                activeTab === tab.label
                  ? "border-gray-900 font-semibold text-gray-900"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {tab.label} (<span className="font-mono">{tab.count}</span>)
            </button>
          )
        )}
      </div>

      <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center">
        <div className="relative w-full lg:min-w-[280px] lg:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par reference, code de suivi, client ou telephone."
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-[13px] text-gray-700 placeholder:text-gray-400 focus:border-blue-400 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto lg:flex-wrap lg:overflow-visible">
          {dateRanges.map((range) => (
            <div key={range} className="relative">
              <button
                onClick={() => {
                  if (range === "Personnalisee") {
                    // Ouvrir le calendrier n'est pas encore choisir : la
                    // pastille s'allumait des le premier clic, noire et
                    // sans date, sur une liste que rien ne filtrait. Elle
                    // n'attend plus que le bouton Appliquer.
                    setCalendarOpen((v) => !v);
                  } else {
                    setActiveRange(range);
                    setCalendarOpen(false);
                  }
                }}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                  activeRange === range
                    ? "bg-gray-900 text-white"
                    : "border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                {range === "Maximum" && <Calendar className="h-3.5 w-3.5" />}
                {range === "Personnalisee" && customRangeLabel
                  ? customRangeLabel
                  : range}
              </button>
              {range === "Personnalisee" && calendarOpen && (
                <DateRangeCalendar
                  initialStart={customRange?.start}
                  initialEnd={customRange?.end}
                  onApply={(start, end) => {
                    setCustomRange({ start, end });
                    setActiveRange("Personnalisee");
                    setCalendarOpen(false);
                  }}
                  onClear={() => {
                    setCustomRange(null);
                    setActiveRange("Maximum");
                    setCalendarOpen(false);
                  }}
                  onCancel={() => setCalendarOpen(false)}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/*
        Barre de filtres toujours visible, sur une seule ligne juste au-dessus
        des commandes. `filtersResetKey` remonte les pastilles pour vider leur
        selection interne quand on reinitialise depuis ici.
      */}
      <div className="relative z-20 mb-3 flex items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible">
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-gray-400" />
        {/*
          Le raccourci vers les commandes qui attendent un appel.

          Ce n'est pas une pastille de filtre comme les autres : elle
          ne propose aucun choix, elle repond a une seule question —
          qui dois-je rappeler ? Elle garde donc la forme des boutons
          de periode, pleine quand elle est active.
        */}
        <button
          onClick={() => setASuivre((v) => !v)}
          title="Colis refuses, annules, retournes, injoignables ou hors zone"
          className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
            aSuivre
              ? "bg-gray-900 text-white"
              : "border border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
          }`}
        >
          <Headset className="h-3.5 w-3.5" />
          A suivre
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] ${
              aSuivre ? "bg-white/20" : "bg-gray-100 text-gray-500"
            }`}
          >
            {nombreASuivre}
          </span>
        </button>
        {voitProjets && (
          <SelectDropdown
            key={`projets-${filtersResetKey}`}
            variant="chip"
            icon={FolderKanban}
            panelTitle="Projet"
            pinnedLabel="Projet"
            allLabel="Tous les projets"
            options={filterOptions.projets}
            multi
            onMultiChange={(v) => setFilters((f) => ({ ...f, projets: v }))}
          />
        )}
        <SelectDropdown
          key={`produits-${filtersResetKey}`}
          variant="chip"
          icon={Package}
          panelTitle="Produits"
          pinnedLabel="Produits"
          allLabel="Tous les produits"
          options={filterOptions.produits}
          multi
          searchable
          searchPlaceholder="Rechercher un produit..."
          onMultiChange={(v) => setFilters((f) => ({ ...f, produits: v }))}
        />
        <SelectDropdown
          key={`sources-${filtersResetKey}`}
          variant="chip"
          icon={Tag}
          panelTitle="Source"
          pinnedLabel="Source"
          allLabel="Toutes les sources"
          options={filterOptions.sources}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, sources: v }))}
        />
        <SelectDropdown
          key={`platform-${filtersResetKey}`}
          variant="chip"
          icon={Megaphone}
          panelTitle="Platform"
          pinnedLabel="Platform"
          allLabel="Toutes les plateformes"
          options={filterOptions.platform}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, platform: v }))}
        />
        {isAdmin && (
          <SelectDropdown
            key={`campagne-${filtersResetKey}`}
            variant="chip"
            icon={Megaphone}
            panelTitle="Campagne"
            pinnedLabel="Campagne"
            allLabel="Toutes les campagnes"
            options={filterOptions.campagne}
            multi
            searchable
            searchPlaceholder="Rechercher une campagne..."
            onMultiChange={(v) => setFilters((f) => ({ ...f, campagne: v }))}
          />
        )}
        <SelectDropdown
          key={`agents-${filtersResetKey}`}
          variant="chip"
          icon={User}
          panelTitle="Assigne"
          pinnedLabel="Assigne"
          allLabel="Tous les agents"
          options={filterOptions.agents}
          multi
          searchable
          onMultiChange={(v) => setFilters((f) => ({ ...f, agents: v }))}
        />
        <SelectDropdown
          key={`confirmation-${filtersResetKey}`}
          variant="chip"
          icon={CheckCircle2}
          panelTitle="Statut de confirmation"
          pinnedLabel="Confirmation"
          allLabel="Tous les statuts"
          options={filterOptions.confirmation}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, confirmation: v }))}
        />
        <SelectDropdown
          key={`livraison-${filtersResetKey}`}
          variant="chip"
          icon={Truck}
          panelTitle="Statut livraison"
          pinnedLabel="Livraison"
          allLabel="Tous les statuts"
          options={filterOptions.livraison}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, livraison: v }))}
        />
        <SelectDropdown
          key={`transporteur-${filtersResetKey}`}
          variant="chip"
          icon={Building2}
          panelTitle="Transporteur"
          pinnedLabel="Transporteur"
          allLabel="Tous les transporteurs"
          options={filterOptions.transporteur}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, transporteur: v }))}
        />
        <SelectDropdown
          key={`paiement-${filtersResetKey}`}
          variant="chip"
          icon={Wallet}
          panelTitle="Statut paiement"
          pinnedLabel="Paiement"
          allLabel="Tous les statuts"
          options={filterOptions.paiement}
          multi
          onMultiChange={(v) => setFilters((f) => ({ ...f, paiement: v }))}
        />
        {activeFilterCount > 0 && (
          <button
            onClick={resetFilters}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-3.5 w-3.5" />
            <span>
              Reinitialiser (<span className="font-mono">{activeFilterCount}</span>)
            </span>
          </button>
        )}
      </div>

      <div className="mb-3 flex items-center justify-between lg:hidden">
        <p className="text-[13px] text-gray-500">
          <span className="font-mono">
            {visibleLeads.length.toLocaleString("fr-FR")}
          </span>{" "}
          resultats
        </p>
        <label className="flex items-center gap-1.5 text-[12.5px] text-gray-600">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={toggleSelectAll}
            className="h-4 w-4 rounded border-gray-300"
          />
          Selectionner tout
        </label>
      </div>

      <div className="hidden rounded-xl border border-gray-200 bg-white lg:block">
        {selectedCount > 0 ? (
          <div className="flex items-center justify-between border-b border-gray-100 bg-blue-50/60 px-5 py-3">
            <p className="text-[13px] font-medium text-blue-700">
              <span className="font-mono">{selectedCount}</span> selectionne
              {selectedCount > 1 ? "s" : ""}
            </p>
            <div className="flex items-center gap-2">
              {/*
                Le renvoi en premier : c'est le geste qu'on vient faire
                apres avoir coche des colis revenus, les deux autres
                servent a tout moment.
              */}
              <button
                onClick={() => setConfirmRenvoi(Array.from(selectedIds))}
                className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50"
              >
                <Truck className="h-3.5 w-3.5" />
                Renvoyer
              </button>
              <button
                onClick={() =>
                  setModal({ type: "assign", leadIds: Array.from(selectedIds) })
                }
                className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Assigner
              </button>
              <button
                onClick={() =>
                  setModal({ type: "status", leadIds: Array.from(selectedIds) })
                }
                className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Changer statut
              </button>
              <button
                onClick={() => setSelectedIds(new Set())}
                className="flex items-center gap-1 px-2 py-1.5 text-[12.5px] font-medium text-gray-500 hover:text-gray-700"
              >
                <X className="h-3.5 w-3.5" />
                Deselectionner
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="h-4 w-4 text-gray-600" />
              <div>
                <p className="text-[14px] font-semibold text-gray-900">
                  Leads &amp; Commandes
                </p>
                {/* Les filtres sont maintenant toujours visibles juste
                    au-dessus : ce compteur doit suivre la liste affichee,
                    pas le seul onglet actif. */}
                <p className="text-[12.5px] text-gray-500">
                  <span className="font-mono">
                    {visibleLeads.length.toLocaleString("fr-FR")}
                  </span>{" "}
                  resultats
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded border-gray-300"
            />
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1420px] text-left">
            <thead>
              <tr className="border-b border-gray-100 text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                <th className="w-10 px-5 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                </th>
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Produits</th>
                <th className="px-3 py-3">Client</th>
                <th className="px-3 py-3">Ville / Tarif</th>
                <th className="px-3 py-3">Platform</th>
                <th className="px-3 py-3">Source</th>
                <th className="whitespace-nowrap px-3 py-3">Assigne</th>
                <th className="px-3 py-3">Montant</th>
                <th className="whitespace-nowrap px-3 py-3">Statut</th>
                <th className="px-3 py-3">Transporteur</th>
                <th className="px-3 py-3">Code suivi</th>
                <th className="px-3 py-3">Statut livraison</th>
                <th className="px-3 py-3">Livreur</th>
                <th className="px-3 py-3">Statut paiement</th>
                <th className="px-3 py-3">Date de livraison</th>
                <th className="w-10 px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={18} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-gray-400">
                      <Loader2 className="h-6 w-6 animate-spin" />
                      <p className="text-[13px]">Chargement des commandes...</p>
                    </div>
                  </td>
                </tr>
              )}
              {!loading && visibleLeads.length === 0 && (
                <tr>
                  <td colSpan={18} className="px-5 py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-gray-400">
                      <Inbox className="h-6 w-6" />
                      <p className="text-[13px]">
                        Aucune commande dans cette categorie.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
              {shownLeads.map((lead) => (
                <tr
                  key={lead.id}
                  onClick={() => setModal({ type: "details", lead })}
                  /*
                    La couleur du suivi de livraison passe par le style
                    en ligne et non par une classe : la ligne porte
                    `hover:bg-gray-50/60`, qu'une classe de fond
                    perdrait au survol. Sans reponse de suivi, la
                    valeur est `undefined` et le survol reprend la main.
                  */
                  style={{ backgroundColor: fondSuivi(lead) }}
                  className="cursor-pointer border-b border-gray-50 text-[13px] text-gray-700 last:border-0 hover:bg-gray-50/60"
                >
                  <td className="px-5 py-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(lead.id)}
                      onChange={() => toggleSelect(lead.id)}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-gray-500">
                    <LeadDate date={lead.date} />
                    {voitProjets && lead.projet && <ProjetBadge nom={lead.projet} couleur={lead.projetCouleur} />}
                  </td>

                  <td className="px-3 py-3">
                    {(() => {
                      const ProductIcon = productIcon(lead.productName);
                      return (
                        <div className="flex items-center gap-2">
                          {lead.productImage ? (
                            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                              <Image
                                src={lead.productImage}
                                alt=""
                                fill
                                sizes="48px"
                                className="object-cover"
                                unoptimized
                              />
                            </div>
                          ) : (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-500">
                              <ProductIcon className="h-4 w-4" />
                            </div>
                          )}
                          {lead.productName && (
                            <span
                              title={lead.productName}
                              className="max-w-[150px] truncate text-[12.5px] text-gray-700"
                            >
                              {lead.productName}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <ClientDot flag={flags.get(lead.id)} />
                      <p className="font-medium text-gray-800">{lead.client}</p>
                      {lead.itemCount && lead.itemCount > 1 && (
                        <span className="flex items-center gap-0.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10.5px] font-medium text-gray-500">
                          <Package className="h-2.5 w-2.5" />
                          x{lead.itemCount}
                        </span>
                      )}
                    </div>
                    <PhoneWithCopy phone={lead.phone} className="text-[12px]" />
                  </td>
                  <td className="px-3 py-3">
                    {lead.ville && (
                      <p className="flex items-center gap-1 text-gray-700">
                        <MapPin className="h-3 w-3 text-gray-400" />
                        {lead.ville}
                      </p>
                    )}
                    <p className="flex items-center gap-1 font-mono text-[12px] text-gray-400">
                      <Tag className="h-3 w-3" />
                      {lead.tarif ?? "Sans tarif"}
                    </p>
                  </td>
                  {/*
                    La plateforme qui a amene le client, lue sur
                    l'attribution que WooCommerce enregistre. Vide tant
                    qu'elle est inconnue : un logo par defaut ferait
                    passer l'ignorance pour un renseignement.
                  */}
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <PlatformLogo utmSource={lead.utmSource} />
                      {/*
                        Le nom de la campagne sous le logo : un
                        identifiant a dix-huit chiffres ne dit rien, le
                        nom dit ou est parti l'argent qui a amene ce
                        client.
                      */}
                      {isAdmin && (lead.campaignName || lead.adName) && (
                        <span className="min-w-0">
                          <span
                            className="block max-w-[150px] truncate text-[11.5px] font-medium text-gray-700"
                            title={lead.campaignName}
                          >
                            {lead.campaignName}
                          </span>
                          {lead.adName && lead.adName !== lead.campaignName && (
                            <span
                              className="block max-w-[150px] truncate text-[10.5px] text-gray-400"
                              title={lead.adName}
                            >
                              {lead.adName}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {lead.source === "WooCommerce" ? (
                      <SourceLogo source={lead.source} />
                    ) : (
                      <span
                        className={`rounded-md px-2 py-1 text-[12px] font-medium ${sourceBadgeStyles[lead.source]}`}
                      >
                        {lead.source}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-gray-600">
                    {/*
                      L'agente a qui la commande revient.

                      La colonne montrait la derniere personne a y avoir
                      touche. Depuis que les commandes sont reparties,
                      c'est l'attribution qui decide de qui la voit et
                      qui peut la modifier : afficher autre chose ici
                      laissait croire a une repartition qui n'etait pas
                      celle appliquee. Le dernier geste reste lisible en
                      survolant la case.
                    */}
                    {/*
                      Une fois la commande confirmee, la case montre qui
                      l'a confirmee (ou passee en EXPIDER) : c'est ce que
                      l'equipe veut lire. Avant, l'agente a qui elle
                      revient.
                    */}
                    {(() => {
                      const assigne = lead.confirmedBy?.trim() || lead.assignedTo?.trim();
                      const dernier = assigneeName(lead.lastModifiedBy);
                      const infos = [
                        lead.confirmedBy?.trim() ? `Confirmee par ${lead.confirmedBy.trim()}` : "",
                        lead.assignedTo?.trim() ? `Assignee a ${lead.assignedTo.trim()}` : "",
                        dernier
                          ? `Dernier geste : ${dernier}${
                              lead.lastModifiedAt
                                ? ` le ${new Date(lead.lastModifiedAt).toLocaleString("fr-FR", { timeZone: "Africa/Casablanca" })}`
                                : ""
                            }`
                          : "",
                      ].filter(Boolean);
                      return assigne ? (
                        <span
                          title={infos.length ? infos.join("\n") : undefined}
                          className="flex items-center gap-1"
                        >
                          <User className="h-3 w-3 shrink-0 text-gray-400" />
                          {assigne}
                        </span>
                      ) : (
                        <span className="text-[12px] text-gray-300">&mdash;</span>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-3 font-mono font-semibold text-gray-900">
                    {displayAmount(lead.amount)}
                  </td>
                  <td className="px-3 py-3">
                    {(() => {
                      const StatusIcon = statusIcon(lead.status);
                      return (
                        <span
                          className={`flex w-fit items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[12px] font-medium ${statusBadgeStyles[lead.status]}`}
                        >
                          <StatusIcon className="h-3 w-3" />
                          {lead.status}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <CarrierBadge lead={lead} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {sendingToForceLog.has(lead.id) ? (
                      <span className="flex items-center gap-1.5 text-[12px] text-gray-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Envoi...
                      </span>
                    ) : lead.trackingNumber ? (
                      <span className="font-mono text-[12px] font-medium text-gray-800">
                        {lead.trackingNumber}
                      </span>
                    ) : lead.trackingError ? (
                      <span
                        title={lead.trackingError}
                        className="flex max-w-[160px] items-center gap-1 truncate text-[12px] font-medium text-red-600"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{lead.trackingError}</span>
                      </span>
                    ) : (
                      <span className="text-[12px] text-gray-300">&mdash;</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {lead.deliveryStatus ? (
                      <span
                        className={`rounded-md px-2 py-1 text-[12px] font-medium ${
                          deliveryStatusStyles[lead.deliveryStatusCode ?? ""] ??
                          "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {lead.deliveryStatus}
                      </span>
                    ) : (
                      <span className="text-[12px] text-gray-300">&mdash;</span>
                    )}
                  </td>
                  {/*
                    Le livreur : son nom et son telephone dans la meme
                    case. Les separer aurait fait deux colonnes etroites
                    pour une seule information — on appelle un livreur
                    parce qu'on sait lequel c'est.
                  */}
                  <td className="whitespace-nowrap px-3 py-3">
                    {lead.deliverer || lead.delivererPhone ? (
                      <div className="leading-tight">
                        <p className="text-[12.5px] text-gray-700">
                          {lead.deliverer ?? "Livreur"}
                        </p>
                        {lead.delivererPhone && (
                          <a
                            href={`tel:${lead.delivererPhone.replace(/\s/g, "")}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-[11.5px] text-blue-600 hover:underline"
                          >
                            {lead.delivererPhone}
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-[12px] text-gray-300">&mdash;</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {lead.paymentStatus ? (
                      <span
                        className={`rounded-md px-2 py-1 text-[12px] font-medium ${paymentStatusStyle(lead.paymentStatus)}`}
                      >
                        {lead.paymentStatus}
                      </span>
                    ) : (
                      <span className="text-[12px] text-gray-300">&mdash;</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {lead.deliveryDate ? (
                      <span className="font-mono text-[12px] text-gray-600">
                        {lead.deliveryDate}
                      </span>
                    ) : (
                      <span className="text-[12px] text-gray-300">&mdash;</span>
                    )}
                  </td>
                  <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    <RowActionsMenu {...getRowActions(lead)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/*
          La liste s'allonge d'un clic plutot que de se paginer : on garde
          sous les yeux ce qu'on vient de lire au lieu de le remplacer.
        */}
        {hasMore && (
          <div className="flex justify-center border-t border-gray-100 px-5 py-3">
            <button
              onClick={() => setShownCount((n) => n + PAGE_SIZE)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-[12.5px] font-medium text-white hover:bg-blue-700"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              Voir plus
              <span className="font-mono text-blue-200">
                ({shownLeads.length}/{visibleLeads.length})
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 lg:hidden">
        {loading && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-12 text-gray-400">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-[13px]">Chargement des commandes...</p>
          </div>
        )}
        {!loading && visibleLeads.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white py-12 text-gray-400">
            <Inbox className="h-6 w-6" />
            <p className="text-[13px]">Aucune commande dans cette categorie.</p>
          </div>
        )}
        {shownLeads.map((lead) => {
          const actions = getRowActions(lead);
          return (
            <div
              key={lead.id}
              style={{ backgroundColor: fondSuivi(lead) }}
              className="rounded-xl border-2 border-sky-400 bg-white p-3.5 shadow-sm"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="font-mono text-[12.5px] font-medium text-gray-800">
                    {lead.reference}
                  </span>
                  {voitProjets && lead.projet && (
                    <span className="-mt-1">
                      <ProjetBadge nom={lead.projet} couleur={lead.projetCouleur} />
                    </span>
                  )}
                </span>
                <RowActionsMenu {...actions} />
              </div>

              <div className="mb-3 flex items-center justify-between">
                {/*
                  Pas de badge de source ici : la carte est etroite, et
                  la provenance se lit deja dans la reference. La colonne
                  du tableau, elle, la garde.
                */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium ${statusBadgeStyles[lead.status]}`}
                  >
                    {lead.status}
                  </span>
                  {/*
                    Le statut de livraison, a cote du statut de
                    confirmation : ce sont les deux etats d'une commande,
                    et sur telephone la colonne du tableau n'existe pas.
                  */}
                  {lead.deliveryStatus && (
                    <span
                      className={`whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium ${
                        deliveryStatusStyles[lead.deliveryStatusCode ?? ""] ??
                        "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {lead.deliveryStatus}
                    </span>
                  )}
                </div>
              </div>

              <div className="mb-3 flex gap-3">
                {lead.productImage ? (
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                    <Image
                      src={lead.productImage}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                      unoptimized
                    />
                  </div>
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-[10px] font-medium text-gray-400">
                    {lead.productLabel}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[14px] font-semibold text-gray-900">
                    <ClientDot flag={flags.get(lead.id)} />
                    {lead.client}
                  </p>
                  <PhoneWithCopy phone={lead.phone} className="text-[12.5px]" />
                  {/* L'agente a qui la commande revient, comme en colonne
                      sur grand ecran. Rien tant qu'elle n'est a personne. */}
                  {(lead.confirmedBy?.trim() || lead.assignedTo?.trim()) && (
                    <p className="mt-1 flex items-center gap-1 text-[12.5px] text-gray-500">
                      <User className="h-3 w-3" />
                      {lead.confirmedBy?.trim() || lead.assignedTo.trim()}
                    </p>
                  )}
                </div>
              </div>

              <div className="mb-2 flex items-center justify-between">
                <CarrierBadge lead={lead} compact />
                <span className="font-mono text-[16px] font-semibold text-gray-900">
                  {displayAmount(lead.amount)}
                </span>
              </div>

              <p className="mb-1 font-mono text-[12px] text-gray-400">{lead.date}</p>

              {lead.deliveryDate && (
                <p className="mb-1 flex items-center gap-1.5 font-mono text-[12px] text-emerald-600">
                  <CheckCircle2 className="h-3 w-3" />
                  Livre le {lead.deliveryDate}
                </p>
              )}

              <div className="mb-3">
                {sendingToForceLog.has(lead.id) ? (
                  <span className="flex items-center gap-1.5 text-[12px] text-gray-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Envoi vers ForceLog...
                  </span>
                ) : lead.trackingNumber ? (
                  <span className="flex items-center gap-1.5 font-mono text-[12px] font-medium text-gray-700">
                    <Truck className="h-3.5 w-3.5 text-gray-400" />
                    {lead.trackingNumber}
                  </span>
                ) : lead.trackingError ? (
                  <span className="flex items-center gap-1.5 text-[12px] font-medium text-red-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {lead.trackingError}
                  </span>
                ) : null}
              </div>

              <button
                onClick={actions.onViewDetails}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#cfdae8] bg-[#E3EAF2] py-2 text-[12.5px] font-medium text-gray-700 transition-colors hover:bg-[#d5dfec]"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                Voir details
              </button>
            </div>
          );
        })}

        {/*
          Sentinelle du defilement : des qu'elle entre dans l'ecran, la
          suite se charge. Un bouton reste dessous pour les navigateurs
          sans observateur d'intersection, et pour qui prefere cliquer.
        */}
        {hasMore && (
          <div ref={mobileSentinel} className="pt-1">
            <button
              onClick={() => setShownCount((n) => n + PAGE_SIZE)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-[12.5px] font-medium text-gray-500"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Chargement des commandes suivantes
            </button>
          </div>
        )}

        {!loading && !hasMore && visibleLeads.length > PAGE_SIZE && (
          <p className="py-3 text-center text-[12px] text-gray-400">
            {visibleLeads.length} commandes affichees
          </p>
        )}
      </div>

      <button
        onClick={() => setModal({ type: "create" })}
        className="fixed bottom-5 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gray-900 text-white shadow-lg hover:bg-gray-800 lg:hidden"
      >
        <Plus className="h-6 w-6" />
      </button>

      {confirmDelete && (
        <ConfirmDialog
          title="Supprimer la commande"
          message={
            <>
              Supprimer definitivement{" "}
              <span className="font-medium text-gray-700">
                {confirmDelete.reference}
              </span>{" "}
              de{" "}
              <span className="font-medium text-gray-700">
                {confirmDelete.client}
              </span>{" "}
              ? Cette action ne peut pas etre annulee.
              {confirmDelete.trackingNumber && (
                <span className="mt-1.5 block text-amber-600">
                  Le colis {confirmDelete.trackingNumber} restera chez le
                  transporteur : annulez-le de leur cote si besoin.
                </span>
              )}
            </>
          }
          confirmLabel="Supprimer"
          danger
          pending={deleting}
          onConfirm={async () => {
            setDeleting(true);
            try {
              await deleteLead(confirmDelete.id);
            } finally {
              setDeleting(false);
              setConfirmDelete(null);
            }
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {confirmRenvoi && (
        <ConfirmDialog
          title="Renvoyer au transporteur"
          message={
            <>
              Creer un nouveau colis pour{" "}
              <span className="font-medium text-gray-700">
                {confirmRenvoi.length}
              </span>{" "}
              commande{confirmRenvoi.length > 1 ? "s" : ""} ? Le transporteur
              recoit un colis neuf, avec son propre code de suivi ; la commande
              reste la meme ici, seuls son suivi et son livreur changent.
              <span className="mt-1.5 block text-gray-400">
                Seuls les colis revenus repartent. Ceux qui sont encore en route
                sont laisses tels quels, et le compte rendu le dira.
              </span>
            </>
          }
          confirmLabel="Renvoyer"
          pending={renvoi}
          onConfirm={() => void renvoyer(confirmRenvoi)}
          onCancel={() => setConfirmRenvoi(null)}
        />
      )}

      {confirmDuplicate && (
        <ConfirmDialog
          title="Dupliquer la commande"
          message={
            <>
              Creer une nouvelle commande pour{" "}
              <span className="font-medium text-gray-700">
                {confirmDuplicate.client}
              </span>
              , avec le meme produit et le meme prix (
              <span className="font-medium text-gray-700">
                {confirmDuplicate.amount}
              </span>
              ) ? Elle repart a &laquo;&nbsp;Nouveau&nbsp;&raquo;, sans numero de suivi,
              sous une nouvelle reference.
            </>
          }
          confirmLabel="Dupliquer"
          pending={duplicating}
          onConfirm={() => void duplicateLead(confirmDuplicate)}
          onCancel={() => setConfirmDuplicate(null)}
        />
      )}

      {confirmCancel && (
        <ConfirmDialog
          title="Annuler l'envoi"
          message={
            <>
              Demander a Speedaf d&apos;annuler le colis{" "}
              <span className="font-mono font-medium text-gray-700">
                {confirmCancel.trackingNumber}
              </span>{" "}
              de{" "}
              <span className="font-medium text-gray-700">
                {confirmCancel.client}
              </span>{" "}
              ?
              <span className="mt-1.5 block text-amber-600">
                La commande reste, son numero de suivi disparait. Speedaf
                refusera si le colis est deja ramasse.
              </span>
            </>
          }
          confirmLabel="Annuler l'envoi"
          danger
          pending={cancelling}
          onConfirm={() => cancelShipment(confirmCancel)}
          onCancel={() => setConfirmCancel(null)}
        />
      )}

      {modal?.type === "create" && (
        <CreateCommandeModal
          onClose={() => setModal(null)}
          onCreated={(lead) => setLeadsState((prev) => [lead, ...prev])}
        />
      )}
      {modal?.type === "details" && (
        <OrderDetailsModal
          lead={
            leadsState.find((l) => l.id === modal.lead.id) ?? modal.lead
          }
          onStatusChange={async (status) => {
            await persistChanges([modal.lead.id], { status });
          }}
          onNoteChange={async (customerNote) => {
            await persistChanges([modal.lead.id], { customerNote });
          }}
          onFollowUpChange={async (followupInterest) => {
            await persistChanges([modal.lead.id], { followupInterest });
          }}
          onFollowUpNoteChange={async (followupNote) => {
            await persistChanges([modal.lead.id], { followupNote });
          }}
          onDelete={
            isAdmin
              ? () => {
                  const lead = modal.lead;
                  setModal(null);
                  setConfirmDelete(lead);
                }
              : undefined
          }
          onClose={() => setModal(null)}
          onEdit={() =>
            setModal({
              type: "edit",
              // La version a jour, et non celle de l'ouverture : sinon une
              // seconde correction repartirait des anciennes valeurs.
              lead: leadsState.find((l) => l.id === modal.lead.id) ?? modal.lead,
              fromDetails: true,
            })
          }
        />
      )}
      {modal?.type === "edit" && (
        <EditOrderModal
          lead={modal.lead}
          onClose={() => setModal(null)}
          onSave={(saved) => {
            // Affichee tout de suite, sans attendre la relecture : la
            // fiche montrerait sinon l'ancienne ville un instant.
            const aJour = { ...modal.lead, ...saved };
            setLeadsState((prev) =>
              prev.map((l) => (l.id === aJour.id ? { ...l, ...saved } : l))
            );
            setModal(
              modal.fromDetails ? { type: "details", lead: aJour } : null
            );
            // La fiche vient d'ecrire en base : relire pour afficher ce
            // qui a reellement ete enregistre.
            void reloadLeads();
          }}
        />
      )}
      {modal?.type === "status" && (
        <ChangeStatusModal
          count={modal.leadIds.length}
          onClose={() => setModal(null)}
          onApply={applyStatus}
        />
      )}
      {modal?.type === "assign" && (
        <AssignModal
          count={modal.leadIds.length}
          onClose={() => setModal(null)}
          onApply={applyAssign}
        />
      )}
    </div>
  );
}
