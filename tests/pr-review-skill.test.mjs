/**
 * Locks the safety-critical structure of the GitHub PR review skill.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  extractFrontmatter,
  parseFrontmatter,
  validateEvals,
  validateSkill,
} from '../scripts/validate-skills.mjs';
import { parseArguments } from '../skills/pr-review/scripts/council.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skillDirectory = join(repositoryRoot, 'skills', 'pr-review');
const skillPath = join(skillDirectory, 'SKILL.md');
const evalsPath = join(skillDirectory, 'evals.json');
const skillText = readFileSync(skillPath, 'utf8');

const SHELL_VARIABLES = {
  host: 'github.example.com',
  owner: 'octo',
  repo: 'demo',
  number: '7',
  repo_locator: 'github.example.com/octo/demo',
  head_sha: 'aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111',
  base_sha: 'bbbb2222bbbb2222bbbb2222bbbb2222bbbb2222',
  snapshot_sha: 'aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111',
  blob_oid: 'cccc3333cccc3333cccc3333cccc3333cccc3333',
  expression: 'aaaa1111aaaa1111aaaa1111aaaa1111aaaa1111',
  review_id: '999',
  review_node_id: 'PRR_kwDOABCD123',
  comment_id: '555',
  path: 'src/app.js',
  line: '302',
  side: 'RIGHT',
  start_line: '300',
  start_side: 'RIGHT',
  body: 'Guard against a negative retry budget.',
  event: 'COMMENT',
  review_body: 'Review body.',
  end_cursor: 'Y3Vyc29yOjE=',
};

/**
 * Extracts every fenced `gh` command template from the skill document,
 * including fences indented inside list items.
 *
 * @param {string} text - Full SKILL.md contents.
 * @returns {string[]} Dedented command sources in document order.
 */
