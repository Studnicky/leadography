#!/usr/bin/env bash
set -euo pipefail

repo="${1:-}"

if [[ -z "$repo" ]]; then
  echo "usage: scripts/setup-github-pages.sh OWNER/REPO" >&2
  exit 64
fi

if ! command -v gh >/dev/null 2>&1; then
  echo "gh is required to configure GitHub Pages" >&2
  exit 69
fi

gh auth status >/dev/null
gh repo view "$repo" >/dev/null

remote_url="git@github.com:${repo}.git"

if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$remote_url"
else
  git remote add origin "$remote_url"
fi

git push -u origin main

if gh api "repos/${repo}/pages" >/dev/null 2>&1; then
  gh api --method PUT "repos/${repo}/pages" -f build_type=workflow >/dev/null
else
  gh api --method POST "repos/${repo}/pages" -f build_type=workflow >/dev/null
fi

echo "GitHub Pages is configured for ${repo} using GitHub Actions."
echo "Deploys run from .github/workflows/pages.yml on pushes to main."
