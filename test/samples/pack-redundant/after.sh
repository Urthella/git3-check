set -e
git clone -q "$REMOTE_URL" app
git -C app repack -ad
