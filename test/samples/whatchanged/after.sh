set -e
git clone -q "$REMOTE_URL" app
git -C app log --raw -1
