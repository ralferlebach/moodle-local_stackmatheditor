#!/usr/bin/env python3
"""One entry point that validates a tagged release and, only when it is proven, builds and
publishes its artefact (#185).

    release_orchestrator.py resolve <dir> <tag>
        Validate the tag (format and the ref-safety rules of valid-ref.sh) and resolve it, in the
        git repository at <dir>, to the 40-character commit SHA it points at. Prints the SHA.
        Exit 0; 2 on a malformed or unsafe tag; 1 on a tag that does not resolve to one commit.

    release_orchestrator.py run <owner/repo> <tag>
        The whole release gate for one tag, fail-closed:
          1. resolve the tag to a commit SHA once (every step below uses that one SHA);
          2. for each required workflow, reuse an existing successful run on that SHA or, when
             there is none, dispatch it on the tag and wait;
          3. wait for every required run to reach a terminal state;
          4. run .github/required-runs.sh for the SHA (the proven gate: every required workflow
             green on exactly this commit, with the Playwright matrix and the NVDA job). A
             missing, red, cancelled, unfinished or foreign-SHA run fails it;
          5. only on RESULT: PASS, dispatch the release artefact on the tag and wait (it re-checks
             the same gate before it builds, and its own job graph publishes nothing untested);
          6. confirm the release of the tag carries the ZIP, its checksum, the SBOM and the SBOM
             checksum. Idempotent: an artefact run is not started when the release already carries
             the assets.
        Prints a status matrix with a direct link per run and, when GITHUB_STEP_SUMMARY is set,
        writes the same matrix there. Exit 0 only when the gate passed and the assets are present;
        1 otherwise. No artefact is built or published unless the gate passed.

The GitHub calls go through `gh` (the GITHUB_TOKEN of the workflow is enough; no personal token).
Standard library only: the job runs before anything is installed.
"""
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))  # the plugin root (.github/tools -> plugin)

# A release tag of this plugin: v<major>.<minor>.<patch> with an optional pre-release suffix.
# release-artefact.yml is triggered by `v1.*`; the orchestrator is stricter so a typo is caught
# before anything is dispatched.
TAG_FORMAT = re.compile(r'^v[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z][0-9A-Za-z.]*)?$')

# The workflows a release needs, with the inputs to dispatch each on the tag. The gate
# (required-runs.sh) is the authority on what "green" means for each; this map only says how to
# start one that is missing. Playwright is started with its full release scope (all/all).
# release-evidence is passed the resolved SHA so it stops if it is not the commit it began on.
REQUIRED = (
    ('moodle-plugin-ci-main.yml', {}),
    ('playwright.yml', {'moodle_branch': 'all', 'browser': 'all'}),
    ('a11y-nvda.yml', {}),
    ('load-k6.yml', {}),
    ('load-jmeter.yml', {}),
    ('release-evidence.yml', {}),  # the SHA input is added in run(), once it is known
)
ARTEFACT = 'release-artefact.yml'

# Poll cadence and ceilings, overridable for the tests.
POLL = float(os.environ.get('ORCH_POLL_SECONDS', '20'))
TIMEOUT = float(os.environ.get('ORCH_TIMEOUT_SECONDS', '21600'))       # 6 h for a full run
DISPATCH_TIMEOUT = float(os.environ.get('ORCH_DISPATCH_SECONDS', '180'))  # until a run appears


def gh(args, check=True):
    """Run `gh` and return (stdout, returncode). Never raises on a non-zero gh unless check."""
    run = subprocess.run(['gh'] + args, capture_output=True, text=True)
    if check and run.returncode != 0:
        sys.stderr.write(run.stderr)
        raise SystemExit('gh %s failed: %s' % (' '.join(args[:2]), run.stderr.strip()[:200]))
    return run.stdout.strip(), run.returncode


def valid_tag(tag):
    """(ok, reason): the tag matches the release format and passes the ref-safety rules."""
    if not TAG_FORMAT.fullmatch(tag or ''):
        return False, 'not a vMAJOR.MINOR.PATCH release tag'
    safe = subprocess.run(['bash', os.path.join(HERE, 'valid-ref.sh'), tag],
                          capture_output=True, text=True)
    if safe.returncode != 0:
        return False, safe.stderr.strip() or 'the tag is not a safe ref'
    return True, None


