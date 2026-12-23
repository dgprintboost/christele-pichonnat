import { firebaseConfig, isFirebaseConfigured, COLLECTION } from "./src/firebase-config.js";
import { CATALOGUES_DOC, DEFAULT_CATALOGUES, cleanCatalogues, renderTiles } from "./src/catalogues.js";

// ".../perso" sans barre finale → ".../perso/" (GitHub Pages le fait seul, pas Vite en local)
if (/\/perso$/.test(location.pathname)) location.replace(`${location.pathname}/${location.search}`);

const toast = document.getElementById("toast");

const PROFILE = {
  firstName: "Christele",
  lastName: "Pichonnat",
  title: "Shopping Planner & Manager",
  company: "Elora",
  phone: "+33684631514",
  shop: "https://www.elora.com/christele-pichonnat",
  instagram: "https://www.instagram.com/christelepichonnat.elora",
  facebook: "https://www.facebook.com/share/1ErKvCGGMk/",
  privilege: "https://www.facebook.com/share/g/1EUCabHL1q/",
};

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("opacity-100", "translate-y-0");
  setTimeout(() => toast.classList.remove("opacity-100", "translate-y-0"), 2000);
}

// Partage natif, repli sur la copie du lien
document.getElementById("shareBtn").onclick = async () => {
  try {
    if (navigator.share) {
      await navigator.share({
        title: `${PROFILE.firstName} ${PROFILE.lastName} — ${PROFILE.company}`,
        text: "Christele Pichonnat — Shopping Planner & Manager Elora",
        url: window.location.href,
      });
    } else {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Lien copié !");
    }
  } catch (e) {
    console.log(e);
  }
};

