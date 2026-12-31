set -e
git clone -q "$REMOTE_URL" app
git -C app rev-parse HEAD | git -C app name-rev --annotate-stdin