def resolve(directory, tag):
    """Validate and resolve the tag to a commit SHA in the repository at <directory>."""
    ok, reason = valid_tag(tag)
    if not ok:
        print('invalid tag %r: %s' % (tag, reason), file=sys.stderr)
        return 2
    # --end-of-options and ^{commit} keep option- and revision-syntax out even though valid-ref
    # already refused them; an annotated tag is dereferenced to the commit.
    got = subprocess.run(['git', '-C', directory, 'rev-parse', '--verify', '--quiet',
                          '--end-of-options', 'refs/tags/%s^{commit}' % tag],
                         capture_output=True, text=True)
    sha = got.stdout.strip()
    if got.returncode != 0 or not re.fullmatch('[0-9a-f]{40}', sha):
        print('the tag %r does not resolve to one commit' % tag, file=sys.stderr)
        return 1
    print(sha)
    return 0


def resolved_sha(repo_dir, tag):
    """The commit SHA of the tag, or None; for use inside run()."""
    ok, _ = valid_tag(tag)
    if not ok:
        return None
    got = subprocess.run(['git', '-C', repo_dir, 'rev-parse', '--verify', '--quiet',
                          '--end-of-options', 'refs/tags/%s^{commit}' % tag],
                         capture_output=True, text=True)
    sha = got.stdout.strip()
    return sha if re.fullmatch('[0-9a-f]{40}', sha) else None


def newest_run(repo, workflow, sha):
    """The newest run of the workflow on exactly this commit: a dict or None."""
    out, code = gh(['api', 'repos/%s/actions/workflows/%s/runs?head_sha=%s&per_page=1'
                    % (repo, workflow, sha),
                    '--jq', '.workflow_runs[0] // empty | '
                    '{id, status, conclusion, head_sha, url: .html_url, created: .created_at}'],
                   check=False)
    if code != 0 or not out:
        return None
    try:
        return json.loads(out)
    except ValueError:
        return None


def run_state(repo, run_id):
    """(status, conclusion, head_sha, url) of one run."""
    out, _ = gh(['api', 'repos/%s/actions/runs/%s' % (repo, run_id),
                 '--jq', '[.status, (.conclusion // "none"), .head_sha, .html_url] | @tsv'],
                check=False)
    parts = (out.split('\t') + ['', '', '', ''])[:4]
    return parts[0], parts[1], parts[2], parts[3]


def dispatch(repo, workflow, tag, inputs):
    """Start the workflow on the tag with the given inputs."""
    args = ['workflow', 'run', workflow, '--repo', repo, '--ref', tag]
    for key, value in sorted(inputs.items()):
        args += ['-f', '%s=%s' % (key, value)]
    gh(args)


def await_new_run(repo, workflow, sha, exclude_id):
    """After a dispatch, wait until a run of the workflow on this commit appears whose id is not
    exclude_id (the stale one the dispatch replaced). Returns the run dict or None on timeout."""
    deadline = time.time() + DISPATCH_TIMEOUT
    while time.time() < deadline:
        run = newest_run(repo, workflow, sha)
        if run and str(run['id']) != str(exclude_id):
            return run
        time.sleep(POLL)
    return None


def ensure(repo, workflow, tag, sha, inputs):
    """Make sure a run of the workflow exists on this commit; reuse a green or still-running one,
    otherwise dispatch and pick up the new run. Returns (run_id or None, note)."""
    run = newest_run(repo, workflow, sha)
    if run and run['status'] != 'completed':
        return run['id'], 'already running'
    if run and run['conclusion'] == 'success':
        return run['id'], 'reused green run'
    stale = run['id'] if run else None
    dispatch(repo, workflow, tag, inputs)
    fresh = await_new_run(repo, workflow, sha, stale)
    if not fresh:
        return None, 'dispatched, but no run appeared in time'
    return fresh['id'], 'dispatched'


def wait_terminal(repo, run_ids):
    """Wait until every run id has completed (or the ceiling is reached)."""
    deadline = time.time() + TIMEOUT
    pending = [rid for rid in run_ids if rid is not None]
    while pending and time.time() < deadline:
        still = []
        for rid in pending:
            status, _, _, _ = run_state(repo, rid)
            if status != 'completed':
                still.append(rid)
        pending = still
        if pending:
            time.sleep(POLL)
    return not pending


def gate(repo, sha):
    """The proven gate: required-runs.sh over the five workflows plus release-evidence. Returns
    (passed, text)."""
    run = subprocess.run(['bash', os.path.join(ROOT, '.github', 'required-runs.sh'),
                          repo, sha, 'release-evidence.yml'],
                         capture_output=True, text=True)
    return run.returncode == 0, run.stdout + run.stderr


def release_assets(repo, tag):
    """The asset names of the release of the tag (empty when there is no release)."""
    out, code = gh(['api', 'repos/%s/releases/tags/%s' % (repo, tag),
                    '--jq', '.assets[].name'], check=False)
    return set(out.split('\n')) - {''} if code == 0 else set()


