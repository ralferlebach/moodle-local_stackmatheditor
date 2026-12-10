/**
 * docs/OPENSSF-PASSING.md: the count line is the table's (#125 AK02).
 *
 * The count line once kept "Met 50" after three rows had changed to "Not met yet". It is computed
 * from the status column here: every row 1 - 67 once, each with a known status, and the line
 * names exactly the counts of the table.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '..', 'docs', 'OPENSSF-PASSING.md');
const STATUSES = ['Met', 'N/A', 'Owner', 'Not met yet'];

/**
 * The criteria rows: number, key and status.
 *
 * @param {string} text Markdown.
 * @returns {Array<Object>} Rows.
 */
function rows(text) {
    return text.split('\n').filter((l) => /^\| \d+ \| `/.test(l)).map((l) => {
        const cells = l.split(' | ');
        return {n: Number(cells[0].replace('| ', '')), key: cells[1], status: cells[3]};
    });
}

describe('docs/OPENSSF-PASSING.md', () => {
    const text = fs.readFileSync(FILE, 'utf8');

    test('every criterion of the passing level once, each with a known status', () => {
        const table = rows(text);
        expect(table.map((r) => r.n)).toEqual(Array.from({length: 67}, (_, i) => i + 1));
        table.forEach((r) => expect([r.n, STATUSES.includes(r.status)]).toEqual([r.n, true]));
    });

    test('the count line is computed from the table', () => {
        const counts = {};
        rows(text).forEach((r) => {
            counts[r.status] = (counts[r.status] || 0) + 1;
        });
        const expected = 'Counts: ' + STATUSES.filter((s) => counts[s]).map((s) => `${s} ${counts[s]}`).join(', ');
        const lines = text.split('\n').filter((l) => l.startsWith('Counts:'));
        expect(lines).toEqual([expected]);
    });

    test('a row that is not met says why', () => {
        rows(text).filter((r) => r.status === 'Not met yet').forEach((r) => {
            const line = text.split('\n').find((l) => l.startsWith(`| ${r.n} |`));
            expect(line.split(' | ')[4].trim().length).toBeGreaterThan(20);
        });
    });
});
