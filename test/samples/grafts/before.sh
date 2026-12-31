set -e
git clone -q "$REMOTE_URL" app
git -C app rev-parse HEAD > app/.git/info/grafts
test "$(git -C app rev-list --count HEAD)" = 1
