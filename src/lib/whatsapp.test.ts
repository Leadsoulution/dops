import { describe, it, expect } from "vitest";
import {
  DELIVERY_PREFIX,
  DELIVERY_STATUSES,
  messageKeyFor,
  messageLabelFor,
  MESSAGE_STATUSES,
  defaultTemplate,
  fillTemplate,
  templateFor,
  whatsappAppChat,
  whatsappAppLink,
  whatsappLink,
  whatsappNumber,
  type MessageOrder,
} from "./whatsapp";

const ORDER: MessageOrder = {
  reference: "WC-452",
  client: "Youssef Alaoui",
  phone: "0617553854",
  ville: "Casablanca",
  adresse: "12 rue des Orangers",
  quartier: "Maarif",
  productName: "Coffret bijoux",
  itemCount: 2,
  amount: "199 MAD",
};

describe("whatsappNumber", () => {
  it("passe un numero national au format international", () => {
    expect(whatsappNumber("0617553854")).toBe("212617553854");
  });

  it("accepte les espaces, tirets et le signe plus", () => {
    expect(whatsappNumber("06 17 55 38 54")).toBe("212617553854");
    expect(whatsappNumber("+212 617-553-854")).toBe("212617553854");
  });

  it("laisse un numero deja international tel quel", () => {
    expect(whatsappNumber("212617553854")).toBe("212617553854");
  });

  it("ne rend rien sans chiffres", () => {
    expect(whatsappNumber("")).toBe("");
    expect(whatsappNumber("indisponible")).toBe("");
  });
});

describe("fillTemplate", () => {
  it("remplace les champs par les valeurs de la commande", () => {
    const text = fillTemplate(
      "{prenom} / {client} / {telephone} / {produit} / {quantite} / {reference}",
      ORDER
    );
    expect(text).toBe(
      "Youssef / Youssef Alaoui / 0617553854 / Coffret bijoux / 2 / WC-452"
    );
  });

  it("donne le prix arrondi, celui que le livreur reclamera", () => {
    expect(fillTemplate("{prix}", ORDER)).toBe("200 MAD");
  });

  it("compose l'adresse complete", () => {
    expect(fillTemplate("{adresse}", ORDER)).toBe(
      "12 rue des Orangers, Maarif, Casablanca"
    );
  });

  it("laisse visible un champ inconnu plutot que de l'effacer", () => {
    // Efface en silence, la faute de frappe ne se verrait jamais.
    expect(fillTemplate("Bonjour {prenon}", ORDER)).toBe("Bonjour {prenon}");
  });

  it("met le lien de la photo du produit a la place de {photo}", () => {
    const avecPhoto = { ...ORDER, productImage: "https://cdn.forcelog.ma/x.png" };
    // C'est ce lien que WhatsApp transformera en apercu de l'image.
    expect(fillTemplate("Voici : {photo}", avecPhoto)).toBe(
      "Voici : https://cdn.forcelog.ma/x.png"
    );
  });

  it("ne laisse pas de ligne vide quand le produit n'a pas de photo", () => {
    const texte = fillTemplate(
      "Prix : {prix}\n{photo}\n\nMerci.",
      ORDER
    );
    // Sans recoudre les blancs, le message s'ouvrait sur un trou au
    // milieu — visible chez le client, et pour rien.
    expect(texte).toBe("Prix : 200 MAD\n\nMerci.");
    expect(texte).not.toContain("\n\n\n");
  });

  it("laisse le lien de la photo hors des textes proposes", () => {
    const rempli = fillTemplate(defaultTemplate("Confirme"), {
      ...ORDER,
      productImage: "https://cdn.forcelog.ma/bague.jpg",
    });
    // WhatsApp n'en fabrique pas d'apercu : le client ne recevrait qu'une
    // adresse en clair au bas du message. La photo passe par le partage.
    expect(rempli).not.toContain("https://cdn.forcelog.ma/bague.jpg");
    expect(rempli).not.toContain("{photo}");
  });

  it("rend une chaine vide pour un champ absent de la commande", () => {
    expect(fillTemplate("{suivi}", ORDER)).toBe("");
  });
});

