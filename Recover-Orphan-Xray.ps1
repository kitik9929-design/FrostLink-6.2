param(
    [Parameter(Mandatory=$true)][string]$XrayExe,
    [Parameter(Mandatory=$true)][string]$RuntimeConfig
)

$ErrorActionPreference = 'SilentlyContinue'
$exeFull = [System.IO.Path]::GetFullPath($XrayExe)
$configFull = [System.IO.Path]::GetFullPath($RuntimeConfig)
try {
    $processes = Get-WmiObject -Class Win32_Process -Filter "Name='xray.exe'"
    foreach ($process in $processes) {
        $sameExe = $false
        $sameConfig = $false
        try { $sameExe = [System.IO.Path]::GetFullPath([string]$process.ExecutablePath) -ieq $exeFull } catch { }
        try { $sameConfig = ([string]$process.CommandLine).IndexOf($configFull, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 } catch { }
        if ($sameExe -and $sameConfig) {
            Write-Host "Останавливаю оставшийся процесс FrostLink Xray PID $($process.ProcessId)..."
            [void]$process.Terminate()
        }
    }
} catch {
    Write-Warning "Не удалось проверить оставшийся процесс Xray: $($_.Exception.Message)"
}
