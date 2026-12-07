@echo off
rem Opens the Agent Board demo in its own app window: a simulated team on port 8791, with its data in a temp folder rebuilt at each start.
rem No claude session runs and no usage is spent; your real board, projects and Claude files are not touched. Closing the window stops it.
cd /d "%~dp0"
powershell -NoProfile -WindowStyle Hidden -Command ^
  "$s = $null; if (-not (Get-NetTCPConnection -LocalPort 8791 -State Listen -ErrorAction SilentlyContinue)) { $s = Start-Process node -ArgumentList 'server\board.js','--demo','--exit-when-idle' -WindowStyle Hidden -PassThru; Start-Sleep -Milliseconds 2500 };" ^
  "$e = Get-Command msedge -ErrorAction SilentlyContinue; $e = if ($e) { $e.Source } else { \"${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe\" };" ^
  "$b = Start-Process $e -ArgumentList '--app=http://127.0.0.1:8791/next','--user-data-dir=%LOCALAPPDATA%\AgentBoard\edge-demo','--window-size=1440,900' -PassThru; $b.WaitForExit();" ^
  "if ($s) { Stop-Process -Id $s.Id -ErrorAction SilentlyContinue }"
