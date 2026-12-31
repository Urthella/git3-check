import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkText } from "../src/scan.ts";

const rules = (text: string, file = "x.sh") => checkText(file, text).map((f) => `${f.line} ${f.rule}`);

/** What is reported, by the text of one file. */
const cases: [string, string[]][] = [
  // Reading ref files, in several languages.
  ["cat .git/HEAD", ["1 ref-files"]],
  ["cat '.git\\refs\\heads\\main'", ["1 ref-files"]],
  ["Path('.git') / 'packed-refs'", ["1 ref-files"]],
  ["fs.readFileSync(path.join(root, '.git', 'HEAD'))", ["1 ref-files"]],
  ["filepath.Join(gitDir, \"refs\", \"heads\")", ["1 ref-files"]],
  ["cat \"$(git rev-parse --git-dir)/logs/HEAD\"", ["1 ref-files"]],
  ["cat $GIT_DIR/ORIG_HEAD", ["1 ref-files"]],
  ["cat $(git rev-parse --git-path HEAD)", ["1 ref-files"]],
  ["ignore: ['.git', 'logs', 'node_modules']", []],
  ["test -f .git/HEAD", []],
  ["if (existsSync('.git/HEAD')) return", []],
  ["cat .git/FETCH_HEAD .git/config .github/HEAD", []],
  ["# cat .git/HEAD", []],
  ["cat .git/HEAD # git3-check: ignore", []],
  ["println!(\"cargo:rerun-if-changed=.git/HEAD\");", ["1 ref-watch"]],
  ["println!(\"cargo::rerun-if-changed={git_dir}/refs/heads\");", ["1 ref-watch"]],
  ["[ -r .git/HEAD ] && branch=$(cat .git/HEAD)", ["1 ref-files"]],
  ["existsSync('.git/HEAD') ? readFileSync('.git/HEAD') : ''", ["1 ref-files"]],
  ["fs::read(git_dir.join(\"HEAD\"))", ["1 ref-files"]],
  ["cat $(git rev-parse --git-common-dir)/packed-refs", ["1 ref-files"]],
  ["readFileSync(gitDir + '/HEAD')", ["1 ref-files"]],
  ["println!(\"cargo:rerun-if-changed={}/HEAD\", git_dir.display());", ["1 ref-watch"]],
  ["println!(\"cargo:rerun-if-changed={}/HEAD\", other);", []],
  // The hash of a repository that is made here.
  ["git init\ngit add .\ngit remote add origin git@github.com:a/b.git\ngit push -u origin main", ["1 init-hash"]],
  ["git init\ngit remote add origin https://example.com/a/b", ["1 init-hash"]],
  ["git init\ngit fetch --depth 1 $url", ["1 init-hash"]],
  ["git init\ngit submodule add https://example.com/a/b", ["1 init-hash"]],
  ["git init\ngit remote add origin \"https://example.com/a/b\"\ngit push https://example.com/a/b", ["1 init-hash"]],
  ["git init --bare /srv/b\ngit push https://example.com/a/b", []],
  ["git init\ngit pull \"https://example.com/a/b\"", ["1 init-hash"]],
  ["git init --object-format=sha1\ngit fetch https://example.com/a/b", []],
  ["export GIT_DEFAULT_HASH=sha1\ngit init\ngit fetch https://example.com/a/b", []],
  ["git init --bare $remote\ngit init app\ngit remote add origin ${remote}", []],
  ["git init a\ngit remote add origin ../b", []],
  ["git clone https://example.com/a/b\ngit fetch https://example.com/a/b", []],
  ["git init a\ngit -C z fetch https://example.com/a/b", []],
  ["git init x/a\ngit -C a fetch https://example.com/a/b", ["1 init-hash"]],
  ["git init\ngit fetch origin \"$SHA\"", []],
  ["git init\ngit remote add origin file://$PWD/b", []],
  // Its branch.
  ["git init\ngit push there HEAD:master", []],
  ["git init\ngit switch --create master\ngit log master", []],
  ["git init\ngit log master.txt", []],
  ["git init\ngit log master..topic", ["2 init-branch"]],
  ["git init\ngit push here master", ["2 init-branch"]],
  ["git init -b master\ngit push here master", []],
  ["git init --initial-branch=master\ngit push here master", []],
  ["git config --global init.defaultBranch master\ngit init\ngit push here master", []],
  ["git init\ngit checkout -b master\ngit push here master", []],
  ["git init\ngit branch -M master\ngit push here master", []],
  ["git init\ngit fetch ../b master\ngit checkout master", []],
  ["git init\ngit diff origin/master", []],
  ["git init\ngit push here main\necho master", []],
  ["git push here master\ngit init", []],
  // Walking into a bare repository.
  ["git init --bare /srv/app\ncd /srv/app\ngit log", ["2 bare"]],
  ["git init --bare -b main /srv/app/\ngit -C /srv/app log", ["2 bare"]],
  ["git clone --mirror https://example.com/a/b.git\ncd b.git && git log", ["2 bare"]],
  ["git clone --mirror https://example.com/a/b cache\ncd cache", []],
  ["git clone --bare --depth 1 \"$url\" \"$to\"\npushd \"${to}\"\ngit log", ["2 bare"]],
  ["git -C site.git gc", ["1 bare"]],
  ["git --git-dir=site.git gc", []],
  ["git -C site.git --git-dir=. gc", []],
  ["git -C .git gc", []],
  ["cd site", []],
  ["git config --global safe.bareRepository all\ngit -C site.git gc", []],
  ["execFileSync('git', ['init', '--bare', remote]);\nexecFileSync('git', ['log'], { cwd: remote });", ["2 bare"]],
  ["git clone https://example.com/a my.git && cd my.git && git log", []],
  ["cd app.git && ls", []],
  ["cd app.git && ls && cd .. && git log", []],
  ["(cd app.git && ls)\ngit log", []],
  ["(cd app.git && git log)", ["1 bare"]],
  ["cd app.git\nls\ncd ..\ngit log", []],
  ["mkdir s.git; cd s.git; git init --bare", []],
  ["cd s.git; GIT_DIR=. git log", []],
  ["cd s.git\ngit --git-dir=. log", []],
  ["cd s.git\nGIT_DIR=. git log", []],
  ["cd s.git\ngit log\ngit log", ["1 bare"]],
  // Commands and settings that are gone.
  ["git config alias.wc whatchanged", ["1 whatchanged"]],
  ["git -c color.ui=false -C app whatchanged -p", ["1 whatchanged"]],
  ["[alias]\n  wc = whatchanged", ["2 whatchanged"]],
  ["subprocess.run([\"git\", \"whatchanged\"])", ["1 whatchanged"]],
  ["git log whatchanged", []],
  ["git pack-redundant --all", ["1 pack-redundant"]],
  ["git name-rev --tags --stdin < log", ["1 name-rev-stdin"]],
  ["git name-rev --annotate-stdin; git cat-file --stdin", []],
  ["git config --global core.commentChar auto", ["1 comment-auto"]],
  ["git -c core.commentString=auto commit", ["1 comment-auto"]],
  ["[core]\n\tcommentchar = auto", ["2 comment-auto"]],
  ["git config core.commentChar ';'", []],
  ["[core]\n\tpreferSymlinkRefs = true", ["2 symlink-refs"]],
  ["git config core.prefersymlinkrefs false", []],
  ["echo $a $b >> .git/info/grafts", ["1 grafts"]],
  ["cat .git/remotes/origin", ["1 old-remotes"]],
  ["ls .git/refs/remotes/origin", ["1 ref-files"]],
  // Building Git.
  ["RUN curl -L https://mirrors.edge.kernel.org/pub/software/scm/git/git-2.50.0.tar.gz | tar xz && make", ["1 needs-rust"]],
  ["RUN apt-get install cargo\nRUN git clone https://github.com/git/git && make", []],
  ["RUN git clone https://github.com/git/git-scm.com", []],
  ["RUN git clone https://github.com/git/git.git", ["1 needs-rust"]],
  ["see https://github.com/git/git/commit/abc or https://github.com/git/git", []],
];
for (const [text, want] of cases) test(text.replaceAll("\n", " ⏎ "), () => assert.deepEqual(rules(text), want));

