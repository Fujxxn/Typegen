@echo off
rem Revit (.rfa / .rvt) to OBJ + FBX, without Revit. Drop files on this, or: convert.bat file.rfa [more files]
rem Writes name.obj, name.mtl and name.fbx next to each file.
setlocal
set HERE=%~dp0
set BLENDER=C:\Program Files\Blender Foundation\Blender 5.2\blender.exe
if not exist "%HERE%bin\Release\net10.0\rfa2obj.exe" (
  dotnet build "%HERE%rfa2obj.csproj" -c Release -v q || goto :fail
)
:next
if "%~1"=="" goto :done
echo == %~nx1
"%HERE%bin\Release\net10.0\rfa2obj.exe" "%~f1" "%TEMP%\rfa2obj_%~n1.obj" || goto :fail
"%BLENDER%" -b -P "%HERE%tidy.py" -- "%TEMP%\rfa2obj_%~n1.obj" "%~dpn1" >"%TEMP%\rfa2obj_blender.log" 2>&1 || goto :fail
findstr /c:"TIDY" "%TEMP%\rfa2obj_blender.log"
del "%TEMP%\rfa2obj_%~n1.obj" "%TEMP%\rfa2obj_%~n1.mats.json"
shift
goto :next
:fail
echo Conversion failed. Blender log: %TEMP%\rfa2obj_blender.log
pause
exit /b 1
:done
echo Done.
if "%RFA2OBJ_NOPAUSE%"=="" pause
