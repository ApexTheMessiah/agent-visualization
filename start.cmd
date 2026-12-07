@echo off
rem Opens the Agent Board in its own app window (Edge app mode). Closing the window stops the server.
rem Backup: the server also stops about 90 s after no page has polled it (--exit-when-idle).
cd /d "%~dp0"
powershell -NoProfile -WindowStyle Hidden -Command ^
  "$s = $null; if (-not (Get-NetTCPConnection -LocalPort 8790 -State Listen -ErrorAction SilentlyContinue)) { $s = Start-Process node -ArgumentList 'server\board.js','--exit-when-idle' -WindowStyle Hidden -PassThru; Start-Sleep -Milliseconds 800 };" ^
  "$e = Get-Command msedge -ErrorAction SilentlyContinue; $e = if ($e) { $e.Source } else { \"${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe\" };" ^
  "$b = Start-Process $e -ArgumentList '--app=http://127.0.0.1:8790/next','--user-data-dir=%LOCALAPPDATA%\AgentBoard\edge','--window-size=1440,900' -PassThru; $b.WaitForExit();" ^
  "if ($s) { Stop-Process -Id $s.Id -ErrorAction SilentlyContinue }"
