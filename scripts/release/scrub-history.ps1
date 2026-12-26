<#
  RUN ONLY WITH ANGELA'S EXPLICIT APPROVAL, before making the repository public.
  1. Verifies a private backup bundle exists (Desktop\SantaOps-PRIVATE-Backup).
  2. Rehearses the rewrite in a throwaway clone (must print REHEARSAL PASSED).
  3. Rewrites this clone with scripts/release/scrub-history.sh and force-pushes main + tags.
#>
$ErrorActionPreference = "Stop"
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)
$bash = "C:\Program Files\Git\bin\bash.exe"
$backup = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SantaOps-PRIVATE-Backup\SantaOps-full-history-pre-scrub.bundle'
git bundle create $backup --all; git bundle verify $backup
if ((git status --porcelain) -ne $null) { throw "Commit or stash changes first" }
$sh = (Resolve-Path scripts/release/scrub-history.sh).Path -replace '\\','/'
$tmp = Join-Path $env:TEMP "santaops-scrub-check"; Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
git clone -q --no-local . $tmp
$out = & $bash -c "cd '$($tmp -replace '\\','/')' && bash '$sh' --verify" 2>&1
if (-not ($out -match 'REHEARSAL PASSED')) { $out; throw "Rehearsal failed; nothing changed" }
& $bash -c "bash '$sh'"
git push --force origin main
git push --force origin --tags
git log --format='%h %ae %s' -5
