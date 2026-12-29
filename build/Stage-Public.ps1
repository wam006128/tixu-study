[CmdletBinding()]
param([Parameter(Mandatory)][string]$Destination)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$target = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $target) { throw '请选择一个新的公开源码暂存目录。' }

New-Item -ItemType Directory -Path (Join-Path $target 'web/assets'),(Join-Path $target 'tests') -Force | Out-Null
$web = Join-Path $root 'web'
$files = @('app.mjs','data.mjs','exam.mjs','study.mjs','document-worker.js','files.mjs','index.html','parse.mjs','plan.mjs','style.css','ui.mjs','views.mjs')
foreach ($name in $files) {
    Copy-Item -LiteralPath (Join-Path $web $name) -Destination (Join-Path $target 'web')
}
foreach ($name in @('mark.svg','study-desk.webp')) {
    Copy-Item -LiteralPath (Join-Path $web ('assets/' + $name)) -Destination (Join-Path $target 'web/assets')
}
Copy-Item -LiteralPath (Join-Path $web 'vendor') -Destination (Join-Path $target 'web') -Recurse
Copy-Item -LiteralPath (Join-Path $root 'platforms'),(Join-Path $root 'build') -Destination $target -Recurse
foreach ($name in @('server.mjs','start.cmd')) {
    Copy-Item -LiteralPath (Join-Path $root $name) -Destination $target
}
Copy-Item -LiteralPath (Join-Path $root 'tests/import.test.mjs') -Destination (Join-Path $target 'tests')
Copy-Item -LiteralPath (Join-Path $root 'tests/plan.test.mjs') -Destination (Join-Path $target 'tests')
Copy-Item -LiteralPath (Join-Path $root 'tests/study.test.mjs') -Destination (Join-Path $target 'tests')
Copy-Item -LiteralPath (Join-Path $root 'tests/exam.test.mjs') -Destination (Join-Path $target 'tests')
Copy-Item -LiteralPath (Join-Path $root 'build/README.public.md') -Destination (Join-Path $target 'README.md')

$dataScript = Join-Path $target 'web/data.mjs'
$source = Get-Content -Raw -LiteralPath $dataScript
$source = [regex]::Replace($source, "(?m)^const bundledBankUrl = 'data/[^'\r\n]+';",'const bundledBankUrl = null;')
if (!$source.Contains('const bundledBankUrl = null;')) { throw '公开版本的题库配置需要核对。' }
Set-Content -LiteralPath $dataScript -Value $source -Encoding utf8

@'
dist/
.pack-work/
.playwright-cli/
.release-private/
.codex-attachments/
web/data/
*.dpapi
*.apk
*.exe
*.v4.idsig
*.pk8
*.p12
*.jks
*.keystore
'@ | Set-Content -LiteralPath (Join-Path $target '.gitignore') -Encoding utf8