def has_assets(names):
    """The release carries the four expected kinds of asset."""
    have_zip = any(re.fullmatch(r'moodle-local_stackmatheditor-.*\.zip', n) for n in names)
    have_zip_sum = any(n.endswith('.zip.sha256') for n in names)
    have_sbom = any(n.endswith('.cdx.json') for n in names)
    have_sbom_sum = any(n.endswith('.cdx.json.sha256') for n in names)
    return have_zip and have_zip_sum and have_sbom and have_sbom_sum


def summary(lines):
    """Print the matrix and, when GITHUB_STEP_SUMMARY is set, append it there."""
    text = '\n'.join(lines)
    print(text)
    path = os.environ.get('GITHUB_STEP_SUMMARY')
    if path:
        try:
            with open(path, 'a', encoding='utf-8') as handle:
                handle.write(text + '\n')
        except OSError:
            pass


def run(repo, tag):
    """The whole gate for one tag; see the module docstring."""
    rows = ['## Release orchestrator', '', '- repository: `%s`' % repo, '- tag: `%s`' % tag]
    # The tag is resolved in the checked-out repository; the tests point this at a scratch repo
    # while .github/required-runs.sh below stays the real gate.
    sha = resolved_sha(os.environ.get('ORCH_REPO_DIR', ROOT), tag)
    if not sha:
        ok, reason = valid_tag(tag)
        rows.append('- **ABORT:** %s' % (reason if not ok else 'the tag does not resolve to a commit'))
        summary(rows)
        return 1
    rows.append('- resolved commit: `%s`' % sha)
    rows += ['', '| check | result | run |', '|---|---|---|']

    # 2 + 3: ensure and wait.
    ensured = {}
    for workflow, inputs in REQUIRED:
        extra = dict(inputs)
        if workflow == 'release-evidence.yml':
            extra['sha'] = sha
        run_id, note = ensure(repo, workflow, tag, sha, extra)
        ensured[workflow] = (run_id, note)
    wait_terminal(repo, [rid for rid, _ in ensured.values()])

    # A link and the terminal state per required run, for the matrix.
    for workflow, _ in REQUIRED:
        run_id, note = ensured[workflow]
        if run_id is None:
            rows.append('| %s | missing | %s |' % (workflow, note))
            continue
        status, conclusion, head, url = run_state(repo, run_id)
        state = conclusion if status == 'completed' else status
        mark = 'success' if (status == 'completed' and conclusion == 'success' and head == sha) else state
        if head and head != sha:
            mark = 'foreign SHA (%s)' % head[:7]
        rows.append('| %s | %s | %s |' % (workflow, mark, url or note))

    # 4: the gate decides.
    passed, text = gate(repo, sha)
    rows += ['', '```', text.strip(), '```', '']
    if not passed:
        rows.append('**GATE FAILED — no release artefact is built or published.**')
        summary(rows)
        return 1

    # 5 + 6: the artefact, idempotently, then the assets.
    if has_assets(release_assets(repo, tag)):
        rows.append('Gate passed. The release already carries the assets; no rebuild (idempotent).')
        summary(rows)
        return 0
    artefact_stale = newest_run(repo, ARTEFACT, sha)
    dispatch(repo, ARTEFACT, tag, {})
    fresh = await_new_run(repo, ARTEFACT, sha, artefact_stale['id'] if artefact_stale else None)
    if not fresh or not wait_terminal(repo, [fresh['id']]):
        rows.append('**Gate passed, but the release-artefact run did not appear or finish in time.**')
        summary(rows)
        return 1
    status, conclusion, head, url = run_state(repo, fresh['id'])
    if not (status == 'completed' and conclusion == 'success' and head == sha):
        rows.append('| %s | %s | %s |' % (ARTEFACT, conclusion if status == 'completed' else status, url))
        rows.append('**The release-artefact run did not succeed on this commit; nothing released.**')
        summary(rows)
        return 1
    rows.append('| %s | success | %s |' % (ARTEFACT, url))
    names = release_assets(repo, tag)
    if not has_assets(names):
        rows.append('**The release of %s does not carry the expected assets: %s**'
                    % (tag, ', '.join(sorted(names)) or 'none'))
        summary(rows)
        return 1
    rows.append('')
    rows.append('**Released %s on `%s`.** Assets: %s' % (tag, sha[:7], ', '.join(sorted(names))))
    summary(rows)
    return 0


def main(arguments):
    """Command line."""
    if len(arguments) == 3 and arguments[0] == 'resolve':
        return resolve(arguments[1], arguments[2])
    if len(arguments) == 3 and arguments[0] == 'run':
        return run(arguments[1], arguments[2])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
