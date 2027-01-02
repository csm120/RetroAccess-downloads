; RetroAccess setup, modeled on Voyager Access's. Built by build.ps1.
; One step for the player: opening it installs for the current user with no questions and starts the game.

#define MyAppName "RetroAccess"

[Setup]
AppId={{6D0C4C0B-6E0B-4B57-9E0B-5B1B7B2F7A41}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName}
VersionInfoVersion={#MyAppVersion}.0
; The updater compares these two with the version it was promised.
VersionInfoProductName={#MyAppName}
VersionInfoProductTextVersion={#MyAppVersion}
AppPublisher=Web Friendly Help
AppPublisherURL=https://webfriendlyhelp.com
DefaultDirName={localappdata}\Programs\RetroAccess
DisableProgramGroupPage=yes
ShowLanguageDialog=no
DisableWelcomePage=yes
DisableDirPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=RetroAccessSetup
Compression=lzma2
SolidCompression=yes
LZMANumBlockThreads=4
WizardStyle=modern
#ifdef Sign
SignTool=wfh
SignedUninstaller=yes
#endif
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\RetroAccess.exe
UninstallDisplayName={#MyAppName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\dist\RetroAccess\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\RetroAccess.exe"
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\RetroAccess.exe"

[Run]
; The flag makes the game window come to the front; without it, the keyboard stays on the desktop.
Filename: "{app}\RetroAccess.exe"; Parameters: "--after-setup"; Flags: nowait; Check: OpensAfter

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\retro-access\User Data\Default\updates"

[Code]
// The updater runs setup silently with /RELAUNCH=1. Any other silent install stays silent.
function Updating: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;

function OpensAfter: Boolean;
begin
  Result := Updating or not WizardSilent;
end;

// RetroAccess is still closing when its updater starts setup, so wait until its program file is free.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Tries: Integer;
  F: TFileStream;
begin
  Result := '';
  if not Updating then exit;
  for Tries := 1 to 40 do
  begin
    if not FileExists(ExpandConstant('{app}\RetroAccess.exe')) then exit;
    try
      F := TFileStream.Create(ExpandConstant('{app}\RetroAccess.exe'), fmOpenReadWrite);
      F.Free;
      exit;
    except
      Sleep(500);
    end;
  end;
end;

// Inno Setup always shows its Ready page when every other page is off. Opening the setup was the go-ahead, so press Install.
procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpReady) and not WizardSilent then PostMessage(WizardForm.NextButton.Handle, $00F5, 0, 0);
end;
