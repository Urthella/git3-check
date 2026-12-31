set -e
git clone -q "$REMOTE_URL" app
mkdir -p app/.git/remotes
echo "URL: $REMOTE_URL" > app/.git/remotes/other
git -C app ls-remote other
