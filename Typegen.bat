@echo off
rem Opens Typegen in its own browser window. No install or server needed.
rem A browser is named explicitly because .html files may be associated with a code editor.
set "page=%~dp0index.html"
set "page=file:///%page:\=/%"

rem Auto update: a small hidden watcher (autoupdate.py) notes when the app's files change, and the open window
rem saves your work and reloads itself. Needs Python; without it Typegen still opens, it just does not auto update.
for /f "delims=" %%P in ('where pythonw 2^>nul') do (
  start "" "%%P" "%~dp0autoupdate.py"
  goto browser
)

:browser
for %%B in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
  "%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
) do if exist %%B (
  start "" %%B --app="%page%"
  exit /b
)

echo Could not find Edge, Brave or Chrome. Drag index.html into any browser window instead.
pause
