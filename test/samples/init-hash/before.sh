set -e
git init -q app
git -C app remote add origin "$REMOTE_URL"
git -C app fetch -q origin
