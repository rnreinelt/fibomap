@echo off
cd /d "%~dp0"
python -m pip install MetaTrader5
python server.py %*
pause
