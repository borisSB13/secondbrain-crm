// SecondBrain CRM : infrastructure Azure (groupe de ressources existant rg-sb-webapp).
// Déployé par .github/workflows/deploy.yml : az deployment group create -f infra/main.bicep
targetScope = 'resourceGroup'

@description('Région (swedencentral : seule région UE pour les modèles Claude « hébergés sur Azure »).')
param location string = resourceGroup().location
@description('Suffixe des ressources nommées globalement (stockage, Key Vault, PostgreSQL, Foundry).')
param suffix string = 'sbcrm'
@description('Nom de la web app (existante, réutilisée).')
param webAppName string = 'sb-sales-webapp'

@secure()
param pgAdminPassword string
@secure()
param authSecret string
@secure()
param tokenEncryptionKey string
@secure()
param authGoogleId string = ''
@secure()
param authGoogleSecret string = ''
@secure()
param notionToken string = ''
@secure()
param fullenrichApiKey string = ''
@secure()
param granolaWebhookSecret string = ''
@secure()
param unipileApiKey string = ''
@secure()
param unipileDsn string = ''
@secure()
param unipileWebhookSecret string = ''

@description('Version du modèle Claude : 2 = hébergé sur Azure, 1 = hébergé chez Anthropic.')
param claudeModelVersion string = '2'
@description('Capacité des déploiements Claude (milliers de tokens par minute).')
param claudeCapacity int = 50
@description('Attribuer les rôles Azure à l’identité managée de la web app (exige Owner pour l’identité de déploiement). Sinon : clés de compte (stockage, Foundry) conservées dans le Key Vault.')
param assignRoles bool = false
@description('Taille de calcul PostgreSQL (Burstable : Standard_B1ms, Standard_B2s… ; GeneralPurpose : Standard_D2ds_v5…). Variable GitHub PG_SKU.')
param pgSkuName string = 'Standard_B1ms'
@description('Région de PostgreSQL (variable GitHub PG_LOCATION) : westeurope par défaut, swedencentral manquant de capacité Burstable à la création.')
param pgLocation string = 'westeurope'
@description('Déployer aussi claude-opus-5-5 (en plus de Haiku, qui sert à tous les niveaux). false par défaut : Haiku 5.5 partout.')
param deployOpus bool = false
param modelProviderOrganization string = 'SecondBrain'
param modelProviderCountryCode string = 'FR'
param modelProviderIndustry string = 'technology'
@description('Utilisateurs autorisés tant que la table users est vide : BL=<email>,PM=<email> (variable GitHub SBCRM_USERS).')
param sbcrmUsers string = ''

// Noms globaux (stockage, Key Vault, PostgreSQL) : suffixe unique dérivé du groupe de ressources, car « stsbcrm » était déjà pris.
var uniq = take(uniqueString(resourceGroup().id), 6)
// Le nom du serveur PostgreSQL inclut sa région : ARM garde la trace d'un serveur dont la création a échoué et refuse le même nom ailleurs.
var pgName = 'pg-${suffix}-${uniq}-${pgLocation}'
var kvName = 'kv-${suffix}-${uniq}'
var stName = take(replace('st${suffix}${uniq}', '-', ''), 24)
var aiName = 'ai-${suffix}'
var planName = 'asp-${suffix}'
var pgDbName = 'sbcrm'
var pgAdmin = 'sbcrm'
var kvRef = 'https://${kvName}${environment().suffixes.keyvaultDns}/secrets/'
var roleBlobContributor = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029c9fe')
var roleCognitiveUser = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'a97b65f3-24c7-4388-baec-2e87135dc908')

// ---------- Observabilité ----------
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${suffix}'
  location: location
  properties: { sku: { name: 'PerGB2018' }, retentionInDays: 30 }
}
resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${suffix}'
  location: location
  kind: 'web'
  properties: { Application_Type: 'web', WorkspaceResourceId: logs.id }
}

// ---------- Stockage (photos d’événements, exports hebdo, archives d’imports) ----------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: stName
  location: location
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: { allowBlobPublicAccess: false, allowSharedKeyAccess: !assignRoles, minimumTlsVersion: 'TLS1_2', supportsHttpsTrafficOnly: true }
}
resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = { parent: storage, name: 'default' }
resource containers 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = [for c in ['event-photos', 'exports', 'imports']: { parent: blobService, name: c }]

