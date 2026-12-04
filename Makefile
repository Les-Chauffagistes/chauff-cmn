# Point d'entrée unique pour le dev local. Les cibles reprennent les jobs de .github/workflows/checks.yml.

VENV   ?= venv
PYTHON ?= python3
BIN    := $(VENV)/bin
TS     := typescript

# Les scripts trouvent datamodel-codegen dans le venv. Le make 3.81 de macOS n'applique pas
# ce PATH aux commandes lancées directement, d'où les chemins $(BIN)/… explicites ailleurs.
export PATH := $(CURDIR)/$(BIN):$(PATH)

.DEFAULT_GOAL := help
.PHONY: help install generate generate-python generate-typescript check-generated \
        lint typecheck test test-python test-typescript check clean

help: ## Liste les cibles disponibles
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

# --- Installation -----------------------------------------------------------

$(BIN)/python:
	$(PYTHON) -m venv $(VENV)

$(BIN)/.installed: $(BIN)/python requirements-dev.txt python/pyproject.toml
	$(BIN)/pip install -r requirements-dev.txt -e "./python[dev]"
	@touch $@

$(TS)/node_modules/.package-lock.json: $(TS)/package.json $(TS)/package-lock.json
	cd $(TS) && npm ci

install: $(BIN)/.installed $(TS)/node_modules/.package-lock.json ## Installe les dépendances Python (venv) et TypeScript

# --- Génération depuis openapi/schema.yaml ----------------------------------

generate: generate-python generate-typescript ## Régénère les modèles Python et TypeScript

generate-python: $(BIN)/.installed ## Régénère les modèles Pydantic
	bash scripts/generate-python.sh

generate-typescript: $(TS)/node_modules/.package-lock.json ## Régénère les types TypeScript
	bash scripts/generate-typescript.sh

check-generated: generate ## Échoue si le code généré n'est pas à jour avec le schéma
	git diff --exit-code -- python/src/chauff_cmn/models $(TS)/src/models

# --- Qualité ----------------------------------------------------------------

lint: ## Lint du schéma OpenAPI (spectral)
	npx --yes @stoplight/spectral-cli lint openapi/schema.yaml --ruleset .spectral.yaml

typecheck: $(TS)/node_modules/.package-lock.json ## Typecheck TypeScript
	cd $(TS) && npm run typecheck

test-python: $(BIN)/.installed ## Tests Python
	$(BIN)/pytest python/tests

test-typescript: $(TS)/node_modules/.package-lock.json ## Tests TypeScript
	cd $(TS) && npm test

test: test-python test-typescript ## Tous les tests

check: lint check-generated typecheck test ## Tout ce que la CI vérifie

clean: ## Supprime le venv, node_modules et les artefacts de build
	rm -rf $(VENV) $(TS)/node_modules $(TS)/dist python/dist
