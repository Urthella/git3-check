import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { check, type Finding } from "./rules.ts";

const MAX = 1_000_000;
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });

/** Checks the text of one file. In a document only the code blocks count, each one by itself. */
export function checkText(file: string, text: string): Finding[] {
  const lines = text.split(/\r?\n/);
  if (!/\.(?:md|mdx|markdown)$/i.test(file)) return check(file, lines);
  const found: Finding[] = [];
  let open: { line: number; fence: string } | undefined;
  lines.forEach((line, i) => {
    const [, fence, rest] = /^\s*(?:>\s*)?(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (!fence) return;
    if (!open) open = { line: i, fence };
    else if (fence.startsWith(open.fence) && !rest.trim()) { // a shorter one is part of the block
      found.push(...check(file, lines.slice(open.line + 1, i).map((l) => l.replace(/^\s*>\s?/, "")), open.line + 2));
      open = undefined;
    }
  });
  return found;
}

/** Checks the files that Git tracks in `dir`. `unread` counts the ones that are too large, not text or not readable. */
export function checkFiles(dir: string): { findings: Finding[]; read: number; unread: number } {
  const findings: Finding[] = [];
  let read = 0, unread = 0;
  const top = git(dir, "rev-parse", "--show-toplevel").trim();
  for (const file of new Set(git(top, "ls-files", "-z").split("\0").filter(Boolean))) {
    const path = join(top, file);
    let bytes: Buffer | undefined;
    try {
      const stat = statSync(path, { throwIfNoEntry: false });
      if (!stat?.isFile()) continue; // deleted, a submodule, or a link to a folder
      if (stat.size <= MAX) bytes = readFileSync(path);
    } catch { /* a link to itself, or no permission */ }
    if (!bytes || bytes.includes(0)) { unread++; continue; }
    read++;
    findings.push(...checkText(file, bytes.toString("utf8")));
  }
  return { findings, read, unread };
}

/** Checks what is not in a tracked file: the repository's own folder and the configuration in effect. */
export function checkState(dir: string): Finding[] {
  const found: Finding[] = [];
  const common = resolve(dir, git(dir, "rev-parse", "--git-common-dir").trim());
  const add = (file: string, rule: string, why: string, fix: string) => found.push({ file, line: 0, rule, why, fix });
  const grafts = join(common, "info", "grafts");
  if (existsSync(grafts) && readFileSync(grafts, "utf8").trim()) add(grafts, "grafts", "grafts are no longer read, so the history will look different", "git replace --convert-graft-file");
  for (const old of ["branches", "remotes"])
    for (const name of existsSync(join(common, old)) ? readdirSync(join(common, old)) : [])
      add(join(common, old, name), "old-remotes", `the remote ${name} is no longer read from here`, `git remote rename ${name} ${name}, which moves it to the configuration`);
  const config = (key: string) => { try { return git(dir, "config", "--show-origin", "--get", key).trim().split("\t"); } catch { return ["", ""]; } };
  for (const [key, bad, rule, why, fix] of [
    ["core.commentString", /^auto$/i, "comment-auto", "core.commentString no longer knows auto", "choose a character, such as ;"],
    ["core.commentChar", /^auto$/i, "comment-auto", "core.commentChar no longer knows auto", "choose a character, such as ;"],
    ["core.preferSymlinkRefs", /^(?:true|yes|on|1)$/i, "symlink-refs", "core.preferSymlinkRefs is no longer obeyed", "remove it"],
  ] as const) {
    const [origin, value = ""] = config(key);
    if (bad.test(value)) add(origin.replace(/^file:/, ""), rule, why, fix);
  }
  return found;
}
