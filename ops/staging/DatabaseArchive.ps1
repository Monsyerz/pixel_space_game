#requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Backup','Restore')][string]$Mode,
    [Parameter(Mandatory)][string]$Archive,
    [ValidatePattern('^psa-v1-[a-z0-9-]+$')][string]$Project = 'psa-v1-staging',
    [ValidatePattern('^restore_[a-z0-9_]{1,45}$')][string]$RestoreDatabase = 'restore_v1',
    [string]$EnvFile = '.secrets/staging.env'
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$archivePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Archive)
if ($Mode -eq 'Backup' -and (Test-Path -LiteralPath $archivePath)) { throw 'Backup archive already exists.' }
if ($Mode -eq 'Restore' -and !(Test-Path -LiteralPath $archivePath -PathType Leaf)) { throw 'Backup archive is missing.' }

Push-Location (Join-Path $PSScriptRoot '../..')
$stack = @('compose', '--env-file', $EnvFile, '-f', 'compose.staging.yaml', '-p', $Project)
$temp = "/tmp/psa-$([guid]::NewGuid().ToString('N')).dump"
try {
    $database = docker @stack ps -q db
    if (!$database) { throw 'Isolated staging database is not running.' }
    if ($Mode -eq 'Backup') {
        docker @stack exec -T db pg_dump -U pixel_migrate -d pixel -Fc --file=$temp
        docker @stack exec -T db pg_restore --list $temp | Out-Null
        docker @stack cp "db:${temp}" $archivePath
        Get-FileHash -LiteralPath $archivePath -Algorithm SHA256
    } else {
        docker @stack cp $archivePath "db:${temp}"
        docker @stack exec -T db pg_restore --list $temp | Out-Null
        docker @stack exec -T db createdb -U pixel_admin -O pixel_migrate $RestoreDatabase
        docker @stack exec -T db psql -U pixel_admin -d $RestoreDatabase -v ON_ERROR_STOP=1 -c "REVOKE ALL ON DATABASE $RestoreDatabase FROM PUBLIC; GRANT CONNECT ON DATABASE $RestoreDatabase TO pixel_app;"
        docker @stack exec -T db pg_restore -U pixel_migrate -d $RestoreDatabase --no-owner --no-acl --exit-on-error --single-transaction $temp
        docker @stack run --rm --no-deps -e "POSTGRES_DB=$RestoreDatabase" migrate python -m backend.staging_access
        docker @stack run --rm --no-deps -e "POSTGRES_DB=$RestoreDatabase" migrate python -m alembic current --check-heads
    }
} finally {
    try {
        if ($database) { docker @stack exec -T db rm -f -- $temp }
    } finally {
        Pop-Location
    }
}
