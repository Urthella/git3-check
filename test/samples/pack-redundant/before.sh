set -e
git clone -q "$REMOTE_URL" app
git -C app repack -ad
git -C app pack-redundant --i-still-use-this --all
