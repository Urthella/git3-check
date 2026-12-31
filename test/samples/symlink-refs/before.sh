set -e
git clone -q --ref-format=files "$REMOTE_URL" app
git -C app config core.preferSymlinkRefs true
git -C app switch -q -c other
test -L app/.git/HEAD
