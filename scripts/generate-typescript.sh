#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# openapi-typescript est une devDependency : on installe les deps si besoin,
# sinon npx propose un téléchargement interactif dont le prompt finirait dans schema.ts.
if [ ! -x typescript/node_modules/.bin/openapi-typescript ]; then
  echo "openapi-typescript absent, installation des dépendances (npm ci)…" >&2
  (cd typescript && npm ci)
fi

out=typescript/src/models/schema.ts
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

{
  echo "// Généré par scripts/generate-typescript.sh à partir de openapi/schema.yaml — ne pas éditer à la main."
  (cd typescript && npx --no-install openapi-typescript ../openapi/schema.yaml)
} > "$tmp"

# On n'écrase le fichier qu'une fois la génération réussie.
mv "$tmp" "$out"
trap - EXIT
