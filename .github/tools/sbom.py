#!/usr/bin/env python3
"""Software bill of materials of the distribution ZIP and of the toolchain (#172).

    sbom.py create <plugin.zip> <out.cdx.json> --commit <sha> [--tag <tag>] [--date <ISO 8601>]
    sbom.py validate <plugin.zip> <sbom.cdx.json> --commit <sha> [--tag <tag>]
    sbom.py toolchain <repository> <out.cdx.json> --commit <sha> [--date <ISO 8601>]

"create" reads nothing but the ZIP: version.php, thirdpartylibs.xml, thirdparty/readme_moodle.txt
and the files themselves. The result is a CycloneDX 1.6 document about this one archive: its
SHA-256, the commit and the tag it was built from, the plugin with its licence and what it needs on
the site, the bundled library with version, licence and origin (the upstream commit, the fork commit,
the patches), and every file with its hash. What it cannot prove it refuses to write: a library
without version or licence, a file under thirdparty/ that no library accounts for, a runtime file of
the library whose hash is not the one its provenance record names.

"validate" checks a document against a ZIP the other way round, without trusting the first: the
archive's hash, the commit and tag, every file present and listed with the right hash, every declared
library described, and the parts CycloneDX requires. It ends with 1 and says why when anything is off.

"toolchain" lists what the repository's lock files pin for tests, build and analysis. None of it is
in the ZIP; it is a document of its own so that nobody takes it for a part of the plugin.

Standard library only: the release lane installs nothing for it.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import uuid
import xml.etree.ElementTree as ElementTree
import zipfile

ROOT = 'stackmatheditor/'
REPOSITORY = 'https://github.com/ralferlebach/moodle-local_stackmatheditor'
LICENCE = 'GPL-3.0-or-later'
FONT = re.compile(r'^thirdparty/mathquill/fonts/Symbola\.(eot|svg|ttf|woff2?)$')
SHA = re.compile(r'^[0-9a-f]{40}$')


class Refused(Exception):
    """The archive or the document is not what it has to be."""


def need(condition, message):
    if not condition:
        raise Refused(message)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def hashes(digest):
    return [{'alg': 'SHA-256', 'content': digest}]


def prop(name, value):
    return {'name': name, 'value': str(value)}


def read_zip(path):
    """The archive's hash and its files, without the root folder."""
    with open(path, 'rb') as handle:
        digest = sha256(handle.read())
    files = {}
    with zipfile.ZipFile(path) as archive:
        need(archive.testzip() is None, 'the archive is damaged')
        for name in archive.namelist():
            if name.endswith('/'):
                continue
            need(name.startswith(ROOT), 'a file outside %s: %s' % (ROOT, name))
            need(name[len(ROOT):] not in files, 'a file twice: %s' % name)
            files[name[len(ROOT):]] = archive.read(name)
    need(files, 'the archive has no files')
    return digest, files


def plugin_facts(files):
    """What version.php declares, read as text: nothing from the archive is executed."""
    need('version.php' in files, 'no version.php')
    text = files['version.php'].decode('utf-8')

    def value(name, pattern):
        found = re.findall(r'^\s*\$plugin->' + name + r'\s*=\s*' + pattern + r'\s*;', text, re.M)
        need(len(found) == 1, 'version.php: $plugin->%s is not readable' % name)
        return found[0]

    facts = {
        'component': value('component', r"'([a-z0-9_]+)'"),
        'release': value('release', r"'([^']+)'"),
        'version': value('version', r'(\d{10})'),
        'requires': value('requires', r'(\d{10}(?:\.\d+)?)'),
    }
    need(facts['component'] == 'local_stackmatheditor', 'another plugin: %s' % facts['component'])
    block = re.search(r'\$plugin->dependencies\s*=\s*(?:\[|array\()(.*?)(?:\]|\))\s*;', text, re.S)
    need(block, 'version.php: $plugin->dependencies is not readable')
    facts['dependencies'] = dict(re.findall(r"'([a-z0-9_]+)'\s*=>\s*(\d{10}|ANY_VERSION)", block.group(1)))
    need('qtype_stack' in facts['dependencies'], 'version.php does not declare qtype_stack')
    return facts


