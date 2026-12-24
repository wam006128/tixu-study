[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Sdk,
    [Parameter(Mandatory)][string]$Jdk,
    [Parameter(Mandatory)][string]$WebRoot,
    [Parameter(Mandatory)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$assetsRoot = (Resolve-Path -LiteralPath $WebRoot).ProviderPath
if ((Test-Path -LiteralPath (Join-Path $assetsRoot 'data')) -or
    !(Select-String -LiteralPath (Join-Path $assetsRoot 'data.mjs') -SimpleMatch 'const bundledBankUrl = null;' -Quiet)) {
    throw '请选择通过 Stage-Public 准备的不含题库的网页资源。'
}

$root = Join-Path $PSScriptRoot '../platforms/android'
$tools = Join-Path $Sdk 'build-tools/35.0.0'
$platformJar = Join-Path $Sdk 'platforms/android-35/android.jar'
$build = [IO.Path]::GetFullPath($OutputDirectory)
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$assets = Join-Path $build 'assets'
$resourceZip = Join-Path $build 'resources.zip'
$resourceApk = Join-Path $build 'resources.apk'
$classJar = Join-Path $build 'classes.jar'
$aligned = Join-Path $build 'TiXu-Android-unsigned.apk'

if (Test-Path -LiteralPath $build) { throw '请选择一个新的 Android 构建目录。' }
New-Item -ItemType Directory -Force -Path $build,$classes,$dex,$assets | Out-Null
Copy-Item -LiteralPath $assetsRoot -Destination (Join-Path $assets 'web') -Recurse

function Run-AndroidTool([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE) { throw ('构建工具返回 ' + $LASTEXITCODE + ' ' + [IO.Path]::GetFileName($Tool)) }
}

$aapt = Join-Path $tools 'aapt2.exe'
Run-AndroidTool $aapt @('compile','--dir',(Join-Path $root 'res'),'-o',$resourceZip)
Run-AndroidTool $aapt @('link','-I',$platformJar,'--manifest',(Join-Path $root 'AndroidManifest.xml'),
    '-o',$resourceApk,$resourceZip)
$sources = @(Get-ChildItem -LiteralPath (Join-Path $root 'src') -Recurse -File -Filter '*.java' | Select-Object -ExpandProperty FullName)
Run-AndroidTool (Join-Path $Jdk 'bin/javac.exe') (@('--release','8','-encoding','UTF-8','-cp',$platformJar,'-d',$classes) + $sources)
Run-AndroidTool (Join-Path $Jdk 'bin/jar.exe') @("-J-Djava.io.tmpdir=$build",'cf',$classJar,'-C',$classes,'.')
Run-AndroidTool (Join-Path $Jdk 'bin/java.exe') @('-cp',(Join-Path $tools 'lib/d8.jar'),'com.android.tools.r8.D8',
    '--release','--min-api','26','--lib',$platformJar,'--output',$dex,$classJar)
Run-AndroidTool (Join-Path $Jdk 'bin/jar.exe') @("-J-Djava.io.tmpdir=$build",'uf',$resourceApk,'-C',$dex,'classes.dex','-C',$build,'assets')
Run-AndroidTool (Join-Path $tools 'zipalign.exe') @('-f','4',$resourceApk,$aligned)
Run-AndroidTool (Join-Path $tools 'zipalign.exe') @('-c','4',$aligned)
Get-Item -LiteralPath $aligned
