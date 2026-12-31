set -e
git clone -q "$REMOTE_URL" app
git -C app whatchanged --i-still-use-this -1
