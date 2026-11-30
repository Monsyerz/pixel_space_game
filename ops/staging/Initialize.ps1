#requires -Version 7.4
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Push-Location (Join-Path $PSScriptRoot '../..')
try {
    $openssl = Get-Command openssl -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
    if (!$openssl -and (Test-Path 'C:/Program Files/Git/usr/bin/openssl.exe')) {
        $openssl = 'C:/Program Files/Git/usr/bin/openssl.exe'
    }
    if (!$openssl) { throw 'OpenSSL is required to generate the local test certificate.' }
    $tls = '.secrets/staging-tls'
    $settings = '.secrets/staging.env'
    New-Item -ItemType Directory -Force $tls | Out-Null
    if (!(Test-Path $settings)) {
        'STAGING_ADMIN_PASSWORD','STAGING_MIGRATE_PASSWORD','STAGING_APP_PASSWORD' |
            ForEach-Object { "$_=$([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)))" } |
            Set-Content -LiteralPath $settings
    }
    $required = 'ca.pem', 'server.pem', 'server.key'
    $present = @($required | Where-Object { Test-Path -LiteralPath (Join-Path $tls $_) })
    if ($present.Count -eq 0) {
        & $openssl req -x509 -newkey rsa:2048 -noenc -days 30 -subj '/CN=Pixel Local Test CA' -keyout "$tls/ca.key" -out "$tls/ca.pem" 2>$null
        & $openssl req -new -newkey rsa:2048 -noenc -subj '/CN=localhost' -keyout "$tls/server.key" -out "$tls/server.csr" 2>$null
        @'
subjectAltName=DNS:localhost,IP:127.0.0.1,IP:172.29.67.2
extendedKeyUsage=serverAuth
'@ | Set-Content -LiteralPath "$tls/server.ext" -Encoding ascii
        & $openssl x509 -req -in "$tls/server.csr" -CA "$tls/ca.pem" -CAkey "$tls/ca.key" -CAcreateserial -days 14 -out "$tls/server.pem" -extfile "$tls/server.ext"
    } elseif ($present.Count -ne $required.Count) {
        throw 'Incomplete staging TLS files. Move the old staging-tls directory aside before regenerating.'
    }
    & $openssl verify -CAfile "$tls/ca.pem" -purpose sslserver -verify_hostname localhost "$tls/server.pem"
    Write-Output 'Local staging credentials and test certificate are ready.'
} finally {
    Pop-Location
}
