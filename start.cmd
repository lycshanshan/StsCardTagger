@echo off
cd /d "%~dp0"
title StsCardTagger
python -B server.py %*
if errorlevel 1 pause
