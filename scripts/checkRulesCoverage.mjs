import { appendFileSync, readFileSync } from "node:fs";

const reportPath = process.argv[2] || "coverage/firestore-rule-coverage.json";
const minCoverage = Number(process.env.MIN_RULES_COVERAGE || "80");
const summaryPath = process.env.GITHUB_STEP_SUMMARY;

if (!Number.isFinite(minCoverage) || minCoverage < 0 || minCoverage > 100) {
  console.error(`Invalid MIN_RULES_COVERAGE value: "${process.env.MIN_RULES_COVERAGE}". Expected 0-100.`);
  process.exit(1);
}

let raw;
try {
  raw = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (err) {
  console.error(`Failed to read rules coverage report at "${reportPath}": ${err?.message || err}`);
  process.exit(1);
}

const report = Array.isArray(raw?.report) ? raw.report : [];

let totalExpressions = 0;
let evaluatedExpressions = 0;

function walk(node) {
  if (!node || typeof node !== "object") return;

  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walk(child);
    }
  }

  // Support both flat `count` nodes and Firestore emulator `:ruleCoverage` `values` nodes
  if (typeof node.count === "number") {
    totalExpressions += 1;
    if (node.count > 0) evaluatedExpressions += 1;
  } else if (Array.isArray(node.values)) {
    const hits = node.values.reduce(
      (sum, entry) => sum + (typeof entry?.count === "number" ? entry.count : 0),
      0
    );
    totalExpressions += 1;
    if (hits > 0) evaluatedExpressions += 1;
  }
}

for (const entry of report) {
  walk(entry.tree || entry);
}

if (totalExpressions === 0) {
  console.error(`No rule expressions found in coverage report "${reportPath}".`);
  if (summaryPath) {
    appendFileSync(
      summaryPath,
      [
        "### Firestore Security Rules Coverage",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        "| Status | FAIL (no rule expressions found) |",
        `| Report | \`${reportPath}\` |`,
        "",
      ].join("\n"),
      "utf8"
    );
  }
  process.exit(1);
}

const pct = (evaluatedExpressions / totalExpressions) * 100;
const formatted = pct.toFixed(2);
const passed = pct >= minCoverage;
const status = passed ? "PASS" : "FAIL";

console.log(
  `Firestore rules coverage: ${formatted}% (${evaluatedExpressions}/${totalExpressions} expressions, min ${minCoverage}%)`
);

if (summaryPath) {
  const markdown = [
    "### Firestore Security Rules Coverage",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Status | ${status} |`,
    `| Coverage | ${formatted}% |`,
    `| Evaluated Expressions | ${evaluatedExpressions} / ${totalExpressions} |`,
    `| Minimum Required | ${minCoverage}% |`,
    "",
  ].join("\n");

  appendFileSync(summaryPath, markdown, "utf8");
}

if (!passed) {
  console.error(`Rules coverage ${formatted}% is below required minimum ${minCoverage}%.`);
  process.exit(1);
}
