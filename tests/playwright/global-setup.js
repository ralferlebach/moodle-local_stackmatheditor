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
 * Global setup of every browser run: the starting conditions a run is entitled to.
 *
 * A test that switches the editor off for the whole site switches it back in a finally block,
 * which does not run when Playwright ends a run at its global time limit (CI run 49596411975:
 * the next run on the site, XKB, found no editor). editor-switch.php --restore puts back a mode
 * such a run left behind and says so in the log; inputmode-default.php --restore does the same for
 * the site defaults of the input modes (#148). Only where the site is on this machine (the
 * plugin sits inside the Moodle tree): the NVDA job on Windows reaches its site through a tunnel
 * and has no PHP of the site.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');

module.exports = async() => {
    if (!fs.existsSync(path.join(__dirname, '..', '..', '..', '..', 'config.php'))) {
        return;
    }
    const said = execFileSync('php', [path.join(__dirname, 'editor-switch.php'), '--restore']).toString().trim();
    process.stdout.write(`Starting conditions: editor switch - ${said}\n`);
    // The site defaults of the input modes (#148), switched by input-modes-148.spec.js.
    const modes = execFileSync('php', [path.join(__dirname, 'inputmode-default.php'), '--restore']).toString().trim();
    process.stdout.write(`Starting conditions: input mode defaults - ${modes}\n`);
};
