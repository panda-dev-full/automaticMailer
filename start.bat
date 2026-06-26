@echo off
title Lancement du Serveur Mail
echo [ℹ] Deplacement vers le dossier du projet...
cd /d "%~dp0"

:: --- MODIFIE UNIQUEMENT LE NOM DU DOSSIER ICI ---
cd "src"
:: -----------------------------------------------

echo [🚀] Lancement de npm start...
npm start

pause