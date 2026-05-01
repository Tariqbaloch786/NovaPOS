; NovaPOS — Windows installer (Inno Setup 6+)
;
; Build:  iscc.exe installer.iss
; Output: installer_output\NovaPOS-Setup-<version>.exe

#define MyAppName       "NovaPOS"
#define MyAppVersion    "1.0.0"
#define MyAppPublisher  "NovaPOS"
#define MyAppExeName    "NovaPOS.exe"
#define MyAppURL        "https://novapos.app"

[Setup]
AppId={{8D2C5E1A-7F4A-4F3C-B6E2-3E1A5C9D2B11}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
OutputDir=installer_output
OutputBaseFilename=NovaPOS-Setup-{#MyAppVersion}
SetupIconFile=icon.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=110
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog
UsedUserAreasWarning=no
ArchitecturesInstallIn64BitMode=x64compatible
ArchitecturesAllowed=x64compatible
CloseApplications=force
RestartApplications=yes
AllowNoIcons=yes
ShowLanguageDialog=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; \
    GroupDescription: "Additional shortcuts:"; Flags: checkablealone

[Files]
; Drop the entire PyInstaller --onedir output into {app}.
Source: "dist\NovaPOS\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch {#MyAppName}"; \
    Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Wipe everything on uninstall — both the install dir and user data
; (database, settings, license, logs) under %LOCALAPPDATA%\NovaPOS.
Type: filesandordirs; Name: "{localappdata}\NovaPOS"
Type: filesandordirs; Name: "{app}"

[Code]
function InitializeSetup(): Boolean;
begin
  Result := True;

  // Lightweight pre-flight: warn if Edge WebView2 Runtime appears to be missing.
  // pywebview falls back to MSHTML when WebView2 isn't present, but the
  // experience is much better with WebView2 (which ships with Win10 22H2 / Win11).
  if not (RegKeyExists(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')
       or RegKeyExists(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')
       or RegKeyExists(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}')) then
  begin
    if MsgBox('Microsoft Edge WebView2 Runtime was not detected on this computer.' #13#10 #13#10
              'NovaPOS will still work, but installing the WebView2 Runtime is strongly recommended for the best experience.' #13#10 #13#10
              'Do you want to continue installing NovaPOS?', mbConfirmation, MB_YESNO) = IDNO then
      Result := False;
  end;
end;
