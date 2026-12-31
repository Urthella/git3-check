set -e
echo "cargo::rerun-if-changed=.git/HEAD" > watched
git clone -q "$REMOTE_URL" app
cp "app/$(sed 's/.*=//' watched)" seen
git -C app switch -q -c other
! cmp -s "app/$(sed 's/.*=//' watched)" seen
