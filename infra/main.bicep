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
param authGoogleId string
@secure()
param authGoogleSecret string
@secure()
param notionToken string = ''
@secure()
param fullenrichApiKey string = ''
@secure()
param granolaWebhookSecret string = ''

@description('Version du modèle Claude : 2 = hébergé sur Azure, 1 = hébergé chez Anthropic.')
param claudeModelVersion string = '2'
@description('Capacité des déploiements Claude (milliers de tokens par minute).')
param claudeCapacity int = 50
@description('Déployer aussi claude-haiku-5-5 (palier « fast »). Hébergé sur Azure, Haiku n’est pas disponible partout : laisser à false si le déploiement échoue.')
param deployHaiku bool = false
param modelProviderOrganization string = 'SecondBrain'
param modelProviderCountryCode string = 'FR'
param modelProviderIndustry string = 'technology'

var pgName = 'pg-${suffix}'
var kvName = 'kv-${suffix}'
var stName = replace('st${suffix}', '-', '')
var aiName = 'ai-${suffix}'
var planName = 'asp-${suffix}'
var pgDbName = 'sbcrm'
var pgAdmin = 'sbcrm'
var kvRef = 'https://${kvName}${environment().suffixes.keyvaultDns}/secrets/'
var roleKvSecretsUser = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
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
  properties: { allowBlobPublicAccess: false, allowSharedKeyAccess: false, minimumTlsVersion: 'TLS1_2', supportsHttpsTrafficOnly: true }
}
resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = { parent: storage, name: 'default' }
resource containers 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = [for c in ['event-photos', 'exports', 'imports']: { parent: blobService, name: c }]

// ---------- PostgreSQL Flexible Server ----------
resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: pgName
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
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
resource opus 'Microsoft.CognitiveServices/accounts/deployments@2025-10-01-preview' = {
  parent: foundry
  name: 'claude-opus-5-5'
  sku: { name: 'GlobalStandard', capacity: claudeCapacity }
  properties: {
    model: { format: 'Anthropic', name: 'claude-opus-5-5', version: claudeModelVersion }
    modelProviderData: { organizationName: modelProviderOrganization, countryCode: modelProviderCountryCode, industry: modelProviderIndustry }
    raiPolicyName: 'Microsoft.DefaultV2'
  }
}
resource haiku 'Microsoft.CognitiveServices/accounts/deployments@2025-10-01-preview' = if (deployHaiku) {
  parent: foundry
  name: 'claude-haiku-5-5'
  sku: { name: 'GlobalStandard', capacity: claudeCapacity }
  properties: {
    model: { format: 'Anthropic', name: 'claude-haiku-5-5', version: claudeModelVersion }
    modelProviderData: { organizationName: modelProviderOrganization, countryCode: modelProviderCountryCode, industry: modelProviderIndustry }
    raiPolicyName: 'Microsoft.DefaultV2'
  }
  dependsOn: [opus]
}

// ---------- Key Vault ----------
resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: kvName
  location: location
  properties: { tenantId: subscription().tenantId, sku: { family: 'A', name: 'standard' }, enableRbacAuthorization: true, enableSoftDelete: true, softDeleteRetentionInDays: 7 }
}
var secrets = {
  'pg-admin-password': pgAdminPassword
  'database-url': 'postgresql://${pgAdmin}:${uriComponent(pgAdminPassword)}@${pg.properties.fullyQualifiedDomainName}:5432/${pgDbName}?sslmode=require'
  'auth-secret': authSecret
  'token-encryption-key': tokenEncryptionKey
  'auth-google-id': authGoogleId
  'auth-google-secret': authGoogleSecret
  'notion-token': empty(notionToken) ? '-' : notionToken
  'fullenrich-api-key': empty(fullenrichApiKey) ? '-' : fullenrichApiKey
  'granola-webhook-secret': empty(granolaWebhookSecret) ? '-' : granolaWebhookSecret
}
resource kvSecrets 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = [for s in items(secrets): { parent: kv, name: s.key, properties: { value: s.value } }]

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
      appSettings: [
        { name: 'NODE_ENV', value: 'production' }
        { name: 'HOSTNAME', value: '0.0.0.0' }
        { name: 'PORT', value: '8080' }
        { name: 'WEBSITES_PORT', value: '8080' }
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' }
        { name: 'WEBSITE_RUN_FROM_PACKAGE', value: '1' }
        { name: 'AUTH_URL', value: 'https://${webAppName}.azurewebsites.net' }
        { name: 'AUTH_TRUST_HOST', value: 'true' }
        { name: 'DATABASE_URL', value: '@Microsoft.KeyVault(SecretUri=${kvRef}database-url/)' }
        { name: 'AUTH_SECRET', value: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-secret/)' }
        { name: 'TOKEN_ENCRYPTION_KEY', value: '@Microsoft.KeyVault(SecretUri=${kvRef}token-encryption-key/)' }
        { name: 'AUTH_GOOGLE_ID', value: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-google-id/)' }
        { name: 'AUTH_GOOGLE_SECRET', value: '@Microsoft.KeyVault(SecretUri=${kvRef}auth-google-secret/)' }
        { name: 'NOTION_TOKEN', value: '@Microsoft.KeyVault(SecretUri=${kvRef}notion-token/)' }
        { name: 'FULLENRICH_API_KEY', value: '@Microsoft.KeyVault(SecretUri=${kvRef}fullenrich-api-key/)' }
        { name: 'GRANOLA_WEBHOOK_SECRET', value: '@Microsoft.KeyVault(SecretUri=${kvRef}granola-webhook-secret/)' }
        { name: 'AI_PROVIDER', value: 'azure-foundry' }
        { name: 'AZURE_FOUNDRY_ENDPOINT', value: 'https://${aiName}.services.ai.azure.com/anthropic' }
        { name: 'AI_MODEL_FAST', value: deployHaiku ? 'claude-haiku-5-5' : 'claude-opus-5-5' }
        { name: 'AI_MODEL_DEFAULT', value: 'claude-opus-5-5' }
        { name: 'AI_MODEL_SMART', value: 'claude-opus-5-5' }
        { name: 'AZURE_STORAGE_ACCOUNT', value: storage.name }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsights.properties.ConnectionString }
        { name: 'SBCRM_USERS', value: '' }
      ]
    }
  }
}

// ---------- Droits de l’identité de la web app ----------
resource raKv 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(kv.id, web.id, roleKvSecretsUser)
  scope: kv
  properties: { roleDefinitionId: roleKvSecretsUser, principalId: web.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raBlob 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, web.id, roleBlobContributor)
  scope: storage
  properties: { roleDefinitionId: roleBlobContributor, principalId: web.identity.principalId, principalType: 'ServicePrincipal' }
}
resource raAi 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(foundry.id, web.id, roleCognitiveUser)
  scope: foundry
  properties: { roleDefinitionId: roleCognitiveUser, principalId: web.identity.principalId, principalType: 'ServicePrincipal' }
}

output webUrl string = 'https://${web.properties.defaultHostName}'
output keyVaultName string = kv.name
output postgresServer string = pg.name
output postgresHost string = pg.properties.fullyQualifiedDomainName
output storageAccount string = storage.name
output foundryEndpoint string = 'https://${aiName}.services.ai.azure.com/anthropic'
