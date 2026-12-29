#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 ZHENG YI HENG

# Merges upstream into the current branch and stages the result, without
# committing. Settles by itself what needs no judgement; when something does,
# prints those files, undoes the merge and exits with 1.
#
#   git fetch https://github.com/sub-store-org/Sub-Store-Front-End.git master
#   bash scripts/merge-upstream.sh FETCH_HEAD
#
# Used by .github/workflows/sync-upstream.yml. Translations are combined by
# git itself (merge=union in .gitattributes).
set -euo pipefail

upstream="${1:-upstream/master}"
cd "$(git rev-parse --show-toplevel)"

# Ours in every case: upstream's edits to these are dropped, including files
# this repository removed. Keeping .github as it is also matters for pushing:
# the default Actions token may not change workflow files.
owned=(.github README.md NOTICE .editorconfig .gitattributes .husky vercel.json)

unmerged() { git diff --name-only --diff-filter=U -z; }

git merge --no-commit --no-ff "$upstream" >&2 || true
git rev-parse -q --verify MERGE_HEAD >/dev/null || { echo "The merge did not start." >&2; exit 2; }

for path in "${owned[@]}"; do
  git rm -r --quiet --force --ignore-unmatch -- "$path"
  if git cat-file -e "HEAD:$path" 2>/dev/null; then git checkout HEAD -- "$path"; fi
done

while IFS= read -r -d '' path; do
  if ! git cat-file -e ":2:$path" 2>/dev/null; then
    # We removed it, upstream edited it.
    git rm --quiet --force -- "$path"
  elif [[ "$path" =~ \.(png|ico|svg)$ ]]; then
    # Icons were redrawn for this design.
    git checkout --ours -- "$path" && git add -- "$path"
  elif [[ "$path" == package.json ]] && node scripts/merge-package-json.mjs >&2; then
    git add package.json
  fi
done < <(unmerged)

# This repository overrides some dependency versions (pnpm-workspace.yaml), so
# its lockfile always differs. Take upstream's and let pnpm apply ours again.
if ! unmerged | grep -qzxE 'package\.json|pnpm-workspace\.yaml' \
  && ! git diff --cached --quiet HEAD -- package.json pnpm-workspace.yaml pnpm-lock.yaml; then
  git checkout MERGE_HEAD -- pnpm-lock.yaml
  pnpm install --lockfile-only --ignore-scripts >&2
  git add pnpm-lock.yaml
fi

conflicts="$(unmerged | tr '\0' '\n')"
if [[ -n "$conflicts" ]]; then
  git merge --abort
  printf '%s\n' "$conflicts"
  exit 1
fi
