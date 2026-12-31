#Requires -Version 5.1
<#
.SYNOPSIS
  1) Baut den neuen Web-Build + das signierte Play-Store-AAB (v1.0.1-beta, versionCode 2)
  2) Veroeffentlicht die Offline-PWA via Git + GitHub Actions auf GitHub Pages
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
    throw "Node.js wurde nicht gefunden."
  }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm wurde nicht gefunden."
  }

  Invoke-Step "1/6 Abhaengigkeiten synchronisieren (npm install)" { npm install }
  Invoke-Step "2/6 TypeScript pruefen (npx tsc --noEmit)" { npx tsc --noEmit }
  Invoke-Step "3/6 Produktions-Build erzeugen (npm run build)" { npm run build }
  Invoke-Step "4/6 Capacitor Android synchronisieren (npx cap sync android)" { npx cap sync android }

  $gradlew = Join-Path $ProjectRoot 'android\gradlew.bat'
  $aabPath = Join-Path $ProjectRoot 'android\app\build\outputs\bundle\release\app-release.aab'
  $keystoreProps = Join-Path $ProjectRoot 'android\keystore.properties'

  if ((Test-Path -LiteralPath $gradlew) -and (Test-Path -LiteralPath $keystoreProps)) {
    Push-Location -LiteralPath (Join-Path $ProjectRoot 'android')
    try {
      Invoke-Step "5/6 Signiertes Release-AAB bauen (gradlew bundleRelease)" { .\gradlew.bat bundleRelease }
    }
    finally {
      Pop-Location
    }

    if (Test-Path -LiteralPath $aabPath) {
      Write-Host "`nFERTIG: Signiertes AAB liegt bereit unter:" -ForegroundColor Green
      Write-Host "  $aabPath" -ForegroundColor White
      Start-Process explorer.exe "/select,`"$aabPath`""
    }
  } else {
    Write-Warning "android\keystore.properties oder gradlew.bat nicht gefunden - ueberspringe direkten Gradle-Build."
    Write-Host "Oeffne Android Studio fuer den signierten AAB-Build mit: npx cap open android" -ForegroundColor Yellow
  }

  Write-Host "`n==> 6/6 Git & GitHub Pages PWA vorbereiten" -ForegroundColor Cyan
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Warning "Git wurde nicht gefunden. Installiere Git, um die PWA nach GitHub zu pushen."
    return
  }

  if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot '.git'))) {
    Invoke-Step "Git-Repository auf Branch 'main' initialisieren" { git init -b main }
  }

  git add -A
  $staged = git diff --cached --name-only
  $secretHits = $staged | Where-Object { $_ -match '(keystore\.properties|\.jks$|\.keystore$|\.aab$|\.apk$)' }
  if ($secretHits) {
    git reset HEAD -- $secretHits | Out-Null
    throw "SICHERHEITSSTOPP: Sensible Datei waere committet worden: $($secretHits -join ', ')"
  }

  $hasChanges = git diff --cached --quiet; $diffExit = $LASTEXITCODE
  if ($diffExit -ne 0) {
    Invoke-Step "Git-Commit erstellen" { git commit -m "Release v1.0.1-beta: offline PWA, upgrades and bugfixes" }
  } else {
    Write-Host "Keine neuen Git-Aenderungen zum Committen." -ForegroundColor DarkGray
  }

  $hasOrigin = (git remote) -contains 'origin'
  if ($hasOrigin) {
    Invoke-Step "Auf GitHub pushen (git push -u origin main)" { git push -u origin main }
    Write-Host "`nGitHub Actions Workflow deploy-pages.yml startet automatisch!" -ForegroundColor Green
  } elseif (Get-Command gh -ErrorAction SilentlyContinue) {
    Invoke-Step "GitHub-Repo 'crystavale-pwa' anlegen & pushen (gh repo create)" {
      gh repo create crystavale-pwa --public --source=. --remote=origin --push
    }
    Write-Host "`nAktiviere jetzt einmalig im Repo: Settings -> Pages -> Source: GitHub Actions" -ForegroundColor Green
  } else {
    Write-Host "`nKein 'origin'-Remote und keine GitHub CLI ('gh') gefunden." -ForegroundColor Yellow
    Write-Host "Erstelle auf https://github.com/new ein leeres Repo (z. B. crystavale-pwa) und fuehre dann aus:" -ForegroundColor Yellow
    Write-Host "  git remote add origin https://github.com/<DEIN-USER>/crystavale-pwa.git" -ForegroundColor White
    Write-Host "  git push -u origin main" -ForegroundColor White
    Write-Host "Danach im Repo aktivieren: Settings -> Pages -> Source: GitHub Actions" -ForegroundColor Yellow
  }

  Write-Host "`nLetzter Play-Store-Schritt:" -ForegroundColor Cyan
  Write-Host "  Ziehe android\app\build\outputs\bundle\release\app-release.aab in den" -ForegroundColor White
  Write-Host "  gespeicherten Closed-Test-Entwurf '1.0.1-beta (2)' in der Play Console!" -ForegroundColor White
}
finally {
  Pop-Location
}
