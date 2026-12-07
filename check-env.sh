#!/bin/sh
# Vérifie que .env est rempli SANS afficher les valeurs.
cd "$(dirname "$0")" || exit 1
[ -f .env ] || { echo "✗ .env introuvable"; exit 1; }
ok=0
for k in API_KEY AUTH_DOMAIN PROJECT_ID APP_ID; do
  v=$(grep -E "^VITE_FIREBASE_${k}=" .env | head -1 | cut -d= -f2-)
  if [ -z "$v" ]; then echo "✗ VITE_FIREBASE_${k} vide"; ok=1
  elif printf '%s' "$v" | grep -qE '["'"'"',]|^ | $'; then echo "⚠ VITE_FIREBASE_${k} contient guillemet, virgule ou espace"; ok=1
  else echo "✓ VITE_FIREBASE_${k} (${#v} caractères)"; fi
done
exit $ok
