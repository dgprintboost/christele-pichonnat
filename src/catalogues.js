// Catalogues affichés sur la carte, modifiables depuis l'espace perso.
// Stockés dans Firestore : document config/catalogues → { items: [{ saison, commentaire, url }] }

export const CATALOGUES_DOC = ["config", "catalogues"];
export const MAX_CATALOGUES = 4;
export const MAX_COMMENTAIRE = 40;

export const SAISONS = {
  printemps: { label: "Printemps", icon: "fa-solid fa-seedling" },
  ete: { label: "Été", icon: "fa-regular fa-sun" },
  automne: { label: "Automne", icon: "fa-solid fa-leaf" },
  hiver: { label: "Hiver", icon: "fa-regular fa-snowflake" },
};

// Utilisés tant que Christele n'a jamais enregistré ses catalogues
export const DEFAULT_CATALOGUES = [
  { saison: "automne", commentaire: "2026", url: "https://elora.cc/automne26" },
  { saison: "hiver", commentaire: "& Weekend", url: "https://elora.cc/hiverwk26" },
];

// Lien accepté : http(s) uniquement (pas de javascript:, data:, …)
export function isValidUrl(value) {
  try {
    const u = new URL(String(value).trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

// Garde seulement les catalogues complets et valides, 4 au maximum
export function cleanCatalogues(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((c) => c && SAISONS[c.saison] && isValidUrl(c.url))
    .slice(0, MAX_CATALOGUES)
    .map((c) => ({
      saison: c.saison,
      commentaire: String(c.commentaire ?? "").trim().slice(0, MAX_COMMENTAIRE),
      url: String(c.url).trim(),
    }));
}

// Tuile identique à celle d'origine (construite en DOM : aucun HTML injecté)
export function tileElement(c, { span = false } = {}) {
  const a = document.createElement("a");
  a.href = c.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.className =
    "group flex flex-col justify-between min-h-[120px] rounded-2xl bg-linen p-4 hover:-translate-y-0.5 hover:bg-sand/60 transition-all" +
    (span ? " col-span-2" : "");

  const icon = document.createElement("i");
  icon.className = `${SAISONS[c.saison].icon} text-rose`;
  icon.setAttribute("aria-hidden", "true");

  const text = document.createElement("div");
  const title = document.createElement("strong");
  title.className = "block font-serif text-[22px] font-semibold leading-none";
  title.textContent = SAISONS[c.saison].label;
  text.append(title);
  if (c.commentaire) {
    const sub = document.createElement("span");
    sub.className = "block font-serif italic text-[17px] text-muted mt-1";
    sub.textContent = c.commentaire;
    text.append(sub);
  }

  a.append(icon, text);
  return a;
}

// Remplit la grille ; un nombre impair → la dernière tuile prend toute la largeur
export function renderTiles(grid, items) {
  grid.replaceChildren(
    ...items.map((c, i) => tileElement(c, { span: items.length % 2 === 1 && i === items.length - 1 })),
  );
}
