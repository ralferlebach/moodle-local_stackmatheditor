// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Documentation, link, licence and package smoke (#125 D01, #71).
 *
 * - Every relative link in the published documents (README, SECURITY, CONTRIBUTING, docs/*.md and
 *   the test READMEs) points to a file of the repository, and every #anchor to a heading of the
 *   target, using GitHub's heading slugs.
 * - A document that ships in the release archive (`git archive`, see .gitattributes) links only to
 *   files that ship too, so the installed package has no dead relative link.
 * - Licence: LICENSE is the GPLv3 text, every shipped PHP/JS/Mustache/CSS source of the plugin
 *   carries the GPL v3-or-later header, and thirdpartylibs.xml names every directory under
 *   thirdparty/ with an existing location and a licence that the files themselves declare.
 * - The package carries what Moodle needs and none of the harnesses.
 *
 * @module     local_stackmatheditor/tests/jest/docs_package_smoke_125
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

'use strict';

const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');

const os = require('os');

/**
 * The working tree as git would commit it, and the archive `git archive` builds from it.
 *
 * A throw-away index takes the working tree (`git add -A`, honouring .gitignore), so the check
 * sees uncommitted files too; HEAD and the real index stay untouched. The archive listing comes
 * from git itself, so directory rules (`/.github export-ignore`) and their exceptions behave as in
 * the release job.
 */
const snapshot = (() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sme-pkg-'));
    const env = {...process.env, GIT_INDEX_FILE: path.join(dir, 'index')};
    const run = (args) => execFileSync('git', args, {cwd: ROOT, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
    try {
        run(['add', '-A']);
        const tree = run(['write-tree']).trim();
        const files = run(['ls-tree', '-r', '-z', '--name-only', tree]).split('\0').filter(Boolean);
        const tar = path.join(dir, 'pkg.tar');
        run(['archive', '--format=tar', '-o', tar, tree]);
        const shipped = execFileSync('tar', ['-tf', tar], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024})
            .split('\n').filter((f) => f && !f.endsWith('/'));
        return {files, shipped};
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
})();

/** GitHub's slug for a heading text. */
const slug = (text) => text.trim().toLowerCase()
    .split(/<[^>]+>/).join('')
    .replace(/[`*_~]/g, (c) => (c === '_' ? '_' : ''))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

/** Strips fenced code blocks and inline code: links in examples are not links. */
const prose = (md) => md.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');

/** The anchors a markdown file offers. */
const anchorsOf = (() => {
    const cache = new Map();
    return (file) => {
        if (!cache.has(file)) {
            const seen = new Map();
            const anchors = new Set();
            const text = prose(fs.readFileSync(file, 'utf8'));
            for (const m of text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
                const base = slug(m[1]);
                const n = seen.get(base) || 0;
                anchors.add(n ? `${base}-${n}` : base);
                seen.set(base, n + 1);
            }
            for (const m of text.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) {
                anchors.add(m[1]);
            }
            cache.set(file, anchors);
        }
        return cache.get(file);
    };
})();

/** Relative links of a markdown text: [label](target) and reference definitions. */
const linksOf = (md) => {
    const text = prose(md);
    const links = [];
    for (const m of text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
        links.push(m[1]);
    }
    for (const m of text.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/gm)) {
        links.push(m[1]);
    }
    return links.filter((l) => !/^[a-z][a-z0-9+.-]*:/i.test(l));
};

const FILES = snapshot.files;
const SHIPPED = snapshot.shipped;

/** The documents whose links are checked. */
const DOCUMENTS = FILES.filter((f) => /^[^/]+\.md$/.test(f) || /^docs\/[^/]+\.md$/.test(f)
    || /^tests\/[^/]+\/README\.md$/.test(f) || f === 'tests/jest/README.md');

describe('#125 D01 documentation links', () => {
    test('the document set is the published one', () => {
        expect(DOCUMENTS).toEqual(expect.arrayContaining(['README.md', 'SECURITY.md', 'CONTRIBUTING.md',
            'docs/CHANGES.md', 'docs/OPENSSF-PASSING.md', 'docs/OPENSSF-BASELINE-L1.md', 'docs/SUPPLY-CHAIN.md']));
        expect(DOCUMENTS.length).toBeGreaterThan(20);
    });

    test.each(DOCUMENTS)('%s: every relative link and anchor resolves', (doc) => {
        const dead = [];
        const dir = path.dirname(path.join(ROOT, doc));
        for (const link of linksOf(fs.readFileSync(path.join(ROOT, doc), 'utf8'))) {
            const [rawtarget, anchor] = link.split('#');
            const target = decodeURIComponent(rawtarget);
            const file = target === '' ? path.join(ROOT, doc) : path.resolve(dir, target);
            if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
                dead.push(`${link} (no such file)`);
                continue;
            }
            if (anchor && /\.md$/i.test(file) && !anchorsOf(file).has(decodeURIComponent(anchor).toLowerCase())) {
                dead.push(`${link} (no heading #${anchor})`);
            }
        }
        expect(dead).toEqual([]);
    });
});

