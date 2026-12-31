set -e
git clone -q "$REMOTE_URL" app
git -C app remote add other "$REMOTE_URL"
git -C app ls-remote other
