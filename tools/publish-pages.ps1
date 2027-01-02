# Brings the website, which is this repository's docs folder on the main branch, up to date with the pages.
# release.ps1 runs this for every release. It can be run by itself after correcting a page.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\.."
if (git -C $root status --porcelain) { throw 'Commit everything first.' }
git -C $root fetch -q origin
if ((git -C $root rev-parse HEAD) -ne (git -C $root rev-parse origin/main)) { throw 'Merge to main and push first. The website is made from main.' }

node --test --test-reporter=dot "$root\test\docs.test.js"
if ($LASTEXITCODE) { throw 'A page is out of step with the app.' }
python "$root\tools\build_pages.py"
if ($LASTEXITCODE) { throw 'The web pages did not build.' }
Copy-Item "$root\dist\site\*.html", "$root\dist\site\.nojekyll" "$root\docs"
git -C $root add docs 2>$null
if (git -C $root status --porcelain) {
    $version = (Get-Content "$root\app\package.json" -Raw | ConvertFrom-Json).version
    git -C $root commit -q -m "Website for RetroAccess $version"
    git -C $root push -q origin HEAD:main
    if ($LASTEXITCODE) { throw 'GitHub refused the website.' }
    'Updated the website.'
} else { 'The website is already up to date.' }
