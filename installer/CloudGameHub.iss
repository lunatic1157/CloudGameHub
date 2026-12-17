; CloudGameHub portable folder -> Inno Setup installer.
; Build with: npm run package && npm run package:installer
; The wizard is English on purpose (no third-party language file is shipped);
; the application itself stays Chinese.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{8C4E1C2A-6F7B-4D3E-9A21-5B0C7D9E4F13}
AppName=CloudGameHub
AppVersion={#AppVersion}
AppPublisher=CloudGameHub contributors
AppPublisherURL=https://github.com/lunatic1157/CloudGameHub
AppSupportURL=https://github.com/lunatic1157/CloudGameHub/issues
AppUpdatesURL=https://github.com/lunatic1157/CloudGameHub/releases
DefaultDirName={autopf}\CloudGameHub
DefaultGroupName=CloudGameHub
; Always show the destination page on install/update so users can review or change
; the path. Reuse the previous valid install directory when it still exists on
; disk, and fall back via [Code] to the per-user default if it was deleted.
DisableDirPage=no
UsePreviousAppDir=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist
OutputBaseFilename=CloudGameHub-{#AppVersion}-setup
SetupIconFile=..\src\ui\assets\cloud.ico
UninstallDisplayIcon={app}\CloudGameHub.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
RestartApplications=yes
; %APPDATA%\CloudGameHub (catalog + official-site logins) is intentionally left
; untouched by both install and uninstall. There is no [UninstallDelete] entry
; for it, and no registry startup/autostart keys are written.

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce
Name: "startmenuicon"; Description: "Create a Start Menu shortcut"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Files]
Source: "..\app\CloudGameHub-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autodesktop}\CloudGameHub"; Filename: "{app}\CloudGameHub.exe"; WorkingDir: "{app}"; Tasks: desktopicon; AppUserModelID: "org.cloudgamehub.desktop.v2"
Name: "{autoprograms}\CloudGameHub"; Filename: "{app}\CloudGameHub.exe"; WorkingDir: "{app}"; Tasks: startmenuicon; AppUserModelID: "org.cloudgamehub.desktop.v2"

[Run]
Filename: "{app}\CloudGameHub.exe"; Description: "{cm:LaunchProgram,CloudGameHub}"; Flags: nowait postinstall skipifsilent

[Code]
procedure InitializeWizard();
var
  CurrentDir: string;
begin
  CurrentDir := Trim(WizardForm.DirEdit.Text);
  if (CurrentDir = '') or (not DirExists(CurrentDir)) then
    WizardForm.DirEdit.Text := ExpandConstant('{autopf}\CloudGameHub');
end;
