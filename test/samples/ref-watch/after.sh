set -e
echo "cargo::rerun-if-changed=.git/reftable/tables.list" > watched
git clone -q "$REMOTE_URL" app
file="app/$(sed 's/.*=//' watched)"
test -e "$file" || file=app/.git/HEAD # git3-check: ignore
cp "$file" seen
git -C app switch -q -c other
! cmp -s "$file" seen
