/** One thing in a file that Git 3.0 changes. */
export type Finding = { file: string; line: number; rule: string; why: string; fix: string };

const REF_FILES = "(?:HEAD|ORIG_HEAD|refs|packed-refs|logs)\\b";
const GIT_DIR = "(?:\\.git|git[_-]?(?:common[_-]?)?dir)";
/** A test whether .git/HEAD or .git/refs exists, which is as true in 3.0 as before. */
const EXISTS = /(?:\s-[defhLrs]\s+|exists\w*\(\s*)["'`]?[^\s"'`]*\.git\/(?:HEAD|refs)(?![\w/-])/gi;
const JOINS = /join|resolve|combine|path/i;

/** Git with its global options, then `sub`. The line has gone through `plain`. */
const git = (sub: string) => new RegExp(String.raw`(?<![\w./-])git(?:\.exe)?(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+(?:${sub})(?![\w-])`);

/** Turns `run("git", ["init", "--bare", dir])` into `git init --bare dir`, and drops quotes. */
const plain = (line: string) => line.replace(/["'`]\s*,\s*\[?\s*["'`]?/g, " ").replace(/["'`]/g, "").replace(/\$\{(\w+)\}/g, "$$$1");

const INIT = git("init"), CLONE = git("clone"), TALK = git("fetch|pull|push"), ADD = git("remote\\s+add|remote\\s+set-url|submodule\\s+add");
const IN = /(?<![\w./-])git(?:\s+(?:-c\s+\S+|--?[\w-]+(?:=\S+)?))*?\s+-C\s+([^\s;&|),]+)/;
const isComment = (line: string) => /^\s*(#(?!!)|\/\/|\*|<!--|--\s|rem\s)/i.test(line);
const isElsewhere = (word: string) => /^((?!file:)\w+:\/\/|[\w.-]+@[\w.-]+:|\$|<)/.test(word);

const VALUED = /^(?:-[bcojt]|--(?:initial-branch|template|origin|branch|config|reference|depth|deepen|jobs|name|upload-pack|receive-pack|refmap))$/;
const withoutOptions = (words: string[]) => words.filter((w, n) => !w.startsWith("-") && !VALUED.test(words[n - 1] ?? ""));
const sameFolder = (a: string, b: string) => a.replace(/\/$/, "").split("/").pop() === b.replace(/\/$/, "").split("/").pop();

/** The words of the command that `at` starts, up to the end of that command. */
function words(line: string, at: RegExp): string[] {
  const m = at.exec(line);
  return m ? line.slice(m.index + m[0].length).split(/&&|\|\||[;|)\]]|\s#/)[0].trim().split(/\s+/).filter(Boolean) : [];
}

const RULES: { rule: string; test: (raw: string, line: string) => boolean; why: string; fix: string }[] = [
  {
    rule: "ref-files",
    test: (raw) =>
      !/rerun-if-changed/.test(raw) && [
        new RegExp(String.raw`${GIT_DIR}["'\x60)}]*\s*(?:\+\s*["'\x60]\s*)?[/\\]+\s*["'\x60]?${REF_FILES}`, "i"),
        new RegExp(String.raw`${GIT_DIR}\.join\(\s*["']${REF_FILES}`, "i"),
        ...(JOINS.test(raw) ? [new RegExp(String.raw`${GIT_DIR}["'\x60]?\s*,\s*["'\x60]${REF_FILES}`, "i")] : []),
        new RegExp(`--git-path\\s+${REF_FILES}`),
      ].some((r) => r.test(raw.replace(EXISTS, ""))),
    why: "new repositories and clones keep refs in .git/reftable: .git/HEAD always says refs/heads/.invalid, and there is no loose ref, packed-refs or log",
    fix: "ask Git: git rev-parse HEAD, git symbolic-ref HEAD, git for-each-ref, git reflog",
  },
  {
    rule: "ref-watch",
    test: (raw) => new RegExp(GIT_DIR, "i").test(raw) && new RegExp(String.raw`rerun-if-changed=\S*/${REF_FILES}`).test(raw),
    why: "in new repositories and clones .git/HEAD never changes and there is no loose ref, so Cargo does not run the build script after a commit or a switch",
    fix: "watch .git/reftable/tables.list as well when it exists",
  },
  {
    rule: "old-remotes",
    test: (raw) => /\.git\/(?:branches|remotes)\/\S/.test(raw),
    why: ".git/branches and .git/remotes are no longer read",
    fix: "git remote add",
  },
  { rule: "grafts", test: (raw) => /\binfo\/grafts\b/.test(raw), why: "grafts are no longer read", fix: "git replace --graft" },
  { rule: "whatchanged", test: (_, l) => git("whatchanged").test(l) || /(?:^\s*|\balias\.)[\w-]+(?:\s*=\s*|\s+)whatchanged\b/.test(l), why: "git whatchanged is removed", fix: "git log --raw" },
  { rule: "pack-redundant", test: (_, l) => git("pack-redundant").test(l), why: "git pack-redundant is removed", fix: "git repack -ad, or git maintenance run" },
  { rule: "name-rev-stdin", test: (_, l) => words(l, git("name-rev")).includes("--stdin"), why: "git name-rev --stdin is removed", fix: "git name-rev --annotate-stdin" },
  {
    rule: "comment-auto",
    test: (_, l) => /\bcore\.comment(?:char|string)[\s=]+auto\b/i.test(l) || /^\s*comment(?:char|string)\s*=\s*auto\b/i.test(l),
    why: "core.commentString no longer knows auto",
    fix: "choose a character, such as ;",
  },
  {
    rule: "symlink-refs",
    test: (_, l) => /\bcore\.prefersymlinkrefs[\s=]+(?:true|yes|on|1)\b/i.test(l) || /^\s*prefersymlinkrefs\s*(?:$|=\s*(?:true|yes|on|1)\b)/i.test(l),
    why: "core.preferSymlinkRefs is no longer obeyed",
    fix: "remove it, and read refs with git symbolic-ref",
  },
];

const NO_RUST = {
  rule: "needs-rust",
  why: "Git can no longer be built without Rust, and since 2.55 the build already asks for it by default",
  fix: "install cargo before make, or stay on the last 2.x, which gets long-term support",
};

/** Checks lines that belong together: a file, or one code block of a document. */
export function check(file: string, lines: string[], first = 1): Finding[] {
  const found: Finding[] = [];
  const add = (i: number, rule: string, why: string, fix: string) => found.push({ file, line: first + i, rule, why, fix });
  const all = lines.join("\n");
  const bare = new Set<string>();
  const other = new Set<string>(); // folders with a repository that is not bare
  let entered: { line: number; dir: string } | undefined; // a bare repository that a cd went into
  let init: { line: number; dir?: string; hash: boolean; branch: boolean } | undefined;
  const bareIsFine = /safe\.barerepository|\bexport\s+GIT_DIR\b/i.test(all);
  const branchIsSet = /init\.defaultbranch/i.test(all);
  const hashIsSet = /init\.defaultobjectformat|GIT_DEFAULT_HASH/i.test(all);

  lines.forEach((raw, i) => {
    if (isComment(raw) || /git3-check: ignore/.test(raw)) return;
    const line = plain(raw);
    for (const r of RULES) if (r.test(raw, line)) add(i, r.rule, r.why, r.fix);
    const source = /software\/scm\/git\/git-|github\.com\/git\/git\/archive\//.test(raw) || (/github\.com\/git\/git(?:\.git)?(?![\w/.-])/.test(raw) && /\b(?:clone|submodule|url)\b/.test(raw));
    if (source && !/\b(?:cargo|rust\w*)\b/i.test(all)) add(i, NO_RUST.rule, NO_RUST.why, NO_RUST.fix);

    // Bare repositories: where they are, and who uses Git inside them.
    const made = words(line, INIT.test(line) ? INIT : CLONE), args = withoutOptions(made);
    const path = (INIT.test(line) ? args[0] : args[1])?.replace(/\/$/, ""); // without a path it is NAME.git, which is found by its name
    if (path) (made.includes("--bare") || made.includes("--mirror") ? bare : other).add(path);
    const report = (at: number, dir: string) => add(at, "bare", `Git no longer finds the bare repository ${dir} by itself (safe.bareRepository is explicit)`, `git --git-dir=${dir}, or GIT_DIR=${dir}`);
    const isBare = (dir?: string): dir is string => !!dir && !bareIsFine && !/--git-dir|GIT_DIR=/.test(line) && (bare.has(dir) || (/[\w})]\.git$/.test(dir) && !other.has(dir)));
    const at = (m: RegExpExecArray | null) => m?.[1].replace(/\/$/, "");
    const inside = at(IN.exec(line)) ?? at(/\b(?:cwd|Dir|current_dir)\b[\s:=(]+&?([\w$.]+)/.exec(line));
    if (isBare(inside)) report(i, inside);
    for (const part of line.split(/&&|\|\||;/)) {
      const cd = /(?:^|[\s&|(])(?:cd|pushd)\s+([^\s&|)]+)/.exec(part);
      if (cd) entered = isBare(at(cd)) ? { line: i, dir: at(cd)! } : undefined;
      const command = /(?<![\w./-])git\s+(?!-C|--git-dir)(?:-\S+\s+)*([\w-]+)/.exec(part)?.[1];
      if (entered && command) {
        if (!/^(?:init|clone|config)$/.test(command) && !/GIT_DIR=/.test(part)) report(entered.line, entered.dir);
        entered = undefined;
      }
      if (/\)\s*$/.test(part)) entered = undefined; // the end of a subshell
    }

    // A repository made here: its hash must match the other side, and its branch is main.
    if (INIT.test(line)) {
      const w = words(line, INIT);
      if (!w.includes("--bare")) init = {
        line: i,
        dir: path,
        hash: !hashIsSet && !w.some((x) => x.startsWith("--object-format")),
        branch: !branchIsSet && !w.some((x) => /^(?:-b|--initial-branch)/.test(x)),
      };
    }
    const there = at(IN.exec(line));
    const remotes = ADD.test(line) ? words(line, ADD) : withoutOptions(words(line, TALK)).slice(0, 1);
    if (init?.hash && remotes.some((w) => isElsewhere(w) && !bare.has(w)) && !(there && init.dir && !sameFolder(there, init.dir))) {
      add(init.line, "init-hash", `git init makes a SHA-256 repository, which cannot fetch from or push to a SHA-1 one (line ${first + i})`, "git init --object-format=sha1, or git clone");
      init.hash = false;
    }
    if (init?.branch) {
      if (git("fetch|pull").test(line) || (git("checkout|switch|branch|symbolic-ref").test(line) && /\s(?:-[bBcCmM]|--orphan|--create|--force-create|HEAD)\s+(?:\S+\s+)?(?:refs\/heads\/)?master\b/.test(line))) init.branch = false;
      else if (git("push|checkout|switch|merge|rebase|rev-parse|log|diff|show|branch|reset|worktree|cherry-pick|symbolic-ref|update-ref").test(line) && /(?<![\w/:-])(?:refs\/heads\/)?master(?![\w/-]|\.\w)/.test(line)) {
        add(i, "init-branch", `git init on line ${first + init.line} now makes the branch main, not master`, "git init -b master, or use main");
        init.branch = false;
      }
    }
  });
  return found;
}
