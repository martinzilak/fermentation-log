#!/usr/bin/env bash
# Keeps this folder the same as its own repository. Called by the app's npm
# scripts: base:check, base:pull, base:push. See the README next to this folder.
#
# Everything is inside main(), so that bash has read the whole file before a
# pull replaces it.
set -euo pipefail

main() {
  local remote="${BASE_REMOTE:-git@github.com:martinzilak/personal-pwa-base.git}"
  local dir="src/base"
  cd "$(git rev-parse --show-toplevel)"
  record() { git subtree pull --quiet --squash --prefix="$dir" "$remote" main -m "Update the shared base"; }
  # Not a remote of the app, so its branches and tags don't mix with the app's.
  git fetch --quiet --no-tags "$remote" main
  local theirs ours ahead behind
  theirs="$(git rev-parse FETCH_HEAD)"
  # This folder's history as the repository would have it.
  ours="$(git subtree split --quiet --prefix="$dir" 2>/dev/null)"
  ahead="$(git rev-list --count "$theirs..$ours")"
  behind="$(git rev-list --count "$ours..$theirs")"

  case "${1:-check}" in
    check)
      [ -z "$(git status --porcelain -- "$dir")" ] || echo "Changes in $dir are not committed yet."
      if [ "$ahead" = 0 ] && [ "$behind" = 0 ]; then echo "$dir is the same as its repository."; return; fi
      if [ "$behind" != 0 ]; then
        echo "Not here yet ($behind), get them with 'npm run base:pull':"
        git log --format='  %s' "$ours..$theirs"
      fi
      if [ "$ahead" != 0 ]; then
        echo "Not sent yet ($ahead), send them with 'npm run base:push':"
        git log --format='  %s' "$theirs..$ours"
      fi
      return 1 ;;
    pull)
      [ "$behind" != 0 ] || { echo "Nothing new."; return; }
      [ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit your changes first."; return 1; }
      record ;;
    push)
      [ "$ahead" != 0 ] || { echo "Nothing to send."; return; }
      [ "$behind" = 0 ] || { echo "The repository has something newer. Run 'npm run base:pull' first."; return 1; }
      echo "These messages and changes become public:"
      git log --stat --format='%n  %s' "$theirs..$ours"
      if [ "${2:-}" != --yes ]; then echo; echo "Nothing sent. To send: npm run base:push -- --yes"; return; fi
      [ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Commit your changes first."; return 1; }
      git push "$remote" "$ours:refs/heads/main"
      # Changes no file, but tells git that both sides have this. Without it, the
      # next pull that touches the same lines is a conflict.
      record ;;
    *) echo "Usage: base.sh check|pull|push [--yes]"; return 2 ;;
  esac
}

main "$@"; exit
