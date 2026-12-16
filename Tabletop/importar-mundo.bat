@echo off
rem Traz o mundo do Foundry 14 do backup mais novo para a mesa de teste (deixe o testar-mesa.bat aberto).
rem Rodar de novo nao repete nada. So ver o que tem: importar-mundo.bat --listar
rem Trocar o que ja veio: importar-mundo.bat --substituir
cd /d "%~dp0"
node importar-foundry.js %*
pause
