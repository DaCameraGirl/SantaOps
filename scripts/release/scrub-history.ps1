<#
  RUN ONLY WITH ANGELA'S APPROVAL, before making the repository public.
  Rewrites the private repo history to:
    1. redact Meko account identity fields in docs/meko-probe.json in every commit (introduced in 05d087c)
    2. replace the personal commit email with DaCameraGirl's GitHub noreply address
  Then force-pushes main. Creates a backup branch first. Rewritten commits get new hashes.
#>
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent | Split-Path -Parent)
git diff --quiet; if ($LASTEXITCODE) { throw "Working tree not clean" }
git branch -f backup/pre-scrub HEAD
$env:FILTER_BRANCH_SQUELCH_WARNING = "1"
$tree = @'
if [ -f docs/meko-probe.json ]; then
  sed -E -i 's/("[a-z_]*(email|owner_name|user_id|user_name)[a-z_]*"[[:space:]]*:[[:space:]]*)"[^"]*"/\1"[redacted]"/g' docs/meko-probe.json
fi
'@
$env_ = @'
export GIT_AUTHOR_EMAIL="79058390+DaCameraGirl@users.noreply.github.com"
export GIT_COMMITTER_EMAIL="79058390+DaCameraGirl@users.noreply.github.com"
'@
git filter-branch -f --tree-filter $tree --env-filter $env_ -- main
$left = git log --all -p -- docs/meko-probe.json | Select-String -Pattern '@gmail\.com' -Quiet
if ($left -and (git log main -p | Select-String '@gmail\.com' -Quiet)) { throw "Email still present on main; not pushing" }
git push --force-with-lease origin main
git log --format='%h %ae %s' -5
"Done. Backup branch (local only): backup/pre-scrub. Delete it after verifying: git branch -D backup/pre-scrub"