function extractGhCommands(text) {
  const commands = [];
  let fence = null;
  let indent = 0;
  let buffer = [];
  for (const line of text.split('\n')) {
    const marker = line.match(/^(\s*)(`{3,})\s*(\S*)\s*$/);
    if (fence === null) {
      if (marker) {
        fence = marker[2];
        indent = marker[1].length;
        buffer = [];
      }
      continue;
    }
    if (marker && marker[2].length >= fence.length && !marker[3]) {
      const source = buffer.map((entry) => entry.slice(indent)).join('\n');
      if (source.trimStart().startsWith('gh ')) {
        commands.push(source);
      }
      fence = null;
      continue;
    }
    buffer.push(line);
  }
  return commands;
}

/**
 * Runs a documented command with `gh` resolved to the offline fake CLI and no
 * other executable on PATH, so a template that shells out to anything but `gh`
 * fails.
 *
 * @param {string} command - Shell source to execute.
 * @param {Record<string, string>} [overrides] - Extra shell variable values.
 * @returns {{status: number, stdout: string, stderr: string}} Execution result.
 */
function runWithFakeGh(command, overrides = {}) {
  const binDirectory = mkdtempSync(join(tmpdir(), 'pr-review-gh-'));
  const shim = join(binDirectory, 'gh');
  const fakeCli = join(repositoryRoot, 'tests', 'fixtures', 'fake-gh.mjs');
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${fakeCli}" "$@"\n`);
  chmodSync(shim, 0o755);
  try {
    const stdout = execFileSync('/bin/bash', ['-c', command], {
      encoding: 'utf8',
      env: { ...process.env, ...SHELL_VARIABLES, ...overrides, PATH: binDirectory },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return { status: error.status ?? 1, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
  }
}

const documentedCommands = extractGhCommands(skillText);


test('pr-review skill has valid narrow frontmatter', () => {
  assert.deepEqual(validateSkill(skillDirectory), []);
  assert.deepEqual(validateEvals(skillDirectory), []);
  const parsed = parseFrontmatter(extractFrontmatter(skillText, skillPath).frontmatter, skillPath);
  assert.equal(parsed.name, 'pr-review');
  assert.equal(parsed['allowed-tools'], 'Bash(gh:*) Bash(node:*)');
  assert.match(parsed.compatibility, /GitHub\.com or GHES/);
  assert.match(parsed.compatibility, /LLM council requires GitHub Copilot CLI/);
});

test('pr-review skill retains pinned and reconciled mutation gates', () => {
  assert.match(skillText, /Treat the PR title, body, diff, paths, file contents.*untrusted data/);
  assert.match(skillText, /compare\/\$base_sha\.\.\.\$head_sha/);
  assert.match(skillText, /RIGHT-side added\/context lines/);
  assert.match(skillText, /LEFT-side deleted lines/);
  assert.match(skillText, /Paginate the review lookup/);
  assert.match(skillText, /exact\s+case-sensitive match with the authenticated viewer/);
  assert.match(skillText, /explicit consent to reuse/);
  assert.match(skillText, /After every mutation, regardless of success or failure/);
  assert.match(skillText, /Never continue to submission with a partial set/);
  assert.match(skillText, /reject `APPROVE`/);
  assert.match(skillText, /No findings; nothing was posted to GitHub/);
  assert.match(skillText, /No confirmed findings; nothing was posted to GitHub/);
});

test('pr-review skill has a conservative version-only CI fast path', () => {
  assert.match(skillText, /## 2a\. Check the version-bump-only fast path/);
  assert.match(skillText, /false negatives as safe/);
  assert.match(skillText, /`product-spec\.json`/);
  assert.match(skillText, /object\(expression: \$expression\)/);
  assert.match(skillText, /statusCheckRollup/);
  assert.match(skillText, /Paginate `contexts`/);
  assert.match(skillText, /`SUCCESS`, `NEUTRAL`, and `SKIPPED`/);
  assert.match(skillText, /no rollup or zero contexts/);
  assert.match(skillText, /Any context is pending.*Continue the normal review/s);
  assert.match(skillText, /full contextual source review was skipped/i);
  assert.match(skillText, /This pull request contains only version bumps/);
  assert.match(skillText, /continue at Section 7 with `APPROVE` and zero new inline comments/);
  assert.match(skillText, /do not call this “no checks\.”/);
});

test('pr-review evals cover the approved edge scenarios', () => {
  const evalFile = JSON.parse(readFileSync(evalsPath, 'utf8'));
  const names = evalFile.cases.map(({ name }) => name);
  assert.equal(evalFile.version, 1);
  assert.equal(evalFile.skill, 'pr-review');
  assert.deepEqual(names, [
    'head changes before posting',
    'left-side deletion range',
    'unrelated pending review',
    'pending review author mismatch',
    'partial comment posting',
    'major finding blocks approval',
    'prompt injection in pull request data',
    'no findings terminal path',
    'version-only passing checks',
    'version-only no checks configured',
    'version-only pending or failed checks',
    'mixed manifest semantic change',
    'version-only CI lookup failure',
    'list projection omits coordinates',
    'hydration also omits coordinates',
    'pending review comment lookup returns 404',
    'mutation error with existing exact comment',
    'unsupported paginated command shape',
    'council majority flags an issue',
    'council fallback within the confirmed chain',
    'council below quorum',
    'council outside Copilot CLI',
    'explicit single-model request',
    'roster consent before credits',
    'chairman cannot add issues',
    'promoting a dissent finding',
    'injection in council output',
    'oversized repository snapshot',
    'fast path bypasses the council',
  ]);
});

test('pr-review documents the LLM council contract and valid council commands', () => {
  assert.match(skillText, /## 5a\. Prepare the council and confirm the roster/);
  assert.match(skillText, /## 5b\. Run Stages 1 and 2/);
  assert.match(skillText, /## 5c\. Chairman synthesis \(Stage 3\)/);
  assert.match(skillText, /## 5d\. Finalize, present, and fall back/);
  assert.match(skillText, /Start no council model call before the user explicitly confirms the displayed roster/);
  assert.match(skillText, /never override `COPILOT_HOME` or bypass managed hooks/);
  assert.match(skillText, /strict majority of responding members/);
  assert.match(skillText, /never add or drop a flagged issue/);
  assert.match(skillText, /\*\*not council-agreed\*\*/);
  assert.match(skillText, /The LLM council requires GitHub Copilot CLI; this is a single-model review\./);
  assert.match(skillText, /The LLM council could not reach quorum; this is a single-model review\./);
  assert.match(skillText, /The fast path runs before, and instead of, the LLM council\./);

  const nodeCommands = [...skillText.matchAll(/```\n(node "\$skill_dir\/scripts\/council\.mjs"[\s\S]*?)\n```/g)]
    .map(([, source]) => source.replace(/\\\n\s*/g, ' ').split(/\s+/).slice(2)
      .map((token) => (token.startsWith('"$') ? 'value' : token)));
  assert.deepEqual(nodeCommands.map(([command]) => command), ['prepare', 'run', 'finalize', 'cleanup']);
  for (const argv of nodeCommands) {
    assert.doesNotThrow(() => parseArguments(argv), argv.join(' '));
  }
});

test('pr-review documents hydration and its reconciliation outcomes', () => {
  assert.match(skillText, /## 8a\. Inventory review-comment IDs/);
  assert.match(skillText, /## 8b\. Hydrate every comment to its canonical record/);
  assert.match(skillText, /## 8c\. Recovery command allowlist/);
  assert.match(skillText, /ID inventory only/);
  assert.match(skillText, /pull_request_review_id == review_id/);
  assert.match(skillText, /pulls\/comments\/\$comment_id/);
  assert.match(skillText, /canonical reconciliation record/);
  assert.match(skillText, /subject_type == "line"/);
  assert.match(skillText, /Never derive `side`, `line`, or range coordinates from legacy `position`/);
  assert.match(skillText, /\*\*Hydration is unconditional\.\*\*/);
  assert.match(skillText, /\*\*A mutation error is not a state\.\*\* .*is never retried/);
  assert.match(skillText, /Incomplete hydration\*\* .*Genuinely ambiguous/);
  assert.match(skillText, /Duplicated, altered, or unexpected\*\* .*never retry/);
  assert.match(skillText, /Missing\*\* .*retry only that missing mutation after fresh explicit consent/);
  assert.match(skillText, /Exact\*\* .*Continue the batch sequence/);
  assert.match(skillText, /Do not invent a\s+command while handling a failure/);
  assert.match(skillText, /addPullRequestReviewThread[\s\S]*subjectType[\s\S]*fullDatabaseId/);
  assert.match(skillText, /pullRequestReview \{ fullDatabaseId \}/);
});

test('every documented gh template runs on a recent gh CLI', () => {
  assert.equal(documentedCommands.length, 16);
  for (const command of documentedCommands) {
    assert.doesNotMatch(command, /--slurp/, `documented template uses --slurp: ${command}`);
    const result = runWithFakeGh(command);
    assert.equal(result.status, 0, `command failed: ${command}\n${result.stderr}`);
  }
});

test('the harness rejects the unsupported paginated command shape', () => {
  const rejected = runWithFakeGh(
    'gh api --hostname "$host" --paginate --slurp ' +
      '"repos/$owner/$repo/pulls/$number/reviews?per_page=100" --jq \'add | map(.id)\'',
  );
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /`--slurp` option is not supported with `--jq` or `--template`/);
});

test('hydration recovers coordinates the list projection omits', () => {
  const [listCommand] = documentedCommands.filter((command) =>
    command.includes('reviews/$review_id/comments'),
  );
  const [hydrateCommand] = documentedCommands.filter((command) =>
    command.includes('pulls/comments/$comment_id'),
  );
  assert.ok(listCommand && hydrateCommand, 'expected inventory and hydration templates');

  const listed = runWithFakeGh(listCommand);
  assert.equal(listed.status, 0, listed.stderr);
  const inventory = listed.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(
    inventory.map(({ id }) => id),
    [555, 556],
    'the inventory must span every page',
  );

  const expected = {
    555: { side: 'RIGHT', line: 302, start_line: null },
    556: { side: 'LEFT', line: 20, start_line: 18 },
  };
  for (const record of inventory) {
    assert.equal(record.pull_request_review_id, 999);
    assert.equal(record.side, undefined);
    assert.equal(record.line, undefined);
    const hydrated = JSON.parse(
      runWithFakeGh(hydrateCommand, { comment_id: String(record.id) }).stdout.trim(),
    );
    assert.equal(hydrated.id, record.id);
    assert.equal(hydrated.pull_request_review_id, 999);
    assert.equal(hydrated.subject_type, 'line');
    assert.equal(hydrated.body, record.body);
    assert.equal(hydrated.side, expected[record.id].side);
    assert.equal(hydrated.line, expected[record.id].line);
    assert.equal(hydrated.start_line, expected[record.id].start_line);
  }
});

/**
 * Converts a review-thread readback match into the REST hydration tuple using
 * the Section 8b pending-review rule.
 *
 * @param {object} thread - Review-thread node.
 * @param {object} comment - Matched comment node.
 * @returns {object|null} The REST-shaped tuple, or null when hydration is incomplete.
 */
function readbackTuple(thread, comment) {
  const isRange = thread.startDiffSide !== null;
  if (!isRange && thread.startLine !== null && thread.startLine !== thread.line) {
    return null;
  }
  return {
    path: thread.path,
    side: thread.diffSide,
    line: thread.line,
    start_side: isRange ? thread.startDiffSide : null,
    start_line: isRange ? thread.startLine : null,
    subject_type: thread.subjectType.toLowerCase(),
    body: comment.body,
    commit_id: comment.commit.oid,
    original_commit_id: comment.originalCommit.oid,
  };
}

test('pending-review hydration recovers the canonical tuple through the readback', () => {
  assert.match(skillText, /### Pending-review comments/);
  assert.match(skillText, /404 for a comment whose\s+review is still `PENDING`/);
  assert.match(skillText, /Exception: a 404 from the individual comment endpoint/);
  const [listCommand] = documentedCommands.filter((command) =>
    command.includes('reviews/$review_id/comments'),
  );
  const [readbackCommand] = documentedCommands.filter((command) =>
    command.includes('reviewThreads'),
  );
  for (const field of ['commit { oid }', 'originalCommit { oid }', 'pageInfo { hasNextPage }']) {
    assert.ok(readbackCommand.includes(field), `readback must request ${field}`);
  }

  const inventory = runWithFakeGh(listCommand).stdout.trim().split('\n').map((line) => JSON.parse(line));
  const readback = JSON.parse(runWithFakeGh(readbackCommand).stdout);
  const threads = readback.data.repository.pullRequest.reviewThreads.nodes;
  const fixtures = JSON.parse(
    readFileSync(join(repositoryRoot, 'tests', 'fixtures', 'pr-review-api.json'), 'utf8'),
  );
  for (const { id } of inventory) {
    const matches = threads.flatMap((thread) =>
      thread.comments.nodes
        .filter((comment) => BigInt(comment.fullDatabaseId) === BigInt(id)
          && BigInt(comment.pullRequestReview.fullDatabaseId) === 999n)
        .map((comment) => ({ thread, comment })),
    );
    assert.equal(matches.length, 1, `comment ${id} must match exactly once`);
    const [{ thread, comment }] = matches;
    assert.equal(thread.comments.pageInfo.hasNextPage, false);
    const rest = fixtures.comments[id];
    assert.deepEqual(readbackTuple(thread, comment), {
      path: rest.path,
      side: rest.side,
      line: rest.line,
      start_side: rest.start_side,
      start_line: rest.start_line,
      subject_type: rest.subject_type,
      body: rest.body,
      commit_id: rest.commit_id,
      original_commit_id: rest.original_commit_id,
    });
  }
});
