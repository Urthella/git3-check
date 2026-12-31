# git3-check

[![ci](https://github.com/Urthella/git3-check/actions/workflows/ci.yml/badge.svg)](https://github.com/Urthella/git3-check/actions/workflows/ci.yml)

Finds what Git 3.0 will break in your scripts, CI, code and `.git` folder, before it is released.

Git 3.0 has no date yet, and [its plan](https://git-scm.com/docs/BreakingChanges) can still change. But most of
what it lists can be tried today. Many are new defaults, and those break things in places that nobody thinks of as "using Git":

- `git init` makes a SHA-256 repository. `git init && git fetch https://…` then fails with
  `mismatched algorithms`, because the other side is SHA-1. So does the first push of a new project to
  an empty SHA-1 repository on a server.
- New repositories **and new clones** keep their branches in `.git/reftable`. `.git/HEAD` still exists, but
  it always says `ref: refs/heads/.invalid`, so a build that reads it gets a wrong answer and no error.
- Git no longer works inside a bare repository that it was not pointed to: `cd site.git && git log` fails.

```sh
git clone https://github.com/Urthella/git3-check
node git3-check/src/main.ts ../app        # or no folder, for the one you are in
```

```text
build.rs:4: [ref-watch] in new repositories and clones .git/HEAD never changes and there is no loose ref, so Cargo does not run the build script after a commit or a switch
    instead: watch .git/reftable/tables.list as well when it exists
ci/vendor.sh:1: [init-hash] git init makes a SHA-256 repository, which cannot fetch from or push to a SHA-1 one (line 2)
    instead: git init --object-format=sha1, or git clone
2 findings; 2 files checked
```

It exits with 1 when it finds something, 2 when it cannot look, and 0 otherwise. It needs Node 24 and
Git, changes nothing and sends nothing.

## What it finds

| Rule | What breaks |
|---|---|
| `ref-files` | reading or writing `.git/HEAD`, `.git/refs/…`, `.git/packed-refs`, `.git/logs/…` |
| `ref-watch` | a Cargo build script that watches `.git/HEAD` to notice a new commit |
| `init-hash` | `git init`, and then a fetch, push or submodule from somewhere else |
| `init-branch` | `git init`, and then `master` |
| `bare` | Git in a bare repository, after `cd`, with `git -C` or with a working directory |
| `whatchanged`, `pack-redundant`, `name-rev-stdin` | commands and options that are removed |
| `comment-auto`, `symlink-refs` | `core.commentChar=auto` and `core.preferSymlinkRefs=true` |
| `grafts`, `old-remotes` | `.git/info/grafts`, `.git/branches/` and `.git/remotes/` |
| `needs-rust` | building Git from source without Rust |

It reads the files that Git tracks, only the code blocks of Markdown files, and also looks into your
`.git` folder and Git configuration. A line with `git3-check: ignore` is left out.

## What it does not find

It looks at one line at a time and remembers little: which repositories a file made, and how. It does not
run your code, so it misses a command that is put together from pieces, or a remote that another file
adds. A finding is a line to look at, not a proof, and no findings is not a promise.

Object IDs that are assumed to be 40 characters long also break with SHA-256.
[oidlint](https://github.com/UjwalAKrishna/oidlint) looks for those, so this does not.

Your existing repositories stay as they are: 3.0 changes no hash, no ref format and no branch name of a
repository that you already have. `git checkout` stays too.

## Is it right?

Every rule but `needs-rust` has [two scripts](test/samples): one that Git 3.0 breaks, and the same one
repaired. The tests check that only the first is reported, and Git itself has to agree: the first works
today and fails in 3.0, and the second works in both.

"3.0" is Git 2.98 built with `WITH_BREAKING_CHANGES`, the switch with which the Git project tests 3.0. It still
reads grafts, so that rule rests on the plan alone.
CI builds it, and `GIT3=/path/to/git/bin-wrappers npm test` uses yours. Without it, the tests use today's
Git with the new defaults switched on, which leaves out the rules about removals.

## Development

```sh
nix develop   # or Node 24
npm ci
npm test
```

MIT
