; Instalador do Baloneamento (Inno Setup 7). Normalmente é chamado pelo construir.ps1.
; Instala só para o usuário (sem senha de administrador) em %LOCALAPPDATA%\Programs\Baloneamento.

#ifndef Fonte
  #define Fonte "..\dist\Baloneamento"
#endif
#ifndef Versao
  #define Versao "1.1.0"
#endif

[Setup]
AppId={{4E5595EF-D2D1-4007-9CC5-B97B736F4109}
AppName={cm:NomePrograma}
AppVersion={#Versao}
AppVerName={cm:NomePrograma} {#Versao}
AppPublisher=Bruno Fukahori
AppPublisherURL=https://github.com/bfukahori/baloneamento
AppSupportURL=https://github.com/bfukahori/baloneamento/issues
AppComments=Numeração de cotas (baloneamento) em desenhos técnicos PDF, DWG, DXF e imagem
DefaultDirName={autopf}\Baloneamento
DefaultGroupName=Baloneamento
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=Saida
OutputBaseFilename=Ballooning-Setup
SetupIconFile=..\Ícone\baloneamento.ico
UninstallDisplayIcon={app}\Baloneamento.exe
UninstallDisplayName={cm:NomePrograma}
WizardStyle=modern
WizardImageFile=assistente_grande.bmp,assistente_grande_2x.bmp
WizardSmallImageFile=assistente_pequeno.bmp,assistente_pequeno_2x.bmp
Compression=lzma2/ultra64
SolidCompression=yes
CloseApplications=yes
ShowLanguageDialog=no

#include "idiomas.iss"

[Tasks]
Name: "atalho"; Description: "{cm:Atalho}"
Name: "menu"; Description: "{cm:Menu}"

[Files]
Source: "{#Fonte}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "LEIA-ME.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENCA.txt"; Flags: ignoreversion
Source: "..\AVISOS-DE-TERCEIROS.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\exemplo\placa-exemplo.pdf"; DestDir: "{app}\Exemplo"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{cm:NomePrograma}"; Filename: "{app}\Baloneamento.exe"
Name: "{autodesktop}\{cm:NomePrograma}"; Filename: "{app}\Baloneamento.exe"; Tasks: atalho

[Registry]
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\Baloneamento"; ValueType: string; ValueData: "{cm:Verbo}"; Flags: uninsdeletekey; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\Baloneamento"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\Baloneamento.exe"",0"; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.pdf\shell\Baloneamento\command"; ValueType: string; ValueData: """{app}\Baloneamento.exe"" ""%1"""; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dwg\shell\Baloneamento"; ValueType: string; ValueData: "{cm:Verbo}"; Flags: uninsdeletekey; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dwg\shell\Baloneamento"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\Baloneamento.exe"",0"; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dwg\shell\Baloneamento\command"; ValueType: string; ValueData: """{app}\Baloneamento.exe"" ""%1"""; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dxf\shell\Baloneamento"; ValueType: string; ValueData: "{cm:Verbo}"; Flags: uninsdeletekey; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dxf\shell\Baloneamento"; ValueType: string; ValueName: "Icon"; ValueData: """{app}\Baloneamento.exe"",0"; Tasks: menu
Root: HKCU; Subkey: "Software\Classes\SystemFileAssociations\.dxf\shell\Baloneamento\command"; ValueType: string; ValueData: """{app}\Baloneamento.exe"" ""%1"""; Tasks: menu

[Run]
Filename: "{app}\Baloneamento.exe"; Description: "{cm:AbrirAgora}"; Flags: nowait postinstall skipifsilent
; atualização feita pelo próprio programa (instalador silencioso com /REABRIR=1): abre de novo no fim
Filename: "{app}\Baloneamento.exe"; Flags: nowait; Check: Reabrir

[Code]
function Reabrir: Boolean;
begin
  Result := ExpandConstant('{param:REABRIR|0}') = '1';
end;
