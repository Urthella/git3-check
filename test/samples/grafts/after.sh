set -e
git clone -q "$REMOTE_URL" app
git -C app replace --graft HEAD
test "$(git -C app rev-list --count HEAD)" = 1
