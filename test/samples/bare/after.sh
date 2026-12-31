set -e
git clone -q --mirror "$REMOTE_URL" mirror.git
git --git-dir=mirror.git fetch -q
GIT_DIR=mirror.git git log -1 --format=%s