describe('#125 D01 / #71 package', () => {
    test('shipped documents link only to shipped files', () => {
        const dead = [];
        for (const doc of SHIPPED.filter((f) => /\.md$/i.test(f))) {
            const dir = path.dirname(path.join(ROOT, doc));
            for (const link of linksOf(fs.readFileSync(path.join(ROOT, doc), 'utf8'))) {
                const target = decodeURIComponent(link.split('#')[0]);
                if (target === '') {
                    continue;
                }
                const rel = path.relative(ROOT, path.resolve(dir, target)).split(path.sep).join('/');
                const shipped = SHIPPED.includes(rel) || SHIPPED.some((f) => f.startsWith(rel + '/'));
                if (!shipped) {
                    dead.push(`${doc} -> ${link}`);
                }
            }
        }
        expect(dead).toEqual([]);
    });

    test('the archive carries what Moodle runs', () => {
        for (const f of ['version.php', 'lib.php', 'settings.php', 'configure.php', 'LICENSE', 'README.md',
            'SECURITY.md', 'thirdpartylibs.xml', 'docs/CHANGES.md', 'db/access.php', 'db/install.xml',
            'db/upgrade.php', 'lang/en/local_stackmatheditor.php', 'lang/de/local_stackmatheditor.php',
            'thirdparty/mathquill/mathquill.min.js', 'thirdparty/mathquill/mathquill.css']) {
            expect(SHIPPED).toContain(f);
        }
        const amdsrc = SHIPPED.filter((f) => /^(input\/[a-z]+\/)?amd\/src\/.+\.js$/.test(f));
        expect(amdsrc.length).toBeGreaterThan(10);
        for (const src of amdsrc) {
            expect(SHIPPED).toContain(src.replace(/amd\/src\/(.+)\.js$/, 'amd/build/$1.min.js'));
        }
    });

    test('the archive carries none of the harnesses or CI plumbing', () => {
        const leaked = SHIPPED.filter((f) => /^(\.github|tools|node_modules|vendor)\//.test(f)
            || /^tests\/(playwright|jest|load|upgrade|concurrency|release|security|a11y-nvda)\//.test(f)
            || /^docs\/(?!CHANGES\.md$|INTEROP\.md$|UNICODE\.md$|INPUT-MODES\.md$|INPUT-METHODS\.md$)/.test(f)
            || /^\.(gitattributes|gitignore|moodle-plugin-ci\.yml|eslintrc|stylelintrc|semgrepignore)$/.test(f)
            || /^(makefile|phpcs\.xml|db\/removed_files\.txt)$/.test(f));
        expect(leaked).toEqual([]);
    });

    test('the step of the main workflow that looks into the archive lets exactly these files pass', () => {
        // The workflow keeps its own list; a document that ships and is not on it stops the pull request to main.
        const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/moodle-plugin-ci-main.yml'), 'utf8');
        const allowed = new RegExp(workflow.match(/allowed='([^']+)'/)[1]);
        const forbidden = workflow.match(/done <<'PATTERNS'\n([\s\S]*?)\n\s*PATTERNS\n/)[1].split('\n').map((line) => line.trim());
        expect(forbidden).toEqual(expect.arrayContaining(['tools/', 'docs/', 'tests/jest/', '\\.github/']));
        const stopped = SHIPPED.map((f) => `stackmatheditor/${f}`)
            .filter((f) => forbidden.some((pattern) => new RegExp(`^stackmatheditor/${pattern}`).test(f)) && !allowed.test(f));
        expect(stopped).toEqual([]);
        expect(allowed.test('stackmatheditor/docs/ENTWICKLUNGSUMGEBUNG.md')).toBe(false);
        // The list the package itself is checked with, there and before a release.
        const script = fs.readFileSync(path.join(ROOT, '.github/check-components.sh'), 'utf8');
        expect(/^documents=\((.+)\)$/m.exec(script)[1].split(' ').map((name) => `docs/${name}.md`))
            .toEqual(SHIPPED.filter((f) => f.startsWith('docs/')).sort());
        ['moodle-plugin-ci-main.yml', 'release-artefact.yml'].forEach((name) => {
            expect(fs.readFileSync(path.join(ROOT, '.github/workflows', name), 'utf8')).toMatch(/check-components\.sh package /);
        });
    });
});

