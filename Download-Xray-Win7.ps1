$ErrorActionPreference = 'Stop'
$version = 'v26.12.31'
$url = "https://github.com/XTLS/Xray-core/releases/download/$version/Xray-win7-64.zip"
$expected = 'b2576bb75bb5a236426da3bae93f68f3a839c8e5a2acd59481081c7068e8504b'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir
$target = Join-Path $root 'vendor\xray'
$tmp = Join-Path $env:TEMP 'frostlink-xray-win7-64.zip'
$extract = Join-Path $env:TEMP 'frostlink-xray-win7-64-extract'

function Get-Sha256Hex([string]$Path) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Close(); $sha.Dispose() }
}
function Download-File([string]$Url, [string]$Path) {
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { try { [Net.ServicePointManager]::SecurityProtocol = 3072 } catch { } }
    $webClient = New-Object System.Net.WebClient
    try { $webClient.DownloadFile($Url, $Path) } finally { $webClient.Dispose() }
}
function Expand-ZipCompat([string]$Archive, [string]$Destination) {
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::ExtractToDirectory($Archive, $Destination)
        return
    } catch { }
    try {
        $shell = New-Object -ComObject Shell.Application
        $source = $shell.NameSpace($Archive)
        $dest = $shell.NameSpace($Destination)
        if (!$source -or !$dest) { throw 'Windows Explorer не смог открыть ZIP.' }
        $dest.CopyHere($source.Items(), 16)
        $deadline = (Get-Date).AddMinutes(2)
        while (!(Get-ChildItem -Path $Destination -Recurse | Where-Object { $_.Name -eq 'xray.exe' }) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
    } catch { throw 'Не удалось распаковать архив. Установи .NET Framework 4.5+ или PowerShell 5.1.' }
}

Write-Host "Загружаю официальный Xray-core $version для Windows 7 x64..."
if (Test-Path $tmp) { Remove-Item $tmp -Force }
if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
Download-File $url $tmp
$actual = Get-Sha256Hex $tmp
if ($actual -ne $expected) { Remove-Item $tmp -Force; throw "SHA-256 не совпал: $actual" }
Expand-ZipCompat $tmp $extract
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item (Join-Path $extract '*') $target -Recurse -Force
$found = Get-ChildItem -Path $target -Recurse | Where-Object { $_.Name -eq 'xray.exe' } | Select-Object -First 1
if (!$found) { throw 'В архиве не найден xray.exe' }
if ($found.DirectoryName -ne $target) {
    # Keep geoip/geosite data beside xray.exe when upstream ZIPs add a wrapper folder.
    Get-ChildItem -Path $found.DirectoryName -File | ForEach-Object {
        if ($_.Name -ne 'xray.exe') { Copy-Item $_.FullName $target -Force }
    }
    Copy-Item $found.FullName (Join-Path $target 'xray.exe') -Force
}
Remove-Item $tmp -Force
Remove-Item $extract -Recurse -Force
Write-Host 'Готово. Xray-core проверен по SHA-256.'
