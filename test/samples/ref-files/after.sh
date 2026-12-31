set -e
git init -q app
git -C app commit -q --allow-empty -m one
branch=$(git -C app symbolic-ref --short HEAD)
test "$branch" = "$(git -C app branch --show-current)"
git -C app rev-parse -q --verify "refs/heads/$branch"