def libraries(files):
    """The libraries thirdpartylibs.xml declares, each with everything a reader needs."""
    need('thirdpartylibs.xml' in files, 'no thirdpartylibs.xml')
    found = []
    for library in ElementTree.fromstring(files['thirdpartylibs.xml']).iter('library'):
        entry = {tag: (library.findtext(tag) or '').strip()
                 for tag in ('location', 'name', 'version', 'license', 'repository')}
        for tag, text in entry.items():
            need(text, 'thirdpartylibs.xml: a library without <%s>' % tag)
        entry['files'] = sorted(n for n in files if n.startswith(entry['location'].rstrip('/') + '/'))
        need(entry['files'], 'nothing is shipped at %s' % entry['location'])
        found.append(entry)
    need(found, 'thirdpartylibs.xml declares no library')
    owned = {name for entry in found for name in entry['files']}
    stray = [n for n in files if n.startswith('thirdparty/') and n not in owned
             and n != 'thirdparty/readme_moodle.txt']
    need(not stray, 'third-party files no library accounts for: ' + ', '.join(sorted(stray)[:5]))
    return found


def provenance(files):
    """The origin of the MathQuill build as thirdparty/readme_moodle.txt records it."""
    text = files.get('thirdparty/readme_moodle.txt', b'').decode('utf-8')

    def value(label, pattern):
        found = re.search(r'^\s*' + label + r':\s+' + pattern, text, re.M)
        need(found, 'readme_moodle.txt: no "%s"' % label)
        return found.group(1)

    return {
        'version': value(r'- Version', r'(\S+)'),
        'upstream': value('Upstream repository', r'(https://\S+)'),
        'base': value('Upstream base', r'([0-9a-f]{7,40})\b'),
        'fork': value('Fork repository', r'(https://\S+)'),
        'commit': value('Fork commit', r'([0-9a-f]{40})\b'),
        'published': value(r'Source of the build', r'the public fork commit\s+([0-9a-f]{40})\b'),
        'hashes': dict(re.findall(r'^\s*(mathquill(?:\.min)?\.(?:js|css))\s+([0-9a-f]{64})\s*$', text, re.M)),
    }


def file_component(name, data):
    return {'type': 'file', 'bom-ref': 'file:' + name, 'name': name, 'hashes': hashes(sha256(data))}


def mathquill_component(entry, files):
    """MathQuill: the fork build with its ancestor, its commits and its patches."""
    origin = provenance(files)
    need(origin['version'] == entry['version'],
         'thirdpartylibs.xml says %s, readme_moodle.txt %s' % (entry['version'], origin['version']))
    need(entry['repository'] == origin['fork'], 'the two records name different repositories')
    for name in ('mathquill.js', 'mathquill.min.js', 'mathquill.css'):
        path = entry['location'] + '/' + name
        need(path in files, 'the archive has no ' + path)
        need(origin['hashes'].get(name) == sha256(files[path]),
             '%s is not the build readme_moodle.txt names' % path)
    patches = [n for n in entry['files'] if '/patches/' in n]
    need(patches, 'the patches on top of the published fork commit are missing')
    fonts = [n for n in entry['files'] if FONT.match(n)]
    need(len(fonts) == 5, 'the Symbola fonts are not the five known files')
    own = [n for n in entry['files'] if n not in fonts]
    return [{
        'type': 'library',
        'bom-ref': 'library:mathquill',
        'supplier': {'name': 'ralferlebach/mathquill (fork)', 'url': [origin['fork']]},
        'name': entry['name'],
        'version': entry['version'],
        'description': 'Formula input field; a build of the fork, modified against upstream.',
        'licenses': [{'license': {'id': entry['license']}}],
        # The commit anybody can fetch; the shipped one is that plus the patches below.
        'purl': 'pkg:github/ralferlebach/mathquill@' + origin['published'],
        'externalReferences': [
            {'type': 'vcs', 'url': origin['fork']},
            {'type': 'license', 'url': 'https://mozilla.org/MPL/2.0/'},
        ],
        'pedigree': {
            'ancestors': [{
                'type': 'library',
                'name': entry['name'],
                'version': 'main at ' + origin['base'],
                'licenses': [{'license': {'id': entry['license']}}],
                'purl': 'pkg:github/mathquill/mathquill@' + origin['base'],
                'externalReferences': [{'type': 'vcs', 'url': origin['upstream']}],
            }],
            'commits': [{'uid': origin['published']}, {'uid': origin['commit']}],
            'patches': [{'type': 'unofficial', 'diff': {'url': name}} for name in patches],
            'notes': 'Origin, build steps and hashes: thirdparty/readme_moodle.txt in the archive.',
        },
        'components': [file_component(n, files[n]) for n in own],
    }, {
        'type': 'library',
        'bom-ref': 'library:symbola',
        'supplier': {'name': 'George Douros, Unicode Fonts for Ancient Scripts'},
        'name': 'Symbola',
        'version': '7.21',
        'description': 'Symbol font, distributed with MathQuill and used by its style sheet.',
        'licenses': [{'license': {'name': 'Free for any use (statement in the font)'}}],
        'components': [file_component(n, files[n]) for n in fonts],
    }]


