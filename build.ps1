# Tests the app, builds it, signs it when this computer can, and makes dist\RetroAccessSetup.exe.
# -Version makes a test build with another version number, for trying the updater.
# -WithoutRecordings builds where the screens recorded from the game are missing. They are private, because they contain its text.
param([string]$Version, [switch]$WithoutRecordings)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$app = "$root\app"
$codesign = "$root\tools\codesign.py"
$setup = "$root\dist\RetroAccessSetup.exe"

# A number that is already out belongs to that program only.
$own = (Get-Content "$app\package.json" -Raw | ConvertFrom-Json).version
git -C $root fetch -q origin --tags 2>$null # a release makes its tag on GitHub
if (git -C $root tag --list "v$own") {
    $newer = git -C $root diff --name-only "v$own" -- app 2>$null
    if ($newer) { throw "Version $own is already out, and the app has changed since: $($newer -join ', '). Raise the version in app\package.json and add it to CHANGELOG.md." }
}

node --test --test-reporter=dot "$root\test\final-fantasy.test.js" "$root\test\final-fantasy-play.test.js" "$root\test\core.test.js" "$root\test\docs.test.js"
if ($LASTEXITCODE) { throw 'Tests failed.' }
if (-not $WithoutRecordings -and -not (Test-Path "$root\test\recorded\town.json")) { throw 'The recordings in test\recorded are missing, so most of the game was not tested. To build anyway, add -WithoutRecordings.' }
python "$root\tools\build_pages.py"
if ($LASTEXITCODE) { throw 'The web pages did not build.' }

& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /target:exe "/out:$app\speak\speak.exe" "$app\speak\speak.cs"
if ($LASTEXITCODE) { throw 'The speech helper did not build.' }

# NW.js injects one file, so the page scripts are joined.
(Get-Content "$app\page\scripts.json" -Raw | ConvertFrom-Json) | ForEach-Object { Get-Content "$app\page\$_" -Raw } | Set-Content "$app\page\bundle.js"

$dist = "$root\dist\RetroAccess"
robocopy "$root\runtime\nwjs" $dist /MIR /XD package.nw /NFL /NDL /NJH /NJS /NP | Out-Null
Move-Item "$dist\nw.exe" "$dist\RetroAccess.exe" -Force
# Cleared first: robocopy keeps an old copy of a file that is now left out.
Remove-Item "$dist\package.nw" -Recurse -ErrorAction SilentlyContinue
robocopy $app "$dist\package.nw" /E /XD "$app\page" /XF speak.cs SAAPI64.dll /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'Copying failed.' }
New-Item "$dist\package.nw\page" -ItemType Directory -Force | Out-Null
Copy-Item "$app\page\bundle.js" "$dist\package.nw\page"
Copy-Item "$root\THIRD-PARTY-NOTICES.txt" $dist
Copy-Item "$root\LICENSE" "$dist\LICENSE.txt"

if (-not $Version) { $Version = $own }
$now = Get-Date; $day = $now.Day
$th = if ($day -in 11..13) { 'th' } else { @('th', 'st', 'nd', 'rd')[$(if ($day % 10 -le 3) { $day % 10 } else { 0 })] }
$made = '{0} {1}{2} at {3}' -f $now.ToString('MMMM', [cultureinfo]'en-US'), $day, $th, $now.ToString('h:mm tt', [cultureinfo]'en-US')
(Get-Content "$app\package.json" -Raw).Replace("`"$own`"", "`"$Version`",`n  `"made`": `"$made`"") | Set-Content "$dist\package.nw\package.json" -NoNewline

$sign = Test-Path $codesign # only on Web Friendly Help's own computer
if ($sign) { python $codesign --can-sign; $sign = $LASTEXITCODE -eq 0 }
$options = @('/Q', "/DMyAppVersion=$Version")
if ($sign) {
    python $codesign "$dist\RetroAccess.exe" "$dist\package.nw\speak\speak.exe"
    if ($LASTEXITCODE) { throw 'Signing failed.' }
    # Inno Setup runs the signing tool itself, and that needs the Azure CLI on the path.
    $env:PATH += ";$env:ProgramFiles\Microsoft SDKs\Azure\CLI2\wbin"
    $options += '/DSign', "/Swfh=$(python $codesign --inno-sign-tool "$root\dist\signing.json")"
} else { Write-Warning 'NOT SIGNED: this computer cannot sign right now. The updater refuses an unsigned setup.' }
$iscc = "$env:LOCALAPPDATA\Programs", ${env:ProgramFiles(x86)}, $env:ProgramFiles | ForEach-Object { "$_\Inno Setup 6\ISCC.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'Install Inno Setup 6 to make the setup.' }
& $iscc @options "$root\tools\RetroAccess.iss"
if ($LASTEXITCODE) { throw 'The setup did not build.' }
Remove-Item "$root\dist\signing.json" -ErrorAction SilentlyContinue
if ($sign) {
    python $codesign --check $setup
    if ($LASTEXITCODE) { throw 'The setup came out unsigned.' }
    node --test --test-reporter=dot "$root\test\updater.test.js"
    if ($LASTEXITCODE) { throw 'Updater tests failed.' }
}
'Built {0}, version {1}, {2:n0} MB' -f $setup, $Version, ((Get-Item $setup).Length / 1MB)
exit 0
