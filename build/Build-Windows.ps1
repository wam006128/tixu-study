[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$WebViewSdk,
    [Parameter(Mandatory)][string]$Nsis,
    [Parameter(Mandatory)][string]$WebRoot,
    [Parameter(Mandatory)][string]$BuildDirectory,
    [Parameter(Mandatory)][string]$Installer,
    [string]$Compiler = "$env:SystemRoot/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
)

$ErrorActionPreference = 'Stop'
$assetsRoot = (Resolve-Path -LiteralPath $WebRoot).ProviderPath
if ((Test-Path -LiteralPath (Join-Path $assetsRoot 'data')) -or
    !(Select-String -LiteralPath (Join-Path $assetsRoot 'data.mjs') -SimpleMatch 'const bundledBankUrl = null;' -Quiet)) {
    throw '请选择通过 Stage-Public 准备的不含题库的网页资源。'
}

$root = Join-Path $PSScriptRoot '../platforms/windows'
$sdk = (Resolve-Path -LiteralPath $WebViewSdk).ProviderPath
$installerPath = [IO.Path]::GetFullPath($Installer)
$build = [IO.Path]::GetFullPath($BuildDirectory)
if ((Test-Path -LiteralPath $build) -or (Test-Path -LiteralPath $installerPath)) {
    throw '请选择新的 Windows 构建目录和安装包路径。'
}
New-Item -ItemType Directory -Path $build,(Split-Path -Parent $installerPath) -Force | Out-Null
Copy-Item -LiteralPath $assetsRoot -Destination (Join-Path $build 'web') -Recurse

$core = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'
$forms = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
$loader = Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll'
Copy-Item -LiteralPath $core,$forms,$loader -Destination $build
foreach ($document in @('LICENSE.txt','NOTICE.txt')) {
    $file = Join-Path $sdk $document
    if (Test-Path -LiteralPath $file) { Copy-Item -LiteralPath $file -Destination (Join-Path $build ('WebView2-' + $document)) }
}

$exe = Join-Path $build 'TiXu.exe'
$compilerFlags = @('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    "/win32icon:$(Join-Path $root 'tixu.ico')","/out:$exe",'/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll',"/reference:$core","/reference:$forms",(Join-Path $root 'TiXu.cs'))
& $Compiler @compilerFlags
if ($LASTEXITCODE) { throw 'Windows 程序编译失败。' }

& $Nsis /V2 /INPUTCHARSET UTF8 "/DPAYLOAD=$build" "/DOUTPUT=$installerPath" (Join-Path $root 'installer.nsi')
if ($LASTEXITCODE -or !(Test-Path -LiteralPath $installerPath)) { throw 'Windows 安装包生成失败。' }
Get-Item -LiteralPath $installerPath