def subplugins(files):
    """The input methods (subplugins) of the package: component name => (folder, build)."""
    found = {}
    for name in sorted(files):
        match = re.match(r'^(input/[a-z]+)/version\.php$', name)
        if match:
            text = files[name].decode('utf-8')
            component = re.search(r"^\$plugin->component\s*=\s*'(smeinput_[a-z]+)';", text, re.M)
            build = re.search(r'^\$plugin->version\s*=\s*(\d{10});', text, re.M)
            need(component and build, name + ': no component or build')
            found[component.group(1)] = (match.group(1), build.group(1))
    return found


def subplugin_component(name, folder, build, files):
    """One input method with its files."""
    return {
        'type': 'application',
        'bom-ref': 'component:' + name,
        'supplier': {'name': 'Ralf Erlebach', 'url': [REPOSITORY]},
        'name': name,
        'version': build,
        'description': 'Input method, part of this package (Moodle subplugin).',
        'licenses': [{'license': {'id': LICENCE}}],
        'components': [file_component(n, files[n]) for n in sorted(files) if n.startswith(folder + '/')],
    }


def document(kind, seed, commit, date, component, components, dependencies):
    result = {
        '$schema': 'http://cyclonedx.org/schema/bom-1.6.schema.json',
        'bomFormat': 'CycloneDX',
        'specVersion': '1.6',
        # The same archive and commit give the same document.
        'serialNumber': 'urn:uuid:' + str(uuid.uuid5(uuid.NAMESPACE_URL, '%s#%s:%s:%s' % (REPOSITORY, kind, commit, seed))),
        'version': 1,
        'metadata': {
            'tools': {'components': [{'type': 'application', 'name': '.github/tools/sbom.py',
                                      'version': commit}]},
            'component': component,
        },
        'components': components,
        'dependencies': dependencies,
    }
    if date:
        result['metadata']['timestamp'] = date
    return result


def create(path, commit, tag, date):
    need(SHA.match(commit), 'no full commit id: %s' % commit)
    digest, files = read_zip(path)
    facts = plugin_facts(files)
    need(not tag or tag == 'v' + facts['release'], 'tag %s, version.php says %s' % (tag, facts['release']))
    need('LICENSE' in files and b'GNU GENERAL PUBLIC LICENSE' in files['LICENSE'], 'no licence text')
    parts = []
    for entry in libraries(files):
        need(entry['location'] == 'thirdparty/mathquill', 'a library this script does not know: %s' % entry['name'])
        parts += mathquill_component(entry, files)
    methods = subplugins(files)
    for name, (folder, build) in methods.items():
        need(build == facts['version'], '%s is of another build: %s' % (name, build))
        parts.append(subplugin_component(name, folder, build, files))
    listed = {f['name'] for part in parts for f in part['components']}
    own = [file_component(n, files[n]) for n in sorted(files) if n not in listed]
    ref = 'pkg:github/ralferlebach/moodle-local_stackmatheditor@' + commit
    properties = [
        prop('sme:commit', commit),
        prop('sme:build', facts['version']),
        prop('sme:archive', os.path.basename(path)),
        prop('sme:files', len(files)),
        prop('moodle:component', facts['component']),
        prop('moodle:requires', facts['requires']),
    ] + ([prop('sme:tag', tag)] if tag else []) + [
        # On the site, not in the archive.
        prop('moodle:dependency:' + name, version) for name, version in sorted(facts['dependencies'].items())
    ]
    component = {
        'type': 'application',
        'bom-ref': ref,
        'supplier': {'name': 'Ralf Erlebach', 'url': [REPOSITORY]},
        'name': facts['component'],
        'version': facts['release'],
        'hashes': hashes(digest),
        'licenses': [{'license': {'id': LICENCE}}],
        'purl': ref,
        'externalReferences': [{'type': 'vcs', 'url': REPOSITORY}],
        'properties': properties,
    }
    dependencies = [
        {'ref': ref, 'dependsOn': ['library:mathquill'] + ['component:' + name for name in methods]},
        {'ref': 'library:mathquill', 'dependsOn': ['library:symbola']},
        {'ref': 'library:symbola', 'dependsOn': []},
    ] + [{'ref': 'component:' + name, 'dependsOn': []} for name in methods]
    return document('zip', digest, commit, date, component, parts + own, dependencies)


