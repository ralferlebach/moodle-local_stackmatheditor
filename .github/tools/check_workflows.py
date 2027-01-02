#!/usr/bin/env python3
"""Workflow supply-chain rules of this repository (#124, OSPS-BR-01.01 / OSPS-BR-01.03).

Checks every workflow file given (or .github/workflows/*.yml):

  R1  every `uses:` of a remote action is pinned to a full 40-character commit SHA, with the
      version as a comment (`uses: owner/repo@<sha> # v1.2.3`);
  R2  no `${{ ... }}` expression inside a `run:` script - values reach the shell through `env:`;
  R3  the workflow declares top-level `permissions:` and grants no `write` there; writes are
      declared on the job that needs them;
  R4  every actions/checkout step sets `persist-credentials: false`;
  R5  workflows triggered by `pull_request_target` or `workflow_run` are refused outright: they
      run with the base repository's token on input from outside;
  R6  a job-level `write` permission is only granted where WRITE_ALLOWLIST names it: the release
      job (publishes the release, removes its internal artefact), the published Scorecard
      analysis (code scanning upload, OIDC for the publication) and the CodeQL analyses (code
      scanning upload). Any other write is refused;
  R7  the status checks the ruleset of main requires (REQUIRED, #179) are each reported by exactly
      one job, in the workflow named there, on every pull request to main: no second job has the
      name, the trigger has no path filter, and the job cannot be skipped or excused - GitHub counts
      a skipped required job as passed. Checked with the repository's own workflows only.

With --inventory it prints every expression of every workflow with file, line, where it is used
(env, if, with, name, run, ...) and whether its value can come from outside the repository's
maintainers (trust boundary). Exit 1 on any rule violation, 2 on a file that cannot be read.

Only the standard library: the job runs before anything is installed.
"""
import glob
import re
import sys

# Contexts whose value can be chosen by someone who opens a pull request, pushes a branch or tag,
# or starts a workflow by hand: data, never code.
UNTRUSTED = (
    'github.event.', 'github.head_ref', 'github.ref', 'github.base_ref', 'inputs.',
    'github.event.inputs.', 'steps.', 'needs.', 'matrix.', 'env.', 'vars.',
)
TRUSTED = ('github.sha', 'github.repository', 'github.run_id', 'github.run_number', 'github.job',
           'github.server_url', 'github.token', 'github.workflow', 'job.status', 'runner.',
           'secrets.', 'always()', 'success()', 'failure()', 'cancelled()', 'hashFiles(')


def classify(expr):
    e = expr.strip()
    for t in TRUSTED:
        if e.startswith(t) and not any(u in e for u in ('github.event', 'inputs.', 'head_ref')):
            return 'repository'
    for u in UNTRUSTED:
        if u in e:
            return 'outside'
    return 'repository'


# R6: (workflow file name, job id) -> the write scopes it may hold, with the reason in the docstring.
WRITE_ALLOWLIST = {
    ('release-artefact.yml', 'publish'): {'contents', 'actions'},
    ('release-orchestrator.yml', 'orchestrate'): {'actions'},
    ('scorecard.yml', 'analysis'): {'security-events', 'id-token'},
    ('codeql.yml', 'analyze'): {'security-events'},
}

# R7: the status checks required for main -> the workflow that reports them.
REQUIRED = {
    'CI complete': 'moodle-plugin-ci-main.yml',
    'npm audit': 'moodle-plugin-ci-main.yml',
    'Static rules': 'moodle-plugin-ci-main.yml',
    'Workflow lint': 'moodle-plugin-ci-main.yml',
    'CodeQL': 'codeql.yml',
}


def job_blocks(text):
    """[(job id, its lines)] of a workflow."""
    jobs = re.split(r'^jobs:\s*$', text, maxsplit=1, flags=re.M)[-1]
    parts = re.split(r'^  ([A-Za-z0-9_-]+):\s*$', jobs, flags=re.M)
    return list(zip(parts[1::2], parts[2::2]))


