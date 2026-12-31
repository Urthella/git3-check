set -e
git clone -q "$REMOTE_URL" app
git -C app switch -q -c other
test "$(git -C app symbolic-ref HEAD)" = refs/heads/other
