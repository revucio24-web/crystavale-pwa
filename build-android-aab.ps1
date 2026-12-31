#Requires -Version 5.1
<#
.SYNOPSIS
  Bereitet das Crystavale-Webprojekt fuer den signierten Android-App-Bundle (.aab) Build vor
  und oeffnet das Android-Projekt in Android Studio.
#>

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
Push-Location -LiteralPath $ProjectRoot

function Invoke-Step {
  param(
    [Parameter(Mandatory = $true)][string]$Title,
    [Parameter(Mandatory = $true)][scriptblock]$Action
  )
  Write-Host "`n==> $Title" -ForegroundColor Cyan
  & $Action
  if ($LASTEXITCODE -ne 0) {
    throw "Schritt fehlgeschlagen ($Title) mit Exit-Code $LASTEXITCODE."
  }
}

try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js wurde nicht gefunden. Bitte installiere Node.js LTS und starte PowerShell neu."
  }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm wurde nicht gefunden. Bitte pruefe deine Node.js-Installation."
  }

  $iconPath = Join-Path $ProjectRoot 'public\icon-512.png'
  if (-not (Test-Path -LiteralPath $iconPath)) {
    Write-Warning "public\icon-512.png fehlt noch. Exportiere das 512x512 PNG am besten ueber play_store_exporter.html (Button 'icon-512.png (PWA)'), um es spaeter in Android Studio als App-Icon zu setzen."
  }

  Invoke-Step "1/5 npm-Abhaengigkeiten installieren" { npm install }
  Invoke-Step "2/5 TypeScript-Check ausfuehren (tsc --noEmit)" { npx tsc --noEmit }
  Invoke-Step "3/5 Produktions-Web-Build erzeugen (vite build)" { npm run build }

  $pkgJson = Get-Content -LiteralPath (Join-Path $ProjectRoot 'package.json') -Raw
  $hasCapAndroid = ($pkgJson -match '"@capacitor/android"')
  if (-not $hasCapAndroid) {
    Invoke-Step "4/5 Capacitor Core, CLI und Android installieren" {
      npm install @capacitor/core @capacitor/cli @capacitor/android
    }
  } else {
    Write-Host "`n==> 4/5 Capacitor Android ist bereits in package.json vorhanden." -ForegroundColor Cyan
  }

  $androidDir = Join-Path $ProjectRoot 'android'
  if (-not (Test-Path -LiteralPath $androidDir)) {
    Invoke-Step "5/5 Android-Projekt anlegen (npx cap add android)" { npx cap add android }
  } else {
    Write-Host "`n==> 5/5 android/-Ordner existiert bereits - ueberspringe 'cap add'." -ForegroundColor Cyan
  }

  Invoke-Step "Web-Assets nach Android synchronisieren (npx cap sync android)" { npx cap sync android }

  $manifestPath = Join-Path $androidDir 'app\src\main\AndroidManifest.xml'
  if (Test-Path -LiteralPath $manifestPath) {
    $manifestText = Get-Content -LiteralPath $manifestPath -Raw
    if ($manifestText -notmatch 'android:screenOrientation=') {
      $updated = $manifestText -replace '(<activity\b)', "`$1`n            android:screenOrientation=`"sensorLandscape`""
      if ($updated -ne $manifestText) {
        Set-Content -LiteralPath $manifestPath -Value $updated -Encoding UTF8
        Write-Host "AndroidManifest.xml angepasst: android:screenOrientation='sensorLandscape' gesetzt." -ForegroundColor Green
      }
    } else {
      Write-Host "AndroidManifest.xml enthaelt bereits eine screenOrientation-Angabe." -ForegroundColor DarkGray
    }
  }

  Write-Host "`n============================================================" -ForegroundColor Green
  Write-Host " Vorbereitung abgeschlossen! Naechste Schritte in Android Studio:" -ForegroundColor Green
  Write-Host " 1) Optional App-Icon setzen: Rechtsklick 'app' -> New -> Image Asset"
  Write-Host "    (Waehle dein exportiertes crystavale-icon-monolith-512x512.png)"
  Write-Host " 2) Menue: Build -> Generate Signed Bundle / APK... -> Android App Bundle"
  Write-Host " 3) Upload-Keystore (.jks) anlegen & SICHER als Backup aufbewahren!"
  Write-Host " 4) Build Variant: 'release' -> Ergebnis: android\app\release\app-release.aab"
  Write-Host "============================================================`n" -ForegroundColor Green

  Write-Host "Oeffne Android Studio (npx cap open android)..." -ForegroundColor Cyan
  npx cap open android
}
finally {
  Pop-Location
}
