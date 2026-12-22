import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  writeBatch,
  getDoc,
  setDoc,
} from "firebase/firestore";
import { firebaseConfig, isFirebaseConfigured, COLLECTION } from "../src/firebase-config.js";
import { toE164, formatPhone } from "../src/phone.js";
import {
  CATALOGUES_DOC,
  DEFAULT_CATALOGUES,
  MAX_CATALOGUES,
  MAX_COMMENTAIRE,
  SAISONS,
  cleanCatalogues,
  isValidUrl,
  renderTiles,
} from "../src/catalogues.js";

// Durée de conservation annoncée sur la carte (RGPD)
const RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

const $ = (id) => document.getElementById(id);
const views = ["viewLoading", "viewSetup", "viewLogin", "viewApp"];
function show(view) {
  views.forEach((v) => $(v).classList.toggle("hidden", v !== view));
}

function showToast(msg) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.add("opacity-100", "translate-y-0");
  setTimeout(() => toast.classList.remove("opacity-100", "translate-y-0"), 2200);
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

if (!isFirebaseConfigured) {
  show("viewSetup");
} else {
  start();
}

function start() {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  let demandes = [];
  let filter = "all";
  let unsubscribe = null;

  // ── Connexion ────────────────────────────────────────────────────────────
  const loginForm = $("loginForm");
  const loginError = $("loginError");
  const AUTH_ERRORS = {
    "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
    "auth/invalid-email": "Cette adresse e-mail n'est pas valide.",
    "auth/too-many-requests": "Trop de tentatives. Réessayez dans quelques minutes.",
    "auth/network-request-failed": "Pas de connexion internet.",
  };

  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    loginError.classList.add("hidden");
    const btn = loginForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, loginForm.email.value.trim(), loginForm.password.value);
      loginForm.password.value = "";
    } catch (err) {
      loginError.textContent = AUTH_ERRORS[err.code] || "Connexion impossible.";
      loginError.classList.remove("hidden");
    } finally {
      btn.disabled = false;
    }
  };

  $("logoutBtn").onclick = () => signOut(auth);

  onAuthStateChanged(auth, (user) => {
    unsubscribe?.();
    unsubscribe = null;
    if (!user) {
      demandes = [];
      show("viewLogin");
      return;
    }
    show("viewApp");
    listen();
    loadCatalogues();
  });

  // ── Demandes en temps réel (la cloche se met à jour seule) ───────────────
  function listen() {
    const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
    unsubscribe = onSnapshot(
      q,
      (snap) => {
        $("listError").classList.add("hidden");
        demandes = snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: "estimate" });
          return { id: d.id, ...data, date: data.createdAt?.toDate?.() ?? new Date() };
        });
        purgeOld();
        render();
      },
      (err) => {
        console.error(err);
        $("listError").textContent =
          err.code === "permission-denied"
            ? "Ce compte n'a pas accès aux demandes."
            : "Impossible de charger les demandes. Vérifiez la connexion.";
        $("listError").classList.remove("hidden");
      },
    );
  }

  // Suppression automatique au-delà de 12 mois, comme annoncé sur la carte
  function purgeOld() {
    const limit = Date.now() - RETENTION_MS;
    demandes
      .filter((d) => d.date.getTime() < limit)
      .forEach((d) => deleteDoc(doc(db, COLLECTION, d.id)).catch(console.error));
  }

  // ── Affichage ────────────────────────────────────────────────────────────
  const FILTERS = {
    all: () => true,
    new: (d) => !d.vu,
    todo: (d) => !d.ajoute,
    done: (d) => d.ajoute,
  };

  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  function when(date) {
    const minutes = Math.round((date.getTime() - Date.now()) / 60000);
    if (minutes > -1) return "à l'instant";
    if (minutes > -60) return rtf.format(minutes, "minute");
    if (minutes > -24 * 60) return rtf.format(Math.round(minutes / 60), "hour");
    if (minutes > -7 * 24 * 60) return rtf.format(Math.round(minutes / 1440), "day");
    return dateFmt.format(date);
  }

  function render() {
    // Compteurs des filtres et de la cloche
    for (const [key, test] of Object.entries(FILTERS)) {
      const n = demandes.filter(test).length;
      document.querySelector(`[data-count="${key}"]`).textContent = n ? `· ${n}` : "";
    }
    document.querySelectorAll("[data-filter]").forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.filter === filter)),
    );

    const unseen = demandes.filter((d) => !d.vu).length;
    const badge = $("bellBadge");
    badge.textContent = unseen > 99 ? "99+" : String(unseen);
    badge.classList.toggle("hidden", unseen === 0);
    $("bellBtn").setAttribute("aria-label", unseen ? `${unseen} nouvelle(s) demande(s)` : "Aucune nouvelle demande");
    document.title = unseen ? `(${unseen}) Mes contacts` : "Mes contacts";

    $("newBar").classList.toggle("hidden", unseen === 0);
    $("newBarText").textContent =
      unseen === 1 ? "1 nouvelle demande" : `${unseen} nouvelles demandes`;

    const items = demandes.filter(FILTERS[filter]);
    $("emptyState").classList.toggle("hidden", items.length > 0);
    $("list").innerHTML = items.map(cardHtml).join("");
  }

  // "12 rue X, 45000 Orléans" (parties absentes ignorées)
  const postal = (d) =>
    [d.adresse, [d.codePostal, d.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  // "1985-03-14" → "14 mars 1985 (41 ans)"
  function birthday(iso) {
    const [y, m, day] = iso.split("-").map(Number);
    const date = new Date(y, m - 1, day);
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now < new Date(now.getFullYear(), m - 1, day)) age--;
    return `${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(date)} (${age} ans)`;
  }

  function cardHtml(d) {
    const name = escapeHtml(`${d.prenom} ${d.nom}`);
    const status = d.ajoute
      ? `<button type="button" data-action="toggle" class="pill bg-emerald-50 text-emerald-800 border-emerald-200"><span class="w-2 h-2 rounded-full bg-emerald-600"></span>Ajouté à mes contacts</button>`
      : `<button type="button" data-action="toggle" class="pill bg-amber-50 text-amber-800 border-amber-200"><span class="w-2 h-2 rounded-full bg-amber-500"></span>Pas encore ajouté</button>`;
    return `
      <li data-id="${escapeHtml(d.id)}" class="relative bg-white rounded-2xl border ${d.vu ? "border-sand/70" : "border-rose/50 ring-1 ring-rose/20"} p-4 shadow-sm">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="font-serif text-[22px] font-semibold leading-tight truncate">${name}</p>
            <a href="tel:${escapeHtml(toE164(d.telephone))}" data-action="seen" class="block text-[14px] text-muted hover:text-ink">${escapeHtml(formatPhone(d.telephone))}</a>
            ${d.email ? `<a href="mailto:${escapeHtml(d.email)}" data-action="seen" class="block text-[14px] text-muted hover:text-ink truncate"><i class="fa-regular fa-envelope text-[11px] mr-1.5" aria-hidden="true"></i>${escapeHtml(d.email)}</a>` : ""}
            ${d.naissance ? `<p class="text-[13px] text-muted mt-0.5"><i class="fa-solid fa-cake-candles text-[11px] mr-1.5" aria-hidden="true"></i>${escapeHtml(birthday(d.naissance))}</p>` : ""}
            ${postal(d) ? `<a href="https://maps.apple.com/?q=${encodeURIComponent(postal(d))}" target="_blank" rel="noopener noreferrer" data-action="seen" class="block text-[13px] text-muted hover:text-ink leading-snug mt-0.5"><i class="fa-solid fa-location-dot text-[11px] mr-1.5" aria-hidden="true"></i>${escapeHtml(postal(d))}</a>` : ""}
          </div>
          <div class="shrink-0 text-right">
            ${d.vu ? "" : `<span class="inline-block text-[9px] font-semibold uppercase tracking-[0.2em] text-white bg-rose rounded-full px-2 py-0.5 mb-1">Nouveau</span><br>`}
            <span class="text-[11px] text-muted">${escapeHtml(when(d.date))}</span>
          </div>
        </div>
        <div class="mt-3">${status}</div>
        <div class="mt-3 grid grid-cols-[1fr_auto_auto_auto] gap-2">
          <button type="button" data-action="vcard" class="flex items-center justify-center gap-2 bg-ink text-white rounded-full py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] hover:bg-black transition-colors">
            <i class="fa-regular fa-address-card" aria-hidden="true"></i>${d.ajoute ? "Rajouter" : "Ajouter à mes contacts"}
          </button>
          <a href="tel:${escapeHtml(toE164(d.telephone))}" data-action="seen" aria-label="Appeler" class="icon-btn"><i class="fa-solid fa-phone" aria-hidden="true"></i></a>
          <a href="https://wa.me/${escapeHtml(toE164(d.telephone).replace("+", ""))}" target="_blank" rel="noopener noreferrer" data-action="seen" aria-label="WhatsApp" class="icon-btn"><i class="fa-brands fa-whatsapp text-lg" aria-hidden="true"></i></a>
          <button type="button" data-action="delete" aria-label="Supprimer" class="icon-btn hover:!text-rose hover:!border-rose"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>
        </div>
      </li>`;
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  const update = (id, data) => updateDoc(doc(db, COLLECTION, id), data).catch((err) => {
    console.error(err);
    showToast("La modification n'a pas été enregistrée.");
  });

  $("list").onclick = async (e) => {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    const li = el.closest("li");
    const d = demandes.find((x) => x.id === li.dataset.id);
    if (!d) return;

    switch (el.dataset.action) {
      case "seen":
        if (!d.vu) update(d.id, { vu: true });
        break;
      case "vcard":
        downloadVcard(d);
        update(d.id, { vu: true, ajoute: true });
        break;
      case "toggle":
        update(d.id, { vu: true, ajoute: !d.ajoute });
        break;
      case "delete":
        if (confirm(`Supprimer la demande de ${d.prenom} ${d.nom} ?`)) {
          deleteDoc(doc(db, COLLECTION, d.id)).catch(() => showToast("Suppression impossible."));
        }
        break;
    }
  };

  document.querySelectorAll("[data-filter]").forEach((b) => {
    b.onclick = () => {
      filter = b.dataset.filter;
      render();
    };
  });

  // La cloche ouvre les nouvelles demandes
  $("bellBtn").onclick = () => {
    filter = "new";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  $("markAllSeen").onclick = () => {
    const batch = writeBatch(db);
    demandes.filter((d) => !d.vu).forEach((d) => batch.update(doc(db, COLLECTION, d.id), { vu: true }));
    batch.commit().catch(() => showToast("La modification n'a pas été enregistrée."));
    if (filter === "new") filter = "all";
  };

  // ── Onglets ──────────────────────────────────────────────────────────────
  function selectTab(tab) {
    document.querySelectorAll("[data-tab]").forEach((b) =>
      b.setAttribute("aria-selected", String(b.dataset.tab === tab)),
    );
    $("tabDemandes").classList.toggle("hidden", tab !== "demandes");
    $("filters").classList.toggle("hidden", tab !== "demandes");
    $("tabCatalogues").classList.toggle("hidden", tab !== "catalogues");
  }
  document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => selectTab(b.dataset.tab)));
  selectTab("demandes");
  // La cloche ramène aux demandes
  $("bellBtn").addEventListener("click", () => selectTab("demandes"));

  // ── Catalogues de la carte (config/catalogues) ───────────────────────────
  let catalogues = []; // brouillon en cours d'édition
  let catDirty = false;
  const catList = $("catList");

  async function loadCatalogues() {
    try {
      const snap = await getDoc(doc(db, ...CATALOGUES_DOC));
      catalogues = snap.exists() ? cleanCatalogues(snap.data().items) : DEFAULT_CATALOGUES.map((c) => ({ ...c }));
    } catch (err) {
      console.error(err);
      catalogues = [];
      showCatError("Impossible de charger les catalogues.");
    }
    catDirty = false;
    renderCatEditor();
  }

  function showCatError(msg) {
    $("catError").textContent = msg;
    $("catError").classList.toggle("hidden", !msg);
  }

  function catRowHtml(c, i) {
    const options = Object.entries(SAISONS)
      .map(([k, v]) => `<option value="${k}"${k === c.saison ? " selected" : ""}>${v.label}</option>`)
      .join("");
    const urlInvalid = c.url !== "" && !isValidUrl(c.url);
    return `
      <li data-index="${i}" class="bg-white rounded-2xl border border-sand/70 p-4 flex flex-col gap-3">
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-semibold uppercase tracking-[0.24em] text-muted">Catalogue ${i + 1}</span>
          <div class="flex gap-1.5">
            <button type="button" data-cat="up" aria-label="Monter" class="icon-btn !w-8 !h-8 text-[12px]" ${i === 0 ? "disabled" : ""}><i class="fa-solid fa-arrow-up" aria-hidden="true"></i></button>
            <button type="button" data-cat="down" aria-label="Descendre" class="icon-btn !w-8 !h-8 text-[12px]" ${i === catalogues.length - 1 ? "disabled" : ""}><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button>
            <button type="button" data-cat="remove" aria-label="Supprimer ce catalogue" class="icon-btn !w-8 !h-8 text-[12px] hover:!text-rose hover:!border-rose"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>
          </div>
        </div>
        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2">
          <label class="flex flex-col gap-1 min-w-0">
            <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">Saison</span>
            <select data-field="saison" class="cat-field appearance-none">${options}</select>
          </label>
          <label class="flex flex-col gap-1 min-w-0">
            <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">Commentaire <span class="normal-case tracking-normal font-normal">(facultatif)</span></span>
            <input data-field="commentaire" maxlength="${MAX_COMMENTAIRE}" placeholder="2026, & Weekend…" value="${escapeHtml(c.commentaire)}" class="cat-field">
          </label>
        </div>
        <label class="flex flex-col gap-1 min-w-0">
          <span class="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">Lien du catalogue</span>
          <input data-field="url" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://elora.cc/…" value="${escapeHtml(c.url)}" class="cat-field ${urlInvalid || c.url === "" ? "!border-rose/60" : ""}">
        </label>
      </li>`;
  }

  function renderCatEditor() {
    catList.innerHTML = catalogues.map(catRowHtml).join("");
    $("catAdd").disabled = catalogues.length >= MAX_CATALOGUES;
    renderCatPreview();
  }

  // L'aperçu n'affiche que les catalogues complets, comme la carte
  function renderCatPreview() {
    const valid = cleanCatalogues(catalogues);
    renderTiles($("catPreview"), valid);
    $("catPreview").classList.toggle("hidden", valid.length === 0);
    $("catPreviewEmpty").classList.toggle("hidden", valid.length > 0);
  }

  $("catAdd").onclick = () => {
    if (catalogues.length >= MAX_CATALOGUES) return;
    catalogues.push({ saison: "printemps", commentaire: "", url: "" });
    catDirty = true;
    renderCatEditor();
    catList.querySelector("li:last-child [data-field=url]")?.focus();
  };

  // Saisie : on met à jour le brouillon sans tout redessiner (garde le focus)
  catList.addEventListener("input", (e) => {
    const field = e.target.dataset.field;
    const li = e.target.closest("li");
    if (!field || !li) return;
    catalogues[Number(li.dataset.index)][field] = e.target.value;
    catDirty = true;
    if (field === "url") {
      const v = e.target.value.trim();
      e.target.classList.toggle("!border-rose/60", v === "" || !isValidUrl(v));
    }
    showCatError("");
    renderCatPreview();
  });

  catList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    const i = Number(btn.closest("li").dataset.index);
    if (btn.dataset.cat === "remove") catalogues.splice(i, 1);
    if (btn.dataset.cat === "up" && i > 0) [catalogues[i - 1], catalogues[i]] = [catalogues[i], catalogues[i - 1]];
    if (btn.dataset.cat === "down" && i < catalogues.length - 1)
      [catalogues[i + 1], catalogues[i]] = [catalogues[i], catalogues[i + 1]];
    catDirty = true;
    renderCatEditor();
  });

  $("catForm").onsubmit = async (e) => {
    e.preventDefault();
    // Une case sans lien valide n'a pas lieu d'exister : on bloque l'enregistrement
    const bad = catalogues.findIndex((c) => !isValidUrl(c.url));
    if (bad !== -1) {
      showCatError(`Le catalogue ${bad + 1} n'a pas de lien valide (il doit commencer par https://). Corrigez-le ou supprimez-le.`);
      catList.querySelectorAll("[data-field=url]")[bad]?.focus();
      return;
    }
    const items = cleanCatalogues(catalogues);
    const btn = $("catSave");
    btn.disabled = true;
    try {
      await setDoc(doc(db, ...CATALOGUES_DOC), { items });
      catalogues = items.map((c) => ({ ...c }));
      catDirty = false;
      renderCatEditor();
      showToast(items.length ? "Catalogues enregistrés" : "Rubrique catalogues retirée de la carte");
    } catch (err) {
      console.error(err);
      showCatError("L'enregistrement n'a pas abouti.");
    } finally {
      btn.disabled = false;
    }
  };

  // Évite de perdre des modifications non enregistrées
  addEventListener("beforeunload", (e) => {
    if (catDirty) e.preventDefault();
  });

  // ── Fiche contact Apple (vCard) ──────────────────────────────────────────
  const vEscape = (s) => String(s).replace(/\\/g, "\\\\").replace(/[,;]/g, "\\$&").replace(/\r?\n/g, " ");

  function downloadVcard(d) {
    const received = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(d.date);
    const vcard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${vEscape(d.nom)};${vEscape(d.prenom)};;;`,
      `FN:${vEscape(`${d.prenom} ${d.nom}`)}`,
      `TEL;TYPE=CELL,VOICE:${toE164(d.telephone)}`,
      ...(d.naissance ? [`BDAY:${d.naissance}`] : []),
      ...(d.email ? [`EMAIL;TYPE=INTERNET:${vEscape(d.email)}`] : []),
      ...(d.adresse || d.codePostal || d.ville
        ? [`ADR;TYPE=HOME:;;${vEscape(d.adresse ?? "")};${vEscape(d.ville ?? "")};;${vEscape(d.codePostal ?? "")};France`]
        : []),
      `NOTE:${vEscape(`Cliente Elora — demande reçue via ma carte le ${received}.`)}`,
      "END:VCARD",
    ].join("\r\n");

    const blob = new Blob([vcard], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${`${d.prenom}-${d.nom}`.toLowerCase().replace(/[^a-z0-9à-ÿ-]+/gi, "-")}.vcf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
