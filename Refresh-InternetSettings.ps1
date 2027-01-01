# Ask WinINet/Internet Explorer settings consumers to reload the per-user proxy values.
$src = @"
using System;
using System.Runtime.InteropServices;
public static class FrostLinkWinInet {
  [DllImport("wininet.dll", SetLastError=true)] public static extern bool InternetSetOption(IntPtr hInternet, int option, IntPtr buffer, int length);
}
"@
try {
  Add-Type -TypeDefinition $src -ErrorAction Stop | Out-Null
  [FrostLinkWinInet]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null
  [FrostLinkWinInet]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null
} catch { }
