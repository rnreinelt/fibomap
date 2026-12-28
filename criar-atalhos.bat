@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "$d=[Environment]::GetFolderPath('Desktop'); $w=New-Object -ComObject WScript.Shell; foreach($a in @(@('FiboMap ao vivo','iniciar.bat'),@('FiboMap pre-pregao','fibomap.html'))){$s=$w.CreateShortcut((Join-Path $d ($a[0]+'.lnk'))); $s.TargetPath=Join-Path (Get-Location).Path $a[1]; $s.WorkingDirectory=(Get-Location).Path; $s.IconLocation=Join-Path (Get-Location).Path 'icone\fibomap.ico'; $s.Save()}"
if errorlevel 1 (echo Nao consegui criar os atalhos.) else (echo Atalhos criados na Area de Trabalho.)
pause
