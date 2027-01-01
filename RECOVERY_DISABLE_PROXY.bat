@echo off
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyEnable /t REG_DWORD /d 0 /f
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyServer /f
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v AutoDetect /t REG_DWORD /d 1 /f
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Refresh-InternetSettings.ps1"
echo Proxy settings reset. If you used a custom proxy before FrostLink, restore it manually from Windows Internet Options.
pause