describe("defaultTemplate", () => {
  it("donne un texte a chacun des statuts", () => {
    for (const status of MESSAGE_STATUSES) {
      expect(defaultTemplate(status).length).toBeGreaterThan(20);
    }
  });

  it("parle bien d'absence de reponse pour les statuts concernes", () => {
    for (const status of ["Pas de rep 1", "Pas de rep 5", "Injoignable 3"]) {
      expect(defaultTemplate(status)).toContain("essaye de vous joindre");
    }
  });

  it("annonce la livraison pour une commande confirmee", () => {
    expect(defaultTemplate("Confirme")).toContain("part en livraison");
    expect(defaultTemplate("EXPIDER")).toContain("part en livraison");
  });

  it("reprend toujours les informations de la commande", () => {
    for (const status of MESSAGE_STATUSES) {
      const text = defaultTemplate(status);
      for (const field of ["{produit}", "{prix}", "{adresse}", "{telephone}"]) {
        expect(text).toContain(field);
      }
    }
  });
});

describe("templateFor", () => {
  it("prefere le modele enregistre", () => {
    expect(templateFor("Confirme", { Confirme: "Mon texte" })).toBe("Mon texte");
  });

  it("retombe sur le texte propose quand rien n'est enregistre", () => {
    expect(templateFor("Confirme", {})).toBe(defaultTemplate("Confirme"));
    expect(templateFor("Confirme", undefined)).toBe(defaultTemplate("Confirme"));
  });

  it("ignore un modele vide ou blanc", () => {
    expect(templateFor("Confirme", { Confirme: "   " })).toBe(
      defaultTemplate("Confirme")
    );
  });
});

describe("whatsappLink", () => {
  it("compose un lien wa.me avec le message encode", () => {
    const link = whatsappLink(ORDER, "Bonjour {prenom}, {prix}");
    expect(link).toBe(
      "https://wa.me/212617553854?text=Bonjour%20Youssef%2C%20200%20MAD"
    );
  });

  it("encode les retours a la ligne du message", () => {
    const link = whatsappLink(ORDER, "Ligne 1\nLigne 2");
    expect(link).toContain("Ligne%201%0ALigne%202");
  });
});

describe("choix du message selon l'etape", () => {
  const base = { status: "Nouveau", deliveryStatusCode: undefined };

  it("parle de confirmation tant que la commande n'est pas confirmee", () => {
    expect(messageKeyFor({ ...base, status: "Pas de rep 1" })).toBe("Pas de rep 1");
    expect(messageKeyFor({ ...base, status: "En attente" })).toBe("En attente");
  });

  it("parle de livraison des que le colis est parti", () => {
    // Le cas demande : confirmee et en cours de livraison.
    expect(
      messageKeyFor({ status: "Confirme", deliveryStatusCode: "DISTRIBUTION" })
    ).toBe("livraison:DISTRIBUTION");
    expect(
      messageKeyFor({ status: "EXPIDER", deliveryStatusCode: "DELIVERED" })
    ).toBe("livraison:DELIVERED");
  });

  it("garde le message de confirmation tant qu'aucun colis n'existe", () => {
    // Confirmee mais pas encore chez le transporteur.
    expect(messageKeyFor({ status: "Confirme" })).toBe("Confirme");
  });

  it("ignore le statut de livraison d'une commande annulee", () => {
    // Annulee apres expedition : c'est l'annulation qui prime.
    expect(
      messageKeyFor({ status: "Annulee", deliveryStatusCode: "RETURNED" })
    ).toBe("Annulee");
  });

  it("donne au bouton l'intitule lisible du statut", () => {
    expect(messageLabelFor("livraison:DISTRIBUTION")).toBe("En cours de livraison");
    expect(messageLabelFor("livraison:DELIVERED")).toBe("Livre");
    expect(messageLabelFor("Pas de rep 1")).toBe("Pas de rep 1");
  });

  it("propose un texte pour chaque statut de livraison", () => {
    for (const s of DELIVERY_STATUSES) {
      const text = templateFor(DELIVERY_PREFIX + s.code, undefined);
      expect(text.length).toBeGreaterThan(20);
      expect(text).toContain("{produit}");
      expect(text).toContain("{prix}");
    }
  });

  it("ecrit les messages de livraison en arabe", () => {
    const texte = templateFor("livraison:DISTRIBUTION", undefined);
    // "votre commande est en route vers vous aujourd'hui"
    expect(texte).toContain("طلبكم في طريقه إليكم اليوم");
    // Les champs restent en caracteres latins, quelle que soit la langue.
    expect(texte).toContain("{produit}");
  });

  it("annonce la livraison gratuite au lieu de la reference interne", () => {
    for (const s of DELIVERY_STATUSES) {
      const texte = templateFor(DELIVERY_PREFIX + s.code, undefined);
      // "Livraison : gratuit"
      expect(texte).toContain("التوصيل : مجاني");
      // La reference ne dit rien au client : elle n'a pas sa place ici.
      expect(texte).not.toContain("{reference}");
    }
  });

  it("garde les messages de confirmation en francais", () => {
    // Avant l'expedition, l'agent lit et corrige le texte lui-meme.
    expect(templateFor("Pas de rep 1", undefined)).toContain(
      "nous avons essaye de vous joindre"
    );
  });

  it("prefere le modele enregistre au texte propose", () => {
    expect(
      templateFor("livraison:DELIVERED", { "livraison:DELIVERED": "Mon texte" })
    ).toBe("Mon texte");
  });
});

