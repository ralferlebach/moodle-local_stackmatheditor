#!/usr/bin/env python3
"""One-off refactoring helper (#124, OSPS-BR-01.01): move ${{ }} expressions out of run: scripts.

Each expression inside a step's run: script becomes an entry of that step's env: mapping and the
script reads the environment variable instead. GitHub then hands the value to the shell as data,
never as part of the script text, whatever characters a branch name, tag or input contains.
The workflow checker (check_workflows.py) keeps it that way.
"""
import re
import sys

NAMES = {
    'github.ref': 'GH_REF', 'github.sha': 'GH_SHA', 'github.job': 'GH_JOB',
    'github.repository': 'GH_REPOSITORY', 'github.run_id': 'GH_RUN_ID',
    'github.server_url': 'GH_SERVER_URL', 'job.status': 'JOB_STATUS',
    'github.event.inputs.ref || github.ref': 'REF_REQUESTED',
}


def name_for(expr):
    expr = expr.strip()
    if expr in NAMES:
        return NAMES[expr]
    return re.sub(r'[^A-Za-z0-9]+', '_', expr).strip('_').upper()


def lift(text):
    lines = text.split('\n')
    out = []
    i = 0
    changed = 0
    while i < len(lines):
        line = lines[i]
        m = re.match(r'^(\s*)(- )?run:(\s*)(.*)$', line)
        if not m:
            out.append(line)
            i += 1
            continue
        keyindent = len(m.group(1)) + (2 if m.group(2) else 0)
        block = [line]
        j = i + 1
        if m.group(4).strip() in ('|', '>', '|-', '>-', ''):
            while j < len(lines) and (lines[j].strip() == '' or len(lines[j]) - len(lines[j].lstrip()) > keyindent):
                block.append(lines[j])
                j += 1
        # trailing blank lines belong to what follows
        while len(block) > 1 and block[-1].strip() == '':
            block.pop()
            j -= 1
        exprs = []
        for b in block:
            for e in re.findall(r'\$\{\{(.*?)\}\}', b):
                if e.strip() not in exprs:
                    exprs.append(e.strip())
        if not exprs:
            out.extend(block)
            i = j
            continue
        changed += len(exprs)
        newblock = []
        for b in block:
            newblock.append(re.sub(r'\$\{\{(.*?)\}\}', lambda mm: '${' + name_for(mm.group(1)) + '}', b))
        if m.group(2):
            # "- run:" opens the step: put env after it as a sibling key.
            raise SystemExit('step starting with run: at line %d - handle by hand' % (i + 1))
        # Find the step's start and an existing env: at this key indent.
        k = len(out) - 1
        while k >= 0 and not re.match(r'^\s{%d}- ' % (keyindent - 2), out[k]):
            k -= 1
        envline = None
        for x in range(k, len(out)):
            if re.match(r'^\s{%d}env:\s*$' % keyindent, out[x]):
                envline = x
        entries = ['%s%s: ${{ %s }}' % (' ' * (keyindent + 2), name_for(e), e) for e in exprs]
        if envline is not None:
            y = envline + 1
            while y < len(out) and len(out[y]) - len(out[y].lstrip()) > keyindent:
                y += 1
            existing = '\n'.join(out[envline:y])
            entries = [e for e in entries if e.strip().split(':')[0] + ':' not in existing]
            out[y:y] = entries
        else:
            out.append(' ' * keyindent + 'env:')
            out.extend(entries)
        out.extend(newblock)
        i = j
    return '\n'.join(out), changed


if __name__ == '__main__':
    for path in sys.argv[1:]:
        text = open(path, encoding='utf-8').read()
        new, n = lift(text)
        if n:
            open(path, 'w', encoding='utf-8').write(new)
        print(path, n)