test("in a document only the code blocks count, one by one", () => {
  const text = "Never read `.git/HEAD`:\n\n```sh\n$ cat .git/HEAD\n```\n\ncat .git/HEAD\n\n> ```\n> git init\n> # cat .git/HEAD\n> ```\n\n```\ngit push https://example.com/a/b\n```\n";
  assert.deepEqual(rules(text, "README.md"), ["4 ref-files"]);
});

test("a block goes on until a fence that is as long as the first", () => {
  assert.deepEqual(rules("````md\n```sh\ncat .git/HEAD\n```\n````\ncat .git/HEAD\n~~~\n```\ncat .git/HEAD\n~~~", "a.md"), ["3 ref-files", "9 ref-files"]);
});

test("a fence with a language does not close a block", () => {
  assert.deepEqual(rules("```\n```sh\ncat .git/HEAD\n```", "a.md"), ["3 ref-files"]);
});

test("a long line takes no time", () => {
  const start = performance.now();
  for (const part of ["git is a tool and ", "git -c a ", "git -a -b ", "rerun-if-changed=.git ", "cd a.git "]) rules(part.repeat(200_000 / part.length));
  assert.ok(performance.now() - start < 3000, `${performance.now() - start} ms`);
});

const dir = mkdtempSync(join(tmpdir(), "git3-check-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, [main, ...args], { encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: join(dir, "none"), GIT_CONFIG_NOSYSTEM: "1" } });
  return { code: r.status, out: r.stdout.replaceAll("\\", "/"), err: r.stderr };
};

test("the command checks tracked files, the .git folder and the configuration", () => {
  const app = join(dir, "app"), git = (...args: string[]) => execFileSync("git", ["-C", app, ...args]);
  mkdirSync(join(app, "sub"), { recursive: true });
  git("init", "-q", "--object-format=sha1");
  assert.deepEqual(cli(app), { code: 0, out: "0 findings; 0 files checked\n", err: "" });

  writeFileSync(join(app, "a.sh"), "git whatchanged\n");
  writeFileSync(join(app, "untracked.sh"), "git whatchanged\n");
  writeFileSync(join(app, "picture"), "git whatchanged\n\0");
  git("add", "a.sh", "picture");
  git("update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},sub`);
  const { code, out } = cli(join(app, "sub"));
  assert.equal(code, 1);
  assert.equal(out, "a.sh:1: [whatchanged] git whatchanged is removed\n    instead: git log --raw\n1 finding; 1 file checked, 1 not (not text, over 1 MB, or not readable)\n");

  git("rm", "-q", "--cached", "a.sh", "picture", "sub");
  mkdirSync(join(app, ".git", "remotes"), { recursive: true });
  mkdirSync(join(app, ".git", "info"), { recursive: true });
  writeFileSync(join(app, ".git", "remotes", "old"), "URL: ../b\n");
  writeFileSync(join(app, ".git", "info", "grafts"), "\n");
  assert.deepEqual(cli(app).out.match(/\[.*?\]/g), ["[old-remotes]"]);
  writeFileSync(join(app, ".git", "info", "grafts"), `${"0".repeat(40)}\n`);
  git("config", "core.commentChar", "auto");
  git("config", "core.preferSymlinkRefs", "true");
  assert.deepEqual(cli(app).out.match(/\[.*?\]/g), ["[grafts]", "[old-remotes]", "[comment-auto]", "[symlink-refs]"]);
});

test("the command fails with 2 when it cannot look", () => {
  assert.equal(cli(dir).code, 2);
  assert.match(cli(dir).err, /^git3-check: fatal: not a git repository/);
  assert.equal(cli("--fix").code, 2);
  assert.equal(cli("--help").code, 0);
});