// ---------- PostgreSQL Flexible Server ----------
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: pgName
  location: pgLocation
  sku: { name: pgSkuName, tier: startsWith(pgSkuName, 'Standard_B') ? 'Burstable' : (startsWith(pgSkuName, 'Standard_E') ? 'MemoryOptimized' : 'GeneralPurpose') }
  properties: {
    version: '16'
    administratorLogin: pgAdmin
    administratorLoginPassword: pgAdminPassword
    storage: { storageSizeGB: 32, autoGrow: 'Enabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    authConfig: { passwordAuth: 'Enabled', activeDirectoryAuth: 'Disabled' }
  }
}
resource pgDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = { parent: pg, name: pgDbName, properties: { charset: 'UTF8', collation: 'en_US.utf8' } }
resource pgFirewallAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = { parent: pg, name: 'AllowAzureServices', properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' } }

// ---------- Azure AI Foundry (Claude) ----------
resource foundry 'Microsoft.CognitiveServices/accounts@2025-10-01-preview' = {
  name: aiName
  location: location
  kind: 'AIServices'
  sku: { name: 'S0' }
  identity: { type: 'SystemAssigned' }
  properties: { customSubDomainName: aiName, allowProjectManagement: true, publicNetworkAccess: 'Enabled', disableLocalAuth: false }
}
resource foundryProject 'Microsoft.CognitiveServices/accounts/projects@2025-10-01-preview' = {
  parent: foundry
  name: 'crm'
  location: location
  identity: { type: 'SystemAssigned' }
  properties: { displayName: 'SecondBrain CRM' }
}
resource haiku 'Microsoft.CognitiveServices/accounts/deployments@2025-10-01-preview' = {
  parent: foundry
  name: 'claude-haiku-5-5'
  sku: { name: 'GlobalStandard', capacity: claudeCapacity }
  properties: {
    model: { format: 'Anthropic', name: 'claude-haiku-5-5', version: claudeModelVersion }
    modelProviderData: { organizationName: modelProviderOrganization, countryCode: modelProviderCountryCode, industry: modelProviderIndustry }
    raiPolicyName: 'Microsoft.DefaultV2'
  }
  // Une seule opération à la fois sur le compte Foundry : après le projet.
  dependsOn: [foundryProject]
}
resource opus 'Microsoft.CognitiveServices/accounts/deployments@2025-10-01-preview' = if (deployOpus) {
  parent: foundry
  name: 'claude-opus-5-5'
  sku: { name: 'GlobalStandard', capacity: claudeCapacity }
  properties: {
    model: { format: 'Anthropic', name: 'claude-opus-5-5', version: claudeModelVersion }
    modelProviderData: { organizationName: modelProviderOrganization, countryCode: modelProviderCountryCode, industry: modelProviderIndustry }
    raiPolicyName: 'Microsoft.DefaultV2'
  }
  dependsOn: [haiku]
}

// ---------- App Service ----------
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: planName
  location: location
  kind: 'linux'
  sku: { name: 'B1', tier: 'Basic' }
  properties: { reserved: true }
}
resource web 'Microsoft.Web/sites@2023-12-01' = {
  name: webAppName
  location: location
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      appCommandLine: 'node apps/web/server.js'
      alwaysOn: true
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
      healthCheckPath: '/connexion'
    }
  }
}

// Réglages d’application (après le Key Vault : les références @Microsoft.KeyVault exigent la policy sur l’identité)
resource webSettings 'Microsoft.Web/sites/config@2023-12-01' = {
  parent: web
  name: 'appsettings'
  properties: {
    NODE_ENV: 'production'
    HOSTNAME: '0.0.0.0'
    PORT: '8080'
    WEBSITES_PORT: '8080'
    SCM_DO_BUILD_DURING_DEPLOYMENT: 'false'
    WEBSITE_RUN_FROM_PACKAGE: '1'
    AUTH_URL: 'https://${webAppName}.azurewebsites.net'
    AUTH_TRUST_HOST: 'true'
    DATABASE_URL: '@Microsoft.KeyVault(SecretUri=${kvRef}database-url/)'
    AUTH_SECRET: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-secret/)'
    TOKEN_ENCRYPTION_KEY: '@Microsoft.KeyVault(SecretUri=${kvRef}token-encryption-key/)'
    AUTH_GOOGLE_ID: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-google-id/)'
    AUTH_GOOGLE_SECRET: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-google-secret/)'
    NOTION_TOKEN: '@Microsoft.KeyVault(SecretUri=${kvRef}notion-token/)'
    FULLENRICH_API_KEY: '@Microsoft.KeyVault(SecretUri=${kvRef}fullenrich-api-key/)'
    GRANOLA_WEBHOOK_SECRET: '@Microsoft.KeyVault(SecretUri=${kvRef}granola-webhook-secret/)'
    UNIPILE_API_KEY: '@Microsoft.KeyVault(SecretUri=${kvRef}unipile-api-key/)'
    UNIPILE_DSN: '@Microsoft.KeyVault(SecretUri=${kvRef}unipile-dsn/)'
    UNIPILE_WEBHOOK_SECRET: '@Microsoft.KeyVault(SecretUri=${kvRef}unipile-webhook-secret/)'
    AI_PROVIDER: 'azure-foundry'
    AZURE_FOUNDRY_ENDPOINT: 'https://${aiName}.services.ai.azure.com/anthropic'
    AI_MODEL_FAST: 'claude-haiku-5-5'
    AI_MODEL_DEFAULT: 'claude-haiku-5-5'
    AI_MODEL_SMART: 'claude-haiku-5-5'
    AZURE_STORAGE_ACCOUNT: storage.name
    AZURE_STORAGE_CONNECTION_STRING: assignRoles ? '' : '@Microsoft.KeyVault(SecretUri=${kvRef}storage-connection-string/)'
    AZURE_FOUNDRY_API_KEY: assignRoles ? '' : '@Microsoft.KeyVault(SecretUri=${kvRef}foundry-api-key/)'
    APPLICATIONINSIGHTS_CONNECTION_STRING: appInsights.properties.ConnectionString
    SBCRM_USERS: sbcrmUsers
  }
  dependsOn: [kvSecrets]
}

