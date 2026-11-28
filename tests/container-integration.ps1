#requires -Version 7.4
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

$settings = 'POSTGRES_PASSWORD', 'PSA_PORT', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'PSA_TEST_BASE_URL'
$previous = @{}
foreach ($name in $settings) {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}

$attemptedStart = $false
try {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker CLI is unavailable. Follow the Windows container integration instructions in README.md.'
    }
    if ((docker info --format '{{.OSType}}') -ne 'linux') {
        throw 'Switch Docker Desktop to its Linux containers engine.'
    }
    docker compose version
    Get-Command python, node | Out-Null
    node -e 'require(process.env.PSA_PLAYWRIGHT || "playwright")'

    New-Item -ItemType Directory -Force .secrets | Out-Null
    $envFile = '.secrets/container-qa.env'
    if (-not (Test-Path -LiteralPath $envFile)) {
        $secret = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
        "POSTGRES_PASSWORD=$secret`nPSA_PORT=18080`nCOOKIE_SECURE=0" | Set-Content -LiteralPath $envFile -Encoding utf8
    }
    foreach ($name in $settings) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $env:PSA_TEST_BASE_URL = 'http://127.0.0.1:18080'
    $composeArgs = @('compose', '--project-name', 'pixel-space-assault-qa', '--env-file', $envFile)
    docker @composeArgs config --quiet
    $attemptedStart = $true
    docker @composeArgs up --build --wait --wait-timeout 180
    Invoke-RestMethod "$env:PSA_TEST_BASE_URL/api/health" | Out-Null
    docker @composeArgs exec -T web python -m alembic current --check-heads
    docker @composeArgs exec -T web python -m alembic check
    node tests/catalog.cjs
    node --test tests/progression.test.cjs tests/browser.cjs tests/account-browser.cjs
    python tests/restart_persistence.py $env:PSA_TEST_BASE_URL docker @composeArgs restart db web
} finally {
    try {
        if ($attemptedStart) {
            docker @composeArgs stop
        }
    } finally {
        foreach ($name in $settings) {
            [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
        }
        Pop-Location
    }
}