describe('#125 D01 licence', () => {
    test('LICENSE is the GNU GPL version 3', () => {
        const text = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
        expect(text).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/);
    });

    test('every shipped plugin source carries the GPL v3-or-later header', () => {
        const sources = SHIPPED.filter((f) => /\.(php|js|mustache|css|scss|xml)$/.test(f)
            && !/^thirdparty\//.test(f) && !/^(input\/[a-z]+\/)?amd\/build\//.test(f) && !/^tests\/fixtures\//.test(f)
            // Generated by Moodle's XMLDB editor / PHPUnit configuration: no licence header by convention.
            && !['db/install.xml', 'tests/phpunit.xml'].includes(f));
        expect(sources.length).toBeGreaterThan(50);
        const missing = sources.filter((f) => {
            const head = fs.readFileSync(path.join(ROOT, f), 'utf8').slice(0, 3000);
            return !/GNU General Public License/.test(head) || !/version 3/i.test(head);
        });
        expect(missing).toEqual([]);
    });

    test('thirdpartylibs.xml declares every bundled library with the licence its files state', () => {
        const xml = fs.readFileSync(path.join(ROOT, 'thirdpartylibs.xml'), 'utf8');
        const libs = [...xml.matchAll(/<library>([\s\S]*?)<\/library>/g)].map((m) => {
            const field = (name) => ((m[1].match(new RegExp(`<${name}>([^<]*)</${name}>`)) || [])[1] || '').trim();
            return {location: field('location'), license: field('license'), version: field('version')};
        });
        expect(libs.length).toBeGreaterThan(0);
        const dirs = fs.readdirSync(path.join(ROOT, 'thirdparty'), {withFileTypes: true})
            .filter((d) => d.isDirectory()).map((d) => `thirdparty/${d.name}`);
        expect(libs.map((l) => l.location).sort()).toEqual(dirs.sort());
        const declared = {'MPL-2.0': /Mozilla Public License,? v(ersion)?\.? 2\.0/};
        for (const lib of libs) {
            expect(fs.existsSync(path.join(ROOT, lib.location))).toBe(true);
            expect(lib.version).not.toBe('');
            expect(Object.keys(declared)).toContain(lib.license);
            const scripts = fs.readdirSync(path.join(ROOT, lib.location)).filter((f) => /\.js$/.test(f));
            expect(scripts.length).toBeGreaterThan(0);
            for (const s of scripts) {
                const head = fs.readFileSync(path.join(ROOT, lib.location, s), 'utf8').slice(0, 1000);
                expect(head).toMatch(declared[lib.license]);
            }
        }
    });

    test('README and requirements name the STACK minimum version.php declares, and no other (#176)', () => {
        const declared = /'qtype_stack'\s*=>\s*(\d{10})/.exec(fs.readFileSync(path.join(ROOT, 'version.php'), 'utf8'))[1];
        const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
        expect(/declares STACK build (\d{10})/.exec(readme)[1]).toBe(declared);
        // The CI cell for the minimum is pinned to a tag; its comment names the build of that tag.
        const workflow = path.join(ROOT, '.github', 'workflows', 'playwright.yml');
        if (fs.existsSync(workflow)) {
            expect(/^ +stack: v[\d.]+ # (\d{10})$/m.exec(fs.readFileSync(workflow, 'utf8'))[1]).toBe(declared);
        }
        const spec = path.join(ROOT, 'docs', 'Pflicht- und Lastenheft.md');
        if (fs.existsSync(spec)) {
            expect(/`qtype_stack >= (\d{10})`/.exec(fs.readFileSync(spec, 'utf8'))[1]).toBe(declared);
        }
    });

    test('README names the plugin and the bundled licences', () => {
        const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
        expect(readme).toMatch(/GNU GPL v3 or later|GPL(v)?3\+?|GNU General Public License/i);
        expect(readme).toMatch(/Mozilla Public License 2\.0/);
    });
});
