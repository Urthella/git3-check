set -e
git init -q app
git -C app config core.commentChar auto
printf 'one\n\n#4 is fixed\nauto-merge is off\n' > message
GIT_EDITOR=true git -C app commit -q --allow-empty -e -F ../message
git -C app log -1 --format=%b | grep auto-merge
git -C app log -1 --format=%b | grep '#4'
