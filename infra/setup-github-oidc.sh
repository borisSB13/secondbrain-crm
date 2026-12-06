#!/usr/bin/env bash
# À exécuter UNE FOIS dans Azure Cloud Shell (portal.azure.com › icône « Cloud Shell », mode Bash) :
#   bash <(curl -fsSL https://raw.githubusercontent.com/borisSB13/secondbrain-crm/main/infra/setup-github-oidc.sh)
# ou en collant le contenu du fichier. Il crée l'identité que GitHub Actions utilise pour déployer :
#   - une inscription d'application Entra ID « github-secondbrain-crm » + son service principal ;
#   - un identifiant fédéré pour le dépôt GitHub (branche main) : aucun mot de passe à stocker ;
#   - le rôle Contributor sur le groupe de ressources (suffisant : le Bicep n'attribue aucun rôle par défaut) ;
#   - l'enregistrement des fournisseurs de ressources nécessaires.
# Il affiche à la fin les trois valeurs à mettre dans les secrets GitHub.
set -euo pipefail

SUBSCRIPTION="${SUBSCRIPTION:-sb-sales-tooling}"   # nom ou id de l'abonnement
RG="${RG:-rg-sb-webapp}"
REPO="${REPO:-borisSB13/secondbrain-crm}"
APP_NAME="${APP_NAME:-github-secondbrain-crm}"
# Sujet OIDC présenté par GitHub Actions : le format inclut les ids numériques du propriétaire et du dépôt
# (visibles dans l'erreur AADSTS700213 d'un premier run, ou via l'API GitHub : users/<owner> et repos/<owner>/<repo>).
OIDC_SUBJECT="${OIDC_SUBJECT:-repo:borisSB13@365266065/secondbrain-crm@1485130296:ref:refs/heads/main}"

az account set --subscription "$SUBSCRIPTION"
SUB_ID=$(az account show --query id -o tsv)
TENANT_ID=$(az account show --query tenantId -o tsv)
echo "Abonnement : $SUB_ID · tenant : $TENANT_ID · groupe : $RG"

# 1. Inscription d'application (réutilisée si elle existe déjà)
APP_ID=$(az ad app list --display-name "$APP_NAME" --query "[0].appId" -o tsv)
if [ -z "$APP_ID" ]; then
  APP_ID=$(az ad app create --display-name "$APP_NAME" --query appId -o tsv)
  echo "Application créée : $APP_ID"
else
  echo "Application existante : $APP_ID"
fi
az ad sp show --id "$APP_ID" -o none 2>/dev/null || az ad sp create --id "$APP_ID" -o none
SP_OBJECT_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv)

# 2. Identifiants fédérés GitHub (branche main) : ancien format et format avec ids
add_fed() { # add_fed <nom> <sujet>
  if ! az ad app federated-credential list --id "$APP_ID" --query "[?name=='$1']" -o tsv | grep -q .; then
    az ad app federated-credential create --id "$APP_ID" --parameters "{
      \"name\": \"$1\",
      \"issuer\": \"https://token.actions.githubusercontent.com\",
      \"subject\": \"$2\",
      \"audiences\": [\"api://AzureADTokenExchange\"],
      \"description\": \"GitHub Actions, dépôt $REPO, branche main\"
    }" -o none
    echo "Identifiant fédéré créé ($2)"
  fi
}
add_fed github-main "repo:$REPO:ref:refs/heads/main"
add_fed github-main-ids "$OIDC_SUBJECT"

# 3. Rôle Contributor sur le groupe de ressources. (Owner serait nécessaire seulement avec la variable
#    GitHub ASSIGN_ROLES=true, qui fait attribuer des rôles Azure à l'identité managée de la web app.)
ROLE="${ROLE:-Contributor}"
az group show -n "$RG" -o none
az role assignment create --assignee-object-id "$SP_OBJECT_ID" --assignee-principal-type ServicePrincipal \
  --role "$ROLE" --scope "/subscriptions/$SUB_ID/resourceGroups/$RG" -o none
echo "Rôle $ROLE attribué sur $RG"

# 4. Fournisseurs de ressources utilisés par infra/main.bicep
for ns in Microsoft.CognitiveServices Microsoft.DBforPostgreSQL Microsoft.KeyVault Microsoft.Storage Microsoft.Web Microsoft.Insights Microsoft.OperationalInsights; do
  az provider register -n "$ns" -o none 2>/dev/null || true
done

cat <<MSG

======================================================================
Secrets à créer dans GitHub : https://github.com/$REPO/settings/secrets/actions
  AZURE_CLIENT_ID        = $APP_ID
  AZURE_TENANT_ID        = $TENANT_ID
  AZURE_SUBSCRIPTION_ID  = $SUB_ID
(puis AUTH_GOOGLE_ID et AUTH_GOOGLE_SECRET depuis la console Google Cloud)
======================================================================
MSG
