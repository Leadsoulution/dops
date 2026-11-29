import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A qui sonne une alerte.
 *
 * Depuis la cloison, une agente ne voit que ses commandes. Une
 * notification qui part a tout le monde la contourne : elle annonce le
 * nom d'un client et un montant que la destinataire n'a pas le droit
 * d'ouvrir, et reveille la nuit pour le travail d'une collegue.
 */

const envoyees: { endpoint: string }[] = [];

vi.mock("web-push", () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: (sub: { endpoint: string }) => {
      envoyees.push({ endpoint: sub.endpoint });
      return Promise.resolve();
    },
  },
}));

const PROFILS = [
  { id: "p1", name: "Ghizlan", role: "Agent" },
  { id: "p2", name: "Sanaa", role: "Agent" },
  { id: "p3", name: "nassim", role: "Admin" },
];

const ABONNEMENTS = [
  { endpoint: "ghizlan", p256dh: "k", auth: "a", profile_id: "p1" },
  { endpoint: "sanaa", p256dh: "k", auth: "a", profile_id: "p2" },
  { endpoint: "patron", p256dh: "k", auth: "a", profile_id: "p3" },
  // Un appareil dont on ignore le compte : abonne avant qu'on retienne
  // qui s'abonne.
  { endpoint: "inconnu", p256dh: "k", auth: "a", profile_id: null },
];

vi.mock("./supabase/server", () => ({
  isSupabaseServerConfigured: true,
  getSupabaseServerClient: () => ({
    from: (table: string) => {
      if (table === "profiles") {
        return { select: () => ({ data: PROFILS, error: null }) };
      }
      return {
        select: () => ({
          // Lecture ciblee.
          in: (_col: string, ids: string[]) =>
            Promise.resolve({
              data: ABONNEMENTS.filter(
                (a) => a.profile_id !== null && ids.includes(a.profile_id)
              ),
              error: null,
            }),
          // Lecture complete : le constructeur de requete s'attend tel quel.
          then: (suite: (r: unknown) => unknown) =>
            Promise.resolve({ data: ABONNEMENTS, error: null }).then(suite),
        }),
        delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
    },
  }),
}));

process.env.VAPID_PUBLIC_KEY = "public";
process.env.VAPID_PRIVATE_KEY = "private";

const { sendDeliveredPush, sendPushCiblee, sendPushToAll, sendPushToProfile } =
  await import("./push");

const destinataires = () => envoyees.map((e) => e.endpoint).sort();

beforeEach(() => {
  envoyees.length = 0;
});

describe("sendPushCiblee", () => {
  it("ne sonne que chez l'agente visee", async () => {
    await sendPushCiblee({ title: "T", body: "B" }, { agents: ["Ghizlan"] });
    expect(destinataires()).toEqual(["ghizlan"]);
  });

  it("joint aussi les administrateurs quand on le demande", async () => {
    await sendPushCiblee(
      { title: "T", body: "B" },
      { agents: ["Sanaa"], admins: true }
    );
    expect(destinataires()).toEqual(["patron", "sanaa"]);
  });

  it("ne reveille personne quand le nom ne correspond a aucun compte", async () => {
    // Le piege : une liste vide ne doit surtout pas valoir "tout le
    // monde", sans quoi une faute de frappe dans un nom enverrait la
    // commande a l'equipe entiere.
    const r = await sendPushCiblee({ title: "T", body: "B" }, { agents: ["Fantome"] });
    expect(destinataires()).toEqual([]);
    expect(r.sent).toBe(0);
  });

  it("laisse de cote un appareil dont on ignore le compte", async () => {
    await sendPushCiblee({ title: "T", body: "B" }, { admins: true });
    expect(destinataires()).toEqual(["patron"]);
  });
});

describe("sendDeliveredPush", () => {
  it("previent l'agente de la commande et les administrateurs", async () => {
    await sendDeliveredPush({
      client: "Amal",
      amount: "299 DH",
      reference: "WC-1",
      assignedTo: "Ghizlan",
    });
    expect(destinataires()).toEqual(["ghizlan", "patron"]);
  });

  it("n'alerte que les administrateurs pour une commande sans proprietaire", async () => {
    await sendDeliveredPush({ client: "Amal", amount: "299 DH", reference: "WC-2" });
    expect(destinataires()).toEqual(["patron"]);
  });
});

describe("les envois generaux", () => {
  it("sendPushToAll touche tous les appareils, compte connu ou non", async () => {
    await sendPushToAll({ title: "T", body: "B" });
    expect(destinataires()).toEqual(["ghizlan", "inconnu", "patron", "sanaa"]);
  });

  it("sendPushToProfile ne touche que les appareils de ce compte", async () => {
    await sendPushToProfile({ title: "T", body: "B" }, "p2");
    expect(destinataires()).toEqual(["sanaa"]);
  });
});
