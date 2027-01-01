$ErrorActionPreference = 'Stop'
$version = 'v26.12.31'
$url = "https://github.com/2dust/AndroidLibXrayLite/releases/download/$version/libv2ray.aar"
$expected = 'bb419960ebfc29fb876b533d8e2f232cb5b85c087bfe52fd22a4a5f57d45f99e'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$target = Join-Path $scriptDir '..\app\libs\libv2ray.aar'
$tempRoot = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } elseif ($env:TEMP) { $env:TEMP } else { [System.IO.Path]::GetTempPath() }
$tmp = Join-Path $tempRoot 'frostlink-libv2ray.aar'

function Get-Sha256Hex([string]$Path) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Close(); $sha.Dispose() }
}
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { try { [Net.ServicePointManager]::SecurityProtocol = 3072 } catch { } }
$webClient = New-Object System.Net.WebClient
try {
    Write-Host "Загружаю Android-библиотеку Xray-core $version..."
    $webClient.DownloadFile($url, $tmp)
} finally { $webClient.Dispose() }
$actual = Get-Sha256Hex $tmp
if ($actual -ne $expected) { Remove-Item $tmp -Force; throw "SHA-256 не совпал: $actual" }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
Move-Item $tmp $target -Force
Write-Host 'Готово. libv2ray.aar проверен по SHA-256.'
