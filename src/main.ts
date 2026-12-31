import { checkFiles, checkState } from "./scan.ts";

const dir = process.argv[2] ?? ".";
if (process.argv.length > 3 || dir.startsWith("-")) {
  console.error("usage: git3-check [folder]\n\nLooks for what Git 3.0 will break in a repository's files, its .git folder and its configuration.");
  process.exit(dir === "--help" || dir === "-h" ? 0 : 2);
}
try {
  const { findings, read, unread } = checkFiles(dir);
  findings.push(...checkState(dir));
  for (const f of findings) console.log(`${f.file}${f.line ? `:${f.line}` : ""}: [${f.rule}] ${f.why}\n    instead: ${f.fix}`);
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  console.log(`${count(findings.length, "finding")}; ${count(read, "file")} checked${unread ? `, ${unread} not (not text, over 1 MB, or not readable)` : ""}`);
  process.exitCode = findings.length ? 1 : 0;
} catch (e) {
  console.error(`git3-check: ${String((e as { stderr?: string }).stderr || (e as Error).message).trim()}`);
  process.exitCode = 2;
}
