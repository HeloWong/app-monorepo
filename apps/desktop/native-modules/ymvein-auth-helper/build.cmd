@echo off
setlocal
call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
if errorlevel 1 exit /b 1

set "YMVEIN_ROOT=D:\Projects\HMVein\palm-sdk-linux\examples\gk1211_palm_demo"
set "OUT_DIR=%~dp0"
set "OBJ_DIR=%OUT_DIR%obj"
if not exist "%OBJ_DIR%" mkdir "%OBJ_DIR%"

cl /nologo /O2 /MT /std:c++17 /EHsc /utf-8 /W3 ^
  /DUNICODE /D_UNICODE /DNOMINMAX /DWIN32_LEAN_AND_MEAN ^
  /I"%YMVEIN_ROOT%\client\windows_unlock" ^
  /I"%YMVEIN_ROOT%\protocol\wire" ^
  /Fo"%OBJ_DIR%\\" ^
  /c "%OUT_DIR%main.cpp" "%YMVEIN_ROOT%\client\windows_unlock\ymvein_client.cc"
if errorlevel 1 exit /b 1

cl /nologo /O2 /MT /utf-8 /W3 ^
  /DUNICODE /D_UNICODE /DNOMINMAX /DWIN32_LEAN_AND_MEAN ^
  /I"%YMVEIN_ROOT%\protocol\wire" ^
  /Fo"%OBJ_DIR%\\" ^
  /c "%YMVEIN_ROOT%\protocol\wire\ymvein_wire.c"
if errorlevel 1 exit /b 1

link /nologo /OUT:"%OUT_DIR%ymvein-auth-helper.exe" ^
  "%OBJ_DIR%\main.obj" "%OBJ_DIR%\ymvein_client.obj" "%OBJ_DIR%\ymvein_wire.obj" ^
  setupapi.lib winusb.lib user32.lib gdi32.lib advapi32.lib
if errorlevel 1 exit /b 1

echo Built %OUT_DIR%ymvein-auth-helper.exe successfully.
