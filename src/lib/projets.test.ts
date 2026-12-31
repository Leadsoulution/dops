import { describe, expect, it } from "vitest";
import {
  estCouleur,
  lireBascule,
  projetALaDate,
  projetDeLaSource,
  projetParDefaut,
  projetsCouverts,
  whatsappDuProjet,
} from "./projets";

const P = (id: string, actif = true) => ({ id, nom: id, couleur: "#2563eb", actif });

describe("projetDeLaSource", () => {
  it("garde le projet d'une source s'il existe", () => {
    expect(projetDeLaSource("b", [P("a"), P("b")])).toBe("b");
  });
  it("ignore un projet supprime ou une valeur fantaisiste", () => {
    expect(projetDeLaSource("z", [P("a")])).toBeUndefined();
    expect(projetDeLaSource(42, [P("a")])).toBeUndefined();
    expect(projetDeLaSource(undefined, [P("a")])).toBeUndefined();
  });
});

describe("projetParDefaut", () => {
  it("prend le premier projet actif, comme la base", () => {
    expect(projetParDefaut([P("a", false), P("b"), P("c")])).toBe("b");
  });
  it("se rabat sur le premier quand aucun n'est actif", () => {
    expect(projetParDefaut([P("a", false)])).toBe("a");
    expect(projetParDefaut([])).toBeUndefined();
  });
});

describe("estCouleur", () => {
  it("n'accepte qu'une couleur #rrggbb", () => {
    expect(estCouleur("#16a34a")).toBe(true);
    expect(estCouleur("red")).toBe(false);
    expect(estCouleur("#fff")).toBe(false);
  });
});

describe("projetsCouverts", () => {
  const tous = [{ ...P("loora"), central: true }, P("carolina"), P("autre")];
  it("le projet central couvre tous les projets", () => {
    expect(projetsCouverts(["loora"], tous)).toEqual(["loora", "carolina", "autre"]);
  });
  it("un autre projet ne couvre que lui-meme", () => {
    expect(projetsCouverts(["carolina"], tous)).toEqual(["carolina"]);
    expect(projetsCouverts([], tous)).toEqual([]);
  });
  it("sans projet central, rien ne s'etend", () => {
    expect(projetsCouverts(["a"], [P("a"), P("b")])).toEqual(["a"]);
  });
});

describe("projetALaDate", () => {
  const projets = [{ id: "loora" }, { id: "carolina" }];
  const bascule = { projetId: "carolina", depuis: "2027-01-01" };
  // Le Maroc est a UTC+1 : minuit au Maroc = 23:00 UTC la veille.
  const t = (iso: string) => new Date(iso);

  it("garde le projet de la source avant la date", () => {
    expect(projetALaDate(t("2026-12-31T22:59:00Z"), "loora", bascule, projets)).toBe("loora");
  });

  it("passe au projet de la bascule a partir de minuit, heure du Maroc", () => {
    expect(projetALaDate(t("2026-12-31T23:00:05Z"), "loora", bascule, projets)).toBe("carolina");
    expect(projetALaDate(t("2027-03-10T12:00:00Z"), "loora", bascule, projets)).toBe("carolina");
  });

  it("tient compte de l'heure quand la bascule en a une", () => {
    const midi = { projetId: "carolina", depuis: "2026-12-31T12:00" };
    // 11:35 UTC = 12:35 au Maroc : apres midi.
    expect(projetALaDate(t("2026-12-31T11:35:00Z"), "loora", midi, projets)).toBe("carolina");
    // 10:59 UTC = 11:59 au Maroc : avant.
    expect(projetALaDate(t("2026-12-31T10:59:00Z"), "loora", midi, projets)).toBe("loora");
  });

  it("ignore une bascule vers un projet disparu", () => {
    expect(
      projetALaDate(t("2027-02-01T10:00:00Z"), "loora", { projetId: "x", depuis: "2027-01-01" }, projets)
    ).toBe("loora");
  });

  it("sans bascule, rien ne change", () => {
    expect(projetALaDate(t("2027-02-01T10:00:00Z"), "loora", undefined, projets)).toBe("loora");
  });
});

describe("lireBascule", () => {
  it("n'accepte qu'un projet et un jour valides", () => {
    expect(lireBascule({ projetId: "p", depuis: "2027-01-01" })).toEqual({ projetId: "p", depuis: "2027-01-01" });
    expect(lireBascule({ projetId: "p", depuis: "2026-12-31T12:00" })).toEqual({ projetId: "p", depuis: "2026-12-31T12:00" });
    expect(lireBascule({ projetId: "p", depuis: "2026-12-31T25:00" })).toBeUndefined();
    expect(lireBascule({ projetId: "p", depuis: "01/01/2027" })).toBeUndefined();
    expect(lireBascule(null)).toBeUndefined();
  });
});

describe("whatsappDuProjet", () => {
  it("prend l'application du projet, WhatsApp a defaut", () => {
    const projets = [
      { id: "a", nom: "A", couleur: "#000000", actif: true, whatsappApp: "business" as const },
      { id: "b", nom: "B", couleur: "#000000", actif: true },
    ];
    expect(whatsappDuProjet("a", projets)).toBe("business");
    expect(whatsappDuProjet("b", projets)).toBe("whatsapp");
    expect(whatsappDuProjet(undefined, projets)).toBe("whatsapp");
  });
});
