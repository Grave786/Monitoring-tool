; Requin Agent Inno Setup Script
; Edit the constants below to customize product metadata or version.

#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif

#define MyAppName "Requin Agent"
; Placeholder publisher — update with your legal company name before release
#define MyAppPublisher "Requin Solutions Pvt. Ltd."
#define MyAppExeName "RequinAgent.exe"

[Setup]
; Fixed unique AppId GUID so upgrades cleanly replace previous versions
AppId={{B8F4E2A1-7C3D-4E9A-9F12-6A8D3E5C1B40}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
SetupIconFile=..\assets\workforceiq.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir=Output
OutputBaseFilename=RequinAgentSetup
AppMutex=Local\WorkforceIQAgentMutex
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\dist\RequinAgent\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
; Remove Windows auto-start entry created by the agent on uninstall
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "WorkforceIQAgent"; Flags: uninsdeletevalue dontcreatekey

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    // Ensure runtime auto-start registry value is removed even if created after install
    RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', 'WorkforceIQAgent');

    // Keep user data (%LOCALAPPDATA%\WorkforceIQ) unless explicitly confirmed in interactive uninstall
    if not UninstallSilent then
    begin
      DataDir := ExpandConstant('{localappdata}\WorkforceIQ');
      if DirExists(DataDir) then
      begin
        if MsgBox(
          'Do you also want to delete saved agent logs and local database in:' + #13#10 +
          DataDir + #13#10#13#10 +
          'Select No to keep your data.',
          mbConfirmation,
          MB_YESNO or MB_DEFBUTTON2
        ) = IDYES then
        begin
          DelTree(DataDir, True, True, True);
        end;
      end;
    end;
  end;
end;
