#requires -Version 7.4
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Push-Location (Split-Path -Parent $PSScriptRoot)
$project = 'psa-v1-check-' + [guid]::NewGuid().ToString('N').Substring(0,10)
$stack = @('compose', '--env-file', '.secrets/staging.env', '-f', 'compose.staging.yaml', '-p', $project)
$started = $false
try {
    & ./ops/staging/Initialize.ps1
    if ($env:GITHUB_ACTIONS -eq 'true') {
        foreach ($entry in (Get-Content -LiteralPath .secrets/staging.env)) {
            Write-Output ('::add-mask::' + ($entry -split '=',2)[1])
        }
    }
    docker @stack config --quiet
    $started = $true
    docker @stack up -d --build --wait --wait-timeout 180
    docker @stack exec -T proxy nginx -t
    $trace = python tests/staging_https.py
    $trace
    $fixture = $trace | Select-String '^Synthetic recovery username: (\S+)$' | ForEach-Object { $_.Matches[0].Groups[1].Value }
    if (!$fixture) { throw 'No synthetic recovery account was created.' }
    docker @stack cp tests/staging_https.py web:/tmp/staging_https.py
    docker @stack cp tests/staging_roles.py web:/tmp/staging_roles.py
    docker @stack cp .secrets/staging-tls/ca.pem web:/tmp/staging-ca.pem
    docker @stack exec -T web python /tmp/staging_https.py --internal-peer --ca /tmp/staging-ca.pem
    $peers = @(docker @stack logs --no-log-prefix proxy | ForEach-Object {
        if ($_ -match '^([0-9.]+) POST /api/login 401 ') { $Matches[1] }
    } | Sort-Object -Unique)
    if ($peers.Count -ne 2) { throw 'Expected exactly two source addresses.' }
    docker @stack exec -T -e PYTHONPATH=/app web python /tmp/staging_roles.py --client-addresses $peers[0] $peers[1]
    $archive = ".secrets/$project.dump"
    & ./ops/staging/DatabaseArchive.ps1 -Mode Backup -Project $project -Archive $archive
    & ./ops/staging/DatabaseArchive.ps1 -Mode Restore -Project $project -Archive $archive -RestoreDatabase restore_acceptance
    docker @stack exec -T -e PYTHONPATH=/app -e POSTGRES_DB=restore_acceptance web python /tmp/staging_roles.py --verify-restored $fixture
    docker @stack restart db web proxy
    docker @stack up -d --no-build --wait --wait-timeout 90
    docker @stack cp tests/staging_roles.py web:/tmp/staging_roles.py
    docker @stack exec -T -e PYTHONPATH=/app web python /tmp/staging_roles.py --verify-restored $fixture
    python -c "import ssl, urllib.request; assert urllib.request.urlopen('https://localhost:18443/api/health', context=ssl.create_default_context(cafile='.secrets/staging-tls/ca.pem')).status == 200; print('Verified HTTPS health after restart')"
} catch {
    if ($started) {
        docker @stack ps --all
        docker @stack logs --no-color --tail 40 proxy web
    }
    throw
} finally {
    try {
        if ($started) { docker @stack down }
    } finally { Pop-Location }
}