// ---------- Key Vault ----------
resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: kvName
  location: location
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    // Access policies (et non RBAC) : aucune attribution de rôle nécessaire pour lire les secrets.
    enableRbacAuthorization: false
    accessPolicies: [
      { tenantId: subscription().tenantId, objectId: deployer().objectId, permissions: { secrets: ['get', 'list', 'set'] } }
      { tenantId: subscription().tenantId, objectId: web.identity.principalId, permissions: { secrets: ['get', 'list'] } }
    ]
  }
}
// Noms (connus au départ) et valeurs (calculées pendant le déploiement) séparés : exigé par la boucle de ressources.
var secretNames = ['pg-admin-password', 'database-url', 'auth-secret', 'token-encryption-key', 'auth-google-id', 'auth-google-secret', 'notion-token', 'fullenrich-api-key', 'granola-webhook-secret', 'storage-connection-string', 'foundry-api-key']
var secretValues = {
  'pg-admin-password': pgAdminPassword
  'database-url': 'postgresql://${pgAdmin}:${uriComponent(pgAdminPassword)}@${pg.properties.fullyQualifiedDomainName}:5432/${pgDbName}?sslmode=require'
  'auth-secret': authSecret
  'token-encryption-key': tokenEncryptionKey
  'auth-google-id': empty(authGoogleId) ? '-' : authGoogleId
  'auth-google-secret': empty(authGoogleSecret) ? '-' : authGoogleSecret
  'notion-token': empty(notionToken) ? '-' : notionToken
  'fullenrich-api-key': empty(fullenrichApiKey) ? '-' : fullenrichApiKey
  'granola-webhook-secret': empty(granolaWebhookSecret) ? '-' : granolaWebhookSecret
  'unipile-api-key': empty(unipileApiKey) ? '-' : unipileApiKey
  'unipile-dsn': empty(unipileDsn) ? '-' : unipileDsn
  'unipile-webhook-secret': empty(unipileWebhookSecret) ? '-' : unipileWebhookSecret
  'storage-connection-string': assignRoles ? '-' : 'DefaultEndpointsProtocol=https;AccountName=${storage.name};AccountKey=${storage.listKeys().keys[0].value};EndpointSuffix=${environment().suffixes.storage}'
  'foundry-api-key': assignRoles ? '-' : foundry.listKeys().key1
}
resource kvSecrets 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = [for n in secretNames: { parent: kv, name: n, properties: { value: secretValues[n] } }]

// ---------- Droits de l’identité de la web app (assignRoles = true) ----------
resource raBlob 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (assignRoles) {
  name: guid(storage.id, web.id, roleBlobContributor)
  scope: storage
  properties: { roleDefinitionId: roleBlobContributor, principalId: web.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raAi 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (assignRoles) {
  name: guid(foundry.id, web.id, roleCognitiveUser)
  scope: foundry
  properties: { roleDefinitionId: roleCognitiveUser, principalId: web.identity.principalId, principalType: 'ServicePrincipal' }
}

output webPrincipalId string = web.identity.principalId
output webUrl string = 'https://${web.properties.defaultHostName}'
output keyVaultName string = kv.name
output postgresServer string = pg.name
output postgresHost string = pg.properties.fullyQualifiedDomainName
output storageAccount string = storage.name
output foundryEndpoint string = 'https://${aiName}.services.ai.azure.com/anthropic'
