set -e
git clone -q --mirror "$REMOTE_URL" mirror.git
git -C mirror.git fetch -q
cd mirror.git && git log -1 --format=%s
