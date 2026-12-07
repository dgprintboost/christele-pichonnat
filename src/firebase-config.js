// Configuration Firebase lue depuis .env (variables VITE_FIREBASE_*), jamais
// écrite dans le code. Attention : Vite les intègre dans le JS publié, c'est
// normal pour une app web Firebase ; la sécurité repose sur firestore.rules.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Object.values(firebaseConfig).every(
  (v) => typeof v === "string" && v.trim() !== "",
);

// Collection Firestore des demandes de rappel
export const COLLECTION = "demandes";