def job_key(block, key):
    """The value of a key of the job itself, without quotes; None when it has none."""
    match = re.search(r'^    %s:\s*(.*?)\s*$' % re.escape(key), block, re.M)
    return match.group(1).strip('"\'') if match else None


def names_on_pull_request(name):
    """The name a job has on a pull request: `${{ event == 'pull_request' && 'A' || ... }}` is A."""
    match = re.fullmatch(r"\$\{\{\s*github\.event_name == 'pull_request' && '([^']+)' \|\| .*\}\}", name or '')
    return match.group(1) if match else name


def trigger(text, event):
    """The lines below one event of `on:`; None when the workflow does not have it."""
    on = re.search(r'^on:\s*\n((?:[ \t]+.*\n|\s*\n|#.*\n)+)', text, re.M)
    match = on and re.search(r'^  %s:[ \t]*\n((?:(?:    .*|\s*|  #.*)\n)*)' % event, on.group(1), re.M)
    return match.group(1) if match else None


def required_checks(texts):
    """R7 over {workflow file name: text}."""
    errors = []
    for context, home in sorted(REQUIRED.items()):
        reporters = [(name, job, block) for name, text in sorted(texts.items()) for job, block in job_blocks(text)
                     if names_on_pull_request(job_key(block, 'name') or job) == context]
        if [name for name, _, _ in reporters] != [home]:
            errors.append('R7 "%s" is reported by %s, not once by %s' % (
                context, ', '.join('%s/%s' % (n, j) for n, j, _ in reporters) or 'no job', home))
            continue
        _, job, block = reporters[0]
        pulls = trigger(texts[home], 'pull_request')
        if pulls is None or not re.search(r'^      - main\s*$', pulls, re.M) or 'paths' in pulls:
            errors.append('%s: R7 "%s" does not run on every pull request to main' % (home, context))
        condition = re.sub(r'[${}\s]', '', job_key(block, 'if') or '')
        if job_key(block, 'needs') is not None and condition != 'always()':
            errors.append('%s: R7 job %s has needs without if: always(), it can be skipped' % (home, job))
        if job_key(block, 'needs') is None and condition not in ('', 'always()'):
            errors.append('%s: R7 job %s has a condition, it can be skipped' % (home, job))
        if re.search(r'^    continue-on-error:', block, re.M):
            errors.append('%s: R7 job %s is excused by continue-on-error' % (home, job))
    return errors


def job_writes(text):
    """The write scopes per job: {job id: {scope, ...}} from the jobs' permissions blocks."""
    writes = {}
    job = None
    in_jobs = False
    perm_indent = None
    for line in text.split('\n'):
        if re.match(r'^jobs:\s*$', line):
            in_jobs = True
            continue
        if in_jobs and re.match(r'^\S', line):
            in_jobs = False
        if not in_jobs:
            continue
        m = re.match(r'^  ([A-Za-z0-9_-]+):\s*$', line)
        if m:
            job = m.group(1)
            perm_indent = None
            continue
        m = re.match(r'^(\s+)permissions:\s*(\S.*)?$', line)
        if m and job:
            if m.group(2) and 'write' in m.group(2):
                writes.setdefault(job, set()).add(m.group(2).strip())
            perm_indent = len(m.group(1)) if not m.group(2) else None
            continue
        if perm_indent is not None:
            m = re.match(r'^(\s+)([a-z-]+):\s*write\b', line)
            if m and len(m.group(1)) > perm_indent:
                writes.setdefault(job, set()).add(m.group(2))
            elif line.strip() and len(line) - len(line.lstrip()) <= perm_indent:
                perm_indent = None
    return writes