describe("livreur dans les messages de livraison", () => {
  const EN_ROUTE = {
    ...ORDER,
    trackingNumber: "F-ABC",
    deliverer: "EL HADDI NOUREDDINE",
    delivererPhone: "0679138278",
  };

  it("donne le numero du livreur quand il est attribue", () => {
    const texte = fillTemplate(
      templateFor(DELIVERY_PREFIX + "DISTRIBUTION", undefined),
      EN_ROUTE
    );
    expect(texte).toContain("0679138278");
  });

  it("efface la ligne du livreur sans emporter le reste du bloc", () => {
    // Meme statut, meme modele : seule la ligne du livreur manque. Le
    // code de suivi et le lien, eux, doivent rester.
    const texte = fillTemplate(
      templateFor(DELIVERY_PREFIX + "DISTRIBUTION", undefined),
      { ...EN_ROUTE, deliverer: undefined, delivererPhone: undefined }
    );
    expect(texte).toContain("F-ABC");
    expect(texte).toContain("/suivi-F-ABC");
    expect(texte).not.toContain("0679138278");
    expect(texte).not.toContain("{tel_livreur}");
    // Ni l'intitule ni les deux points ne subsistent.
    for (const ligne of texte.split(String.fromCharCode(10))) {
      expect(ligne.trim().endsWith(":")).toBe(false);
    }
  });

  it("garde une ligne dont un seul champ est rempli", () => {
    // "Commande : {produit} (x{quantite})" survit a une quantite absente,
    // puisque le produit, lui, est la.
    const texte = fillTemplate("Commande : {produit} (x{quantite})", {
      ...ORDER,
      itemCount: undefined,
    });
    expect(texte).toContain("Coffret bijoux");
  });

  it("ne touche jamais une ligne sans champ", () => {
    const texte = fillTemplate("Merci de votre confiance.", ORDER);
    expect(texte).toBe("Merci de votre confiance.");
  });

  it("laisse un champ inconnu tranquille", () => {
    // Un mot-cle mal ecrit doit rester visible pour etre corrige, pas
    // faire disparaitre sa ligne en silence.
    expect(fillTemplate("Code : {inexistant}", ORDER)).toBe("Code : {inexistant}");
  });
});

describe("whatsappAppLink", () => {
  it("s'adresse au programme installe, pas a la page wa.me", () => {
    const lien = whatsappAppLink(ORDER, "Bonjour {prenom}");
    expect(lien.startsWith("whatsapp://send?phone=")).toBe(true);
    expect(lien).not.toContain("wa.me");
  });

  it("porte le meme numero et le meme texte que le lien web", () => {
    const app = new URL(whatsappAppLink(ORDER, "Bonjour {prenom}"));
    const web = new URL(whatsappLink(ORDER, "Bonjour {prenom}"));
    expect(app.searchParams.get("phone")).toBe(web.pathname.slice(1));
    expect(app.searchParams.get("text")).toBe(web.searchParams.get("text"));
  });

  it("ouvre une conversation nue quand il n'y a rien a ecrire", () => {
    expect(whatsappAppChat("0612345678")).toBe(
      "whatsapp://send?phone=212612345678"
    );
  });

  it("sur Android, designe l'application du projet par son paquet", () => {
    const lien = whatsappAppChat("0612345678", "Salam", "business", true);
    expect(lien).toContain("package=com.whatsapp.w4b;");
    expect(lien).toContain("phone=212612345678&text=Salam");
    expect(lien.startsWith("intent://send?")).toBe(true);
    expect(whatsappAppChat("0612345678", undefined, "whatsapp", true)).toContain(
      "package=com.whatsapp;"
    );
  });

  it("ailleurs qu'Android, garde le lien commun", () => {
    expect(whatsappAppChat("0612345678", undefined, "business", false)).toBe(
      "whatsapp://send?phone=212612345678"
    );
  });
});
