set -e
git init -q --object-format=sha1 app
git -C app remote add origin "$REMOTE_URL"
git -C app fetch -q origin