def walk(components):
    for component in components:
        yield component
        yield from walk(component.get('components', []))


def validate(path, bom, commit, tag):
    need(isinstance(bom, dict) and bom.get('bomFormat') == 'CycloneDX' and bom.get('specVersion') == '1.6',
         'no CycloneDX 1.6 document')
    need(re.match(r'^urn:uuid:[0-9a-f-]{36}$', str(bom.get('serialNumber', ''))), 'no serial number')
    need(bom.get('version') == 1, 'no document version')
    digest, files = read_zip(path)
    facts = plugin_facts(files)
    main = bom.get('metadata', {}).get('component', {})
    need(main.get('hashes') == hashes(digest), 'the document is about another archive')
    need((main.get('name'), main.get('version')) == (facts['component'], facts['release']),
         'the document names another plugin or release')
    need(main.get('licenses') == [{'license': {'id': LICENCE}}], 'the plugin has no licence')
    properties = {p['name']: p['value'] for p in main.get('properties', [])}
    need(properties.get('sme:commit') == commit, 'the document is about another commit')
    need(properties.get('sme:build') == facts['version'], 'the document is about another build')
    need(properties.get('sme:tag', '') == (tag or ''), 'the document is about another tag')
    for name, version in facts['dependencies'].items():
        need(properties.get('moodle:dependency:' + name) == version, 'a dependency is missing: ' + name)

    refs = [main.get('bom-ref')]
    listed = {}
    for component in walk(bom.get('components', [])):
        need(component.get('type') and component.get('name'), 'a component without type or name')
        refs.append(component.get('bom-ref'))
        if component['type'] == 'file':
            need(component['name'] not in listed, 'a file twice: ' + component['name'])
            listed[component['name']] = component.get('hashes')
        else:
            need(component.get('version') and component.get('licenses') and component.get('supplier'),
                 '%s has no version, licence or supplier' % component['name'])
    need(None not in refs and len(refs) == len(set(refs)), 'references are missing or not unique')
    missing = sorted(set(files) - set(listed))
    need(not missing, 'files of the archive that are not listed: ' + ', '.join(missing[:5]))
    extra = sorted(set(listed) - set(files))
    need(not extra, 'listed files that are not in the archive: ' + ', '.join(extra[:5]))
    for name, data in files.items():
        need(listed[name] == hashes(sha256(data)), 'another hash: ' + name)

    described = {c['name']: c['version'] for c in bom['components'] if c['type'] == 'application'}
    methods = {name: build for name, (folder, build) in subplugins(files).items()}
    need(described == methods, 'the input methods are not the ones of the archive: %s' % (sorted(described) or 'none'))
    known = {c['name']: c for c in bom['components'] if c['type'] == 'library'}
    for entry in libraries(files):
        component = known.get(entry['name'], {})
        need(component.get('version') == entry['version'], 'not described: %s %s' % (entry['name'], entry['version']))
        need(component['licenses'] == [{'license': {'id': entry['license']}}], entry['name'] + ': another licence')
        origin = provenance(files)
        pedigree = component.get('pedigree', {})
        need([a.get('purl') for a in pedigree.get('ancestors', [])]
             == ['pkg:github/mathquill/mathquill@' + origin['base']], entry['name'] + ': the origin is missing')
        need(origin['commit'] in [c.get('uid') for c in pedigree.get('commits', [])], entry['name'] + ': the fork commit is missing')
        need([p['diff']['url'] for p in pedigree.get('patches', [])] == [n for n in entry['files'] if '/patches/' in n],
             entry['name'] + ': the patches are not the ones in the archive')
    targets = [t for d in bom.get('dependencies', []) for t in [d['ref']] + d.get('dependsOn', [])]
    need(set(targets) <= set(refs) and main['bom-ref'] in targets, 'the dependency graph does not fit the components')
    return len(files), len(known)


