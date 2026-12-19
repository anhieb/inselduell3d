// ---------------------------------------------------------------------------
// Infrastruktur als Code (IaC) für Inselduell3D auf Azure
//
// Legt an:
//   1. Log Analytics Workspace  - sammelt die Protokolle des Containers
//   2. Container Apps Environment - die "Umgebung", in der Container Apps laufen
//   3. Container App            - das Spiel selbst (nginx-Image aus dem Dockerfile)
//
// Kosten: Die App skaliert ohne Besucher auf 0 Instanzen herunter (minReplicas = 0).
// Dann fallen nur die Kosten für Protokolle an. Für ein Studienprojekt reicht das kostenlose
// Kontingent in der Regel aus. Vor dem Ausprobieren trotzdem die aktuelle Preisliste prüfen.
//
// Bereitstellen (Azure CLI, angemeldet mit "az login"):
//   az group create -n rg-inselduell3d -l westeurope
//   az deployment group create -g rg-inselduell3d -f infra/main.bicep -p image=ghcr.io/<name>/inselduell3d:latest
// ---------------------------------------------------------------------------

@description('Azure-Region, Standard: die der Ressourcengruppe')
param location string = resourceGroup().location

@description('Kurzer Name, aus dem alle Ressourcennamen gebildet werden')
@minLength(3)
@maxLength(20)
param appName string = 'inselduell3d'

@description('Container-Image, z. B. ghcr.io/<name>/inselduell3d:latest (muss öffentlich abrufbar sein)')
param image string

@description('Wie viele Instanzen höchstens laufen dürfen')
@minValue(1)
@maxValue(5)
param maxReplicas int = 1

var tags = {
  project: 'inselduell3d'
  course: 'Interaktive Grafikanwendungen'
}

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${appName}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: 'cae-${appName}'
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: 'ca-${appName}'
  location: location
  tags: tags
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      ingress: {
        external: true // aus dem Internet erreichbar
        targetPort: 8080 // nginx läuft ohne root auf 8080 (siehe Dockerfile)
        transport: 'auto'
        allowInsecure: false // nur HTTPS, HTTP wird umgeleitet
      }
    }
    template: {
      containers: [
        {
          name: appName
          image: image
          resources: {
            cpu: json('0.25') // kleinste Größe: statische Dateien brauchen kaum Rechenleistung
            memory: '0.5Gi'
          }
          probes: [
            {
              type: 'Liveness'
              httpGet: { path: '/', port: 8080 }
              periodSeconds: 30
            }
          ]
        }
      ]
      scale: {
        minReplicas: 0 // ohne Besucher: keine laufende Instanz
        maxReplicas: maxReplicas
      }
    }
  }
}

@description('Adresse, unter der das Spiel erreichbar ist')
output url string = 'https://${app.properties.configuration.ingress.fqdn}'
