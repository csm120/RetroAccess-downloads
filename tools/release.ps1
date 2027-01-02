# Publishes dist\RetroAccessSetup.exe as a GitHub release, with the newest CHANGELOG.md entry as its notes, and
# brings the website up to date. Players' copies look for updates in this repository.
# It stops if a page people read has not changed since the last release. Read that page against what changed, and either
# update it or name it in -StillRight, for example: -StillRight GAMES.md
# -CheckOnly does every check and publishes nothing.
param([string[]]$StillRight = @(), [switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\.."
$version = (Get-Content app\package.json -Raw | ConvertFrom-Json).version
$setup = 'dist\RetroAccessSetup.exe'

if (git status --porcelain) { throw 'Commit everything first.' }
git fetch -q origin --tags
if ((git rev-parse HEAD) -ne (git rev-parse origin/main)) { throw 'Merge to main and push first. A release is made from main.' }
node --test --test-reporter=dot test\docs.test.js
if ($LASTEXITCODE) { throw 'A page is out of step with the app.' }

$last = git describe --tags --abbrev=0 2>$null
if ($last -eq "v$version") { throw "$last is already out. Raise the version in app\package.json, add it to CHANGELOG.md, and build." }
if ($last) {
    $changed = git diff --name-only $last HEAD
    $behind = 'README.md', 'GETTING-STARTED.md', 'GAMES.md', 'CHANGELOG.md', 'ACCESSIBILITY.md' | Where-Object { $_ -notin $changed -and $_ -notin $StillRight }
    if ($behind) { throw "Not changed since ${last}: $($behind -join ', '). Update each one, or name it in -StillRight after checking it." }
}

python tools\codesign.py --check $setup
if ($LASTEXITCODE) { throw 'The setup is not signed.' }
$built = (Get-Item $setup).VersionInfo.ProductVersion.Trim()
if ($built -ne $version) { throw "The setup is version $built, not $version. Run build.ps1." }
if ((Get-Item $setup).LastWriteTime -lt (Get-ChildItem app -Recurse -File -Exclude bundle.js, speak.exe | Sort-Object LastWriteTime | Select-Object -Last 1).LastWriteTime) { throw 'The app changed after the setup was built. Run build.ps1.' }
if ($CheckOnly) { "Ready to release $version."; exit 0 }

$notes = New-TemporaryFile
((Get-Content CHANGELOG.md -Raw) -replace "`r", '' -split '(?m)^## ')[1] -replace '^.+\n+Version .+\n+', '' | Set-Content $notes
& "$PSScriptRoot\publish-pages.ps1"
$repo = 'csm120/RetroAccess'
gh release create "v$version" $setup -R $repo --target main --title "RetroAccess $version" --notes-file $notes
if ($LASTEXITCODE) { throw 'GitHub refused the release.' }
$there = gh api "repos/$repo/releases/latest" -q '.assets[0].digest'
if ($there -ne "sha256:$((Get-FileHash $setup).Hash.ToLower())") { throw 'The file on GitHub is not the file that was built.' }
Remove-Item $notes
node "$PSScriptRoot\check-public.js"
if ($LASTEXITCODE) { throw "Released $version, but players cannot get all of it yet. See what failed." }
"Released $version. The file on GitHub matches, and players can get them."