def toolchain(repository, commit, date):
    """What the lock files of the repository pin, by lock file."""
    need(SHA.match(commit), 'no full commit id: %s' % commit)
    components = []
    seed = hashlib.sha256()

    def lock(name):
        with open(os.path.join(repository, name), 'rb') as handle:
            data = handle.read()
        seed.update(data)
        return data.decode('utf-8')

    def add(source, group, packages):
        need(packages, '%s pins nothing' % source)
        components.append({'type': 'application', 'bom-ref': 'lock:' + source, 'name': source, 'group': group,
                           'version': commit, 'components': packages})

    for source in ('tests/jest/package-lock.json', 'tests/jest/amd-transform/package-lock.json',
                   'tests/playwright/package-lock.json'):
        packages = []
        for path, entry in sorted(json.loads(lock(source))['packages'].items()):
            if not path or entry.get('link'):
                continue
            name = entry.get('name') or path.split('node_modules/')[-1]
            package = {'type': 'library', 'bom-ref': source + '#' + path, 'name': name, 'version': entry['version'],
                       'scope': 'excluded',
                       'purl': 'pkg:npm/%s@%s' % (name.replace('@', '%40', 1), entry['version'])}
            if entry.get('license'):
                package['licenses'] = [{'license': {'name': entry['license']}}]
            packages.append(package)
        add(source, 'npm', packages)
    source = '.github/sast/composer.lock'
    data = json.loads(lock(source))
    add(source, 'composer', [
        {'type': 'library', 'bom-ref': source + '#' + p['name'], 'name': p['name'], 'version': p['version'],
         'scope': 'excluded', 'purl': 'pkg:composer/%s@%s' % (p['name'], p['version']),
         'licenses': [{'license': {'name': name}} for name in p.get('license', [])]}
        for p in data['packages'] + data['packages-dev']])
    for source in ('.github/semgrep/requirements.txt', '.github/tools/requirements-workflow-security.txt'):
        add(source, 'pypi', [
            {'type': 'library', 'bom-ref': source + '#' + name.lower(), 'name': name, 'version': version,
             'scope': 'excluded', 'purl': 'pkg:pypi/%s@%s' % (name.lower().replace('_', '-'), version)}
            for name, version in re.findall(r'^([A-Za-z0-9_.-]+)(?:\[[^\]]*\])?==([^\s;\\]+)', lock(source), re.M)])
    ref = 'pkg:github/ralferlebach/moodle-local_stackmatheditor@' + commit
    component = {'type': 'application', 'bom-ref': ref, 'name': 'local_stackmatheditor development toolchain',
                 'version': commit, 'licenses': [{'license': {'id': LICENCE}}],
                 'description': 'Pinned for tests, build and analysis; nothing of it is in the distribution ZIP.'}
    return document('toolchain', seed.hexdigest(), commit, date, component, components,
                    [{'ref': ref, 'dependsOn': [c['bom-ref'] for c in components]}])


def main(argv):
    parser = argparse.ArgumentParser(description='Software bill of materials (#172).')
    parser.add_argument('command', choices=['create', 'validate', 'toolchain'])
    parser.add_argument('source')
    parser.add_argument('document')
    parser.add_argument('--commit', required=True)
    parser.add_argument('--tag', default='')
    parser.add_argument('--date', default='')
    args = parser.parse_args(argv)
    try:
        if args.command == 'validate':
            with open(args.document, encoding='utf-8') as handle:
                bom = json.load(handle)
            count, known = validate(args.source, bom, args.commit, args.tag)
            print('sbom: valid - %d files, %d libraries, %s' % (count, known, os.path.basename(args.source)))
            return 0
        bom = create(args.source, args.commit, args.tag, args.date) if args.command == 'create' \
            else toolchain(args.source, args.commit, args.date)
        with open(args.document, 'w', encoding='utf-8') as handle:
            json.dump(bom, handle, indent=2, ensure_ascii=False)
            handle.write('\n')
        print('sbom: %s written, %d components' % (args.document, sum(1 for _ in walk(bom['components']))))
        return 0
    except (Refused, OSError, ValueError, KeyError, zipfile.BadZipFile, ElementTree.ParseError) as error:
        print('sbom: REFUSED - %s' % (error if isinstance(error, Refused) else '%s: %s' % (type(error).__name__, error)),
              file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
