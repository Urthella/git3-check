set -e
git init -q -b master app
git -C app commit -q --allow-empty -m one
git -C app switch -q -c topic
git -C app diff --exit-code master
