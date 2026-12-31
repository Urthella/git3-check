set -e
git init -q app
git -C app commit -q --allow-empty -m one
branch=$(sed 's|ref: refs/heads/||' app/.git/HEAD)
test "$branch" = "$(git -C app branch --show-current)"
test -s "app/.git/refs/heads/$branch"