// Téléchargement vCard : fiche personne (N rempli), la marque en société
document.getElementById("saveBtn").onclick = () => {
  const vcard = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${PROFILE.lastName};${PROFILE.firstName};;;`,
    `FN:${PROFILE.firstName} ${PROFILE.lastName}`,
    `ORG:${PROFILE.company}`,
    `TITLE:${PROFILE.title}`,
    `TEL;TYPE=CELL,VOICE:${PROFILE.phone}`,
    "ADR;TYPE=WORK:;;;;Loiret;;France",
    // URL étiquetées plutôt que X-SOCIALPROFILE : Apple Contacts n'affiche ce
    // dernier que pour les services qu'il connaît, les autres apparaissent vides.
    `item1.URL:${PROFILE.shop}`,
    "item1.X-ABLabel:Boutique Elora",
    `item2.URL:${PROFILE.instagram}`,
    "item2.X-ABLabel:Instagram",
    `item3.URL:${PROFILE.facebook}`,
    "item3.X-ABLabel:Facebook",
    `item4.URL:${PROFILE.privilege}`,
    "item4.X-ABLabel:Espace Privilège",
    "NOTE:Shopping Planner & Manager Elora - Événements mode\\, conseils personnalisés. Loiret • Centre-Val de Loire. Webinaire gratuit chaque lundi 19h-19h30.",
    "END:VCARD",
  ].join("\r\n");

  const blob = new Blob([vcard], { type: "text/vcard;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "christele-pichonnat.vcf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Contact prêt à enregistrer");
};

// ── Demande de rappel → Firestore (collection "demandes") ──────────────────
// Firestore (version lite) est chargé en différé, après l'affichage de la carte.

// Chargé une seule fois (un 2e initializeApp lèverait "duplicate-app")
let firestorePromise;
function loadFirestore() {
  firestorePromise ??= Promise.all([import("firebase/app"), import("firebase/firestore/lite")])
    .then(([{ initializeApp }, fs]) => ({ ...fs, db: fs.getFirestore(initializeApp(firebaseConfig)) }))
    .catch((err) => {
      firestorePromise = undefined;
      throw err;
    });
  return firestorePromise;
}

const leadToggle = document.getElementById("leadToggle");
const leadForm = document.getElementById("leadForm");
const leadError = document.getElementById("leadError");
const leadThanks = document.getElementById("leadThanks");

leadToggle.onclick = () => {
  leadToggle.classList.add("hidden");
  leadToggle.setAttribute("aria-expanded", "true");
  leadForm.classList.remove("hidden");
  leadForm.classList.add("flex");
  leadForm.elements.prenom.focus();
};

function showLeadError(msg) {
  leadError.textContent = msg;
  leadError.classList.remove("hidden");
}

leadForm.onsubmit = async (e) => {
  e.preventDefault();
  leadError.classList.add("hidden");
  const f = leadForm.elements;

  // Robot : le champ piège est rempli → on fait semblant d'accepter
  if (f.site.value) return showThanks();

  const prenom = f.prenom.value.trim();
  const nom = f.nom.value.trim();
  const telephone = f.telephone.value.trim();
  if (!prenom || !nom) return showLeadError("Merci d'indiquer votre prénom et votre nom.");
  if (!/^[+0-9 .()-]{6,25}$/.test(telephone) || telephone.replace(/\D/g, "").length < 6) {
    return showLeadError("Ce numéro de téléphone ne semble pas valide.");
  }
  const email = f.email.value.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return showLeadError("Cette adresse e-mail ne semble pas valide.");
  }
  const adresse = f.adresse.value.trim();
  const codePostal = f.codePostal.value.trim();
  const ville = f.ville.value.trim();
  if (codePostal && !/^[0-9A-Za-z -]{4,10}$/.test(codePostal)) {
    return showLeadError("Ce code postal ne semble pas valide.");
  }
  const naissance = f.naissance.value; // "AAAA-MM-JJ" ou ""
  if (naissance && (naissance < "1900-01-01" || naissance > new Date().toISOString().slice(0, 10))) {
    return showLeadError("Cette date de naissance ne semble pas valide.");
  }
  if (!f.consentement.checked) return showLeadError("Merci de cocher la case d'accord.");
  if (!isFirebaseConfigured) return showLeadError("Le formulaire n'est pas encore activé.");

  const submit = leadForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const { db, collection, addDoc, serverTimestamp } = await loadFirestore();
    await addDoc(collection(db, COLLECTION), {
      prenom,
      nom,
      telephone,
      // Facultatifs : absents du document s'ils sont vides
      ...(email && { email }),
      ...(adresse && { adresse }),
      ...(codePostal && { codePostal }),
      ...(ville && { ville }),
      ...(naissance && { naissance }),
      consentement: true,
      createdAt: serverTimestamp(),
      vu: false,
      ajoute: false,
    });
    showThanks();
  } catch (err) {
    console.error(err);
    showLeadError("L'envoi n'a pas abouti. Réessayez, ou écrivez-moi sur WhatsApp.");
    submit.disabled = false;
  }
};

function showThanks() {
  leadForm.classList.add("hidden");
  leadForm.classList.remove("flex");
  leadThanks.classList.remove("hidden");
}

// ── Catalogues (modifiables depuis l'espace perso) ──────────────────────────
// Affichage immédiat depuis le cache local, puis mise à jour depuis Firestore.
const CATALOGUES_CACHE = "catalogues-v1";
const cataloguesSection = document.getElementById("catalogues");

function showCatalogues(items) {
  renderTiles(document.getElementById("catalogueGrid"), items);
  cataloguesSection.classList.toggle("hidden", items.length === 0);
}

(async () => {
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem(CATALOGUES_CACHE));
  } catch {}
  if (Array.isArray(cached)) showCatalogues(cleanCatalogues(cached));

  if (!isFirebaseConfigured) return showCatalogues(DEFAULT_CATALOGUES);
  try {
    const { db, doc, getDoc } = await loadFirestore();
    const snap = await getDoc(doc(db, ...CATALOGUES_DOC));
    // Jamais enregistrés depuis l'espace perso → catalogues d'origine
    const items = snap.exists() ? cleanCatalogues(snap.data().items) : DEFAULT_CATALOGUES;
    localStorage.setItem(CATALOGUES_CACHE, JSON.stringify(items));
    showCatalogues(items);
  } catch (err) {
    // Hors ligne : on garde le cache s'il existe, sinon rien plutôt qu'un lien périmé
    console.error(err);
  }
})();