def check(path, inventory):
    try:
        text = open(path, encoding='utf-8').read()
    except OSError as e:
        print('%s: cannot read: %s' % (path, e))
        return None
    lines = text.split('\n')
    errors = []

    # R5
    if re.search(r'^\s*(pull_request_target|workflow_run)\s*:', text, re.M):
        errors.append('%s: R5 pull_request_target/workflow_run trigger' % path)

    # R3
    top = re.search(r'^permissions:\s*\n((?:[ \t]+.*\n)+)', text, re.M)
    if not top:
        top_inline = re.search(r'^permissions:\s*(read-all|\{\})\s*$', text, re.M)
        if not top_inline:
            errors.append('%s: R3 no top-level permissions' % path)
    elif re.search(r':\s*write\b', top.group(1)):
        errors.append('%s: R3 write permission at the top level' % path)

    # R6
    name = path.replace('\\', '/').split('/')[-1]
    for job, scopes in sorted(job_writes(text).items()):
        extra = scopes - WRITE_ALLOWLIST.get((name, job), set())
        if extra:
            errors.append('%s: R6 job %s writes %s, not in the allowlist' % (path, job, ', '.join(sorted(extra))))

    run_indent = None
    in_checkout = None
    checkout_ok = False
    for no, line in enumerate(lines, 1):
        stripped = line.strip()
        indent = len(line) - len(line.lstrip())

        # R1
        m = re.match(r'^\s*(?:- )?uses:\s*([^\s#]+)\s*(#.*)?$', line)
        if m and not m.group(1).startswith('./') and not m.group(1).startswith('docker://'):
            ref = m.group(1).split('@', 1)
            if len(ref) != 2 or not re.fullmatch(r'[0-9a-f]{40}', ref[1]):
                errors.append('%s:%d: R1 not pinned to a commit SHA: %s' % (path, no, m.group(1)))
            elif not m.group(2) or not re.search(r'v?\d+\.\d+', m.group(2)):
                errors.append('%s:%d: R1 pinned without the version as a comment' % (path, no))

        # R4 (checkout blocks end at the next step or a shallower key)
        if in_checkout is not None:
            if stripped and (indent < in_checkout or re.match(r'^\s*- ', line) and indent <= in_checkout - 2):
                if not checkout_ok:
                    errors.append('%s:%d: R4 checkout without persist-credentials: false' % (path, start_checkout))
                in_checkout = None
            elif re.match(r'^\s*persist-credentials:\s*false\s*$', line):
                checkout_ok = True
        if m and m.group(1).startswith('actions/checkout@'):
            in_checkout = indent + (2 if stripped.startswith('- ') else 0)
            start_checkout = no
            checkout_ok = False

        # R2
        rm = re.match(r'^(\s*)(- )?run:\s*(.*)$', line)
        if rm:
            run_indent = len(rm.group(1)) + (2 if rm.group(2) else 0)
            if '${{' in rm.group(3):
                errors.append('%s:%d: R2 expression in run' % (path, no))
            if rm.group(3).strip() not in ('|', '>', '|-', '>-', ''):
                run_indent = None
            where = 'run'
        elif run_indent is not None and stripped and indent <= run_indent:
            run_indent = None
        if run_indent is not None and not rm and '${{' in line:
            errors.append('%s:%d: R2 expression in run' % (path, no))

        if inventory:
            for e in re.findall(r'\$\{\{(.*?)\}\}', line):
                key = re.match(r'^\s*(?:- )?([A-Za-z_][\w-]*):', line)
                where = 'run' if run_indent is not None else (key.group(1) if key else 'value')
                print('%s:%d\t%s\t%s\t%s' % (path, no, where, classify(e), e.strip()))
    if in_checkout is not None and not checkout_ok:
        errors.append('%s:%d: R4 checkout without persist-credentials: false' % (path, start_checkout))
    return errors


def main(argv):
    inventory = '--inventory' in argv
    paths = [a for a in argv if not a.startswith('--')] or sorted(glob.glob('.github/workflows/*.yml'))
    if not paths:
        print('no workflow files found')
        return 2
    allerrors = []
    if not [a for a in argv if not a.startswith('--')]:
        allerrors.extend(required_checks({
            p.replace('\\', '/').split('/')[-1]: open(p, encoding='utf-8').read() for p in paths}))
    for p in paths:
        errs = check(p, inventory)
        if errs is None:
            return 2
        allerrors.extend(errs)
    for e in allerrors:
        print(e)
    if not inventory:
        print('%d workflow file(s), %d violation(s)' % (len(paths), len(allerrors)))
    return 1 if allerrors else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
