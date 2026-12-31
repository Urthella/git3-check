import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkText } from "../src/scan.ts";

// Each sample has a script that Git 3.0 breaks and the same script repaired. Git itself says whether
// that is so. By default it is today's Git with the defaults that 3.0 will have, which says nothing
// about removals. With GIT3, a folder with a Git built WITH_BREAKING_CHANGES, it is that one. That Git
// still reads grafts, although the plan for 3.0 says that they go.
const samples = fileURLToPath(new URL("samples", import.meta.url));
const GIT3 = process.env.GIT3;
const DEFAULTS = ["ref-files", "ref-watch", "init-hash", "init-branch", "bare"];

const home = mkdtempSync(join(tmpdir(), "git3-check-"));
after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));

const env = (three: boolean) => {
  const real = three && GIT3;
  const config = join(home, three ? "three" : "two");
  const defaults = real ? "" : `[init]\ndefaultBranch = ${three ? "main" : "master"}\n[safe]\nbareRepository = ${three ? "explicit" : "all"}\n`;
  writeFileSync(config, `[user]\nname = a\nemail = a@example.com\n${defaults}`);
  return {
    ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1",
    ...(real ? { PATH: `${GIT3}${delimiter}${process.env.PATH}` } : { GIT_DEFAULT_HASH: three ? "sha256" : "sha1", GIT_DEFAULT_REF_FORMAT: three ? "reftable" : "files" }),
    REMOTE_URL: pathToFileURL(join(home, "old")).href,
  };
};
const today = env(false), three = env(true);
execFileSync("git", ["init", "-q", join(home, "old")], { env: today });
for (const m of ["one", "two"]) execFileSync("git", ["-C", join(home, "old"), "commit", "-q", "--allow-empty", "-m", m], { env: today });

let runs = 0;
/** Runs a script with the shell that Git uses for its aliases, so that it is the same everywhere. */
function run(script: string, env: NodeJS.ProcessEnv): Promise<{ ok: boolean; out: string }> {
  const cwd = join(home, `run${runs++}`);
  mkdirSync(cwd);
  return new Promise((done) => execFile("git", ["-c", `alias.run=!sh "${script.replaceAll("\\", "/")}"`, "run"], { cwd, env }, (e, out, err) => done({ ok: !e, out: out + err })).stdin!.end()); // pack-redundant reads it to the end
}

describe("samples", { concurrency: 4 }, () => {
  for (const rule of readdirSync(samples)) {
    const before = join(samples, rule, "before.sh"), fixed = join(samples, rule, "after.sh");
    test(`${rule}: reported before, not after`, () => {
      assert.deepEqual([...new Set(checkText("before.sh", readFileSync(before, "utf8")).map((f) => f.rule))], [rule]);
      assert.deepEqual(checkText("after.sh", readFileSync(fixed, "utf8")), []);
    });
    test(`${rule}: the repaired script works in both`, async () => {
      for (const r of await Promise.all([run(fixed, today), run(fixed, three)])) assert.ok(r.ok, r.out);
    });
    if ((GIT3 && rule !== "grafts") || DEFAULTS.includes(rule)) test(`${rule}: works today and fails in 3.0`, async () => {
      const [now, then] = await Promise.all([run(before, today), run(before, three)]);
      assert.ok(now.ok, now.out);
      assert.equal(then.ok, false);
    });
  }
});
