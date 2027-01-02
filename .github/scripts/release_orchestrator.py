#!/usr/bin/env python3
"""Run every required release gate against one resolved tag commit."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

TAG_RE = re.compile(r"v[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?\Z")
API = "https://api.github.com"
REQUIRED = (
    ("Moodle Plugin CI Main", "moodle-plugin-ci-main.yml", {}),
    ("Playwright (all Moodle versions / all browsers)", "playwright.yml",
     {"moodle_branch": "all", "browser": "all"}),
    ("Accessibility (NVDA)", "a11y-nvda.yml", {}),
    ("Load test (k6)", "load-k6.yml", {"mode": "selfcontained"}),
    ("Load test (JMeter)", "load-jmeter.yml", {"mode": "selfcontained"}),
)
RELEASE_ARTEFACT = ("Release artefact", "release-artefact.yml")


class OrchestrationError(RuntimeError):
    """A fail-closed error with an operator-readable explanation."""


class GitHub:
    """Small standard-library GitHub REST client."""

    def __init__(self, token: str):
        self.token = token

    def request(self, method: str, path: str, payload: dict[str, Any] | None = None) -> Any:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            API + path,
            data=data,
            method=method,
            headers={
                "Accept": "application/vnd.github+json",
                "Authorization": f"Bearer {self.token}",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "moodle-plugin-release-orchestrator",
                **({"Content-Type": "application/json"} if data is not None else {}),
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                raw = response.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")
            raise OrchestrationError(
                f"GitHub API {method} {path} returned HTTP {error.code}: {detail[:500]}"
            ) from error
        except (urllib.error.URLError, TimeoutError) as error:
            raise OrchestrationError(f"GitHub API request failed: {error}") from error

    def get(self, path: str) -> Any:
        return self.request("GET", path)

    def post(self, path: str, payload: dict[str, Any]) -> Any:
        return self.request("POST", path, payload)


def validate_tag(tag: str) -> str:
    """Accept only a plain stable or pre-release semantic version tag."""
    if not TAG_RE.fullmatch(tag):
        raise OrchestrationError(
            f"Invalid release tag {tag!r}; expected vMAJOR.MINOR.PATCH, optionally followed by a prerelease/build suffix."
        )
    return tag


def resolve_tag(client: Any, repository: str, tag: str) -> str:
    """Dereference lightweight or annotated Git tags exactly once to a commit SHA."""
    validate_tag(tag)
    ref = urllib.parse.quote(tag, safe="")
    result = client.get(f"/repos/{repository}/git/ref/tags/{ref}")
    obj = result.get("object", {})
    for _ in range(8):
        kind = obj.get("type")
        sha = obj.get("sha", "")
        if kind == "commit" and re.fullmatch(r"[0-9a-f]{40}", sha):
            return sha
        if kind != "tag" or not re.fullmatch(r"[0-9a-f]{40}", sha):
            break
        annotated = client.get(f"/repos/{repository}/git/tags/{sha}")
        obj = annotated.get("object", {})
    raise OrchestrationError(f"Tag {tag} did not resolve to a commit object.")


def workflow_map(client: Any, repository: str) -> dict[str, dict[str, Any]]:
    page = client.get(f"/repos/{repository}/actions/workflows?per_page=100")
    return {item["path"].rsplit("/", 1)[-1]: item for item in page.get("workflows", [])}


def workflow_id(workflows: dict[str, dict[str, Any]], filename: str) -> int:
    item = workflows.get(filename)
    if not item:
        raise OrchestrationError(f"Required workflow is missing: .github/workflows/{filename}")
    if item.get("state") != "active":
        raise OrchestrationError(f"Required workflow is not active: {filename} ({item.get('state')})")
    return int(item["id"])


def dispatch(client: Any, repository: str, wid: int, tag: str, inputs: dict[str, str]) -> str:
    """Dispatch a workflow on the selected tag and return the request timestamp."""
    started = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    client.post(
        f"/repos/{repository}/actions/workflows/{wid}/dispatches",
        {"ref": tag, "inputs": inputs},
    )
    return started


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def find_dispatched_run(client: Any, repository: str, wid: int, started: str) -> dict[str, Any] | None:
    result = client.get(
        f"/repos/{repository}/actions/workflows/{wid}/runs?event=workflow_dispatch&per_page=100"
    )
    threshold = _time(started).timestamp() - 15
    runs = [
        item for item in result.get("workflow_runs", [])
        if item.get("event") == "workflow_dispatch"
        and _time(item["created_at"]).timestamp() >= threshold
    ]
    if not runs:
        return None
    return max(runs, key=lambda item: item["created_at"])


def validate_run(run: dict[str, Any], expected_sha: str) -> tuple[bool, str]:
    """A run is acceptable only when its immutable commit and terminal result match."""
    actual_sha = run.get("head_sha")
    if actual_sha != expected_sha:
        return False, f"wrong SHA {actual_sha or '(missing)'}; expected {expected_sha}"
    if run.get("status") != "completed":
        return False, f"still {run.get('status', 'unknown')}"
    if run.get("conclusion") != "success":
        return False, f"conclusion is {run.get('conclusion') or 'missing'}"
    return True, "success"


def all_gates_pass(results: list[dict[str, Any]], expected_sha: str | None = None) -> bool:
    return bool(results) and all(
        item.get("status") == "success"
        and (expected_sha is None or item.get("sha") == expected_sha)
        for item in results
    )


def _wait_for_run(
    client: Any,
    repository: str,
    label: str,
    filename: str,
    wid: int,
    started: str,
    expected_sha: str,
    timeout: int,
    report: list[dict[str, Any]],
) -> dict[str, Any]:
    deadline = time.monotonic() + timeout
    run: dict[str, Any] | None = None
    while time.monotonic() < deadline:
        if run is None:
            run = find_dispatched_run(client, repository, wid, started)
            if run is None:
                time.sleep(20)
                continue
            entry = {
                "name": label,
                "workflow": filename,
                "run_id": run.get("id"),
                "url": run.get("html_url"),
                "sha": run.get("head_sha"),
                "status": "in_progress",
                "conclusion": None,
            }
            report.append(entry)
            print(f"Started {label}: {entry['url'] or entry['run_id']}", flush=True)

        entry = next(item for item in report if item.get("run_id") == run.get("id"))
        okay, reason = validate_run(run, expected_sha)
        if not okay and reason.startswith("wrong SHA"):
            entry["status"] = "failure"
            entry["conclusion"] = reason
            return entry
        if run.get("status") == "completed":
            entry["conclusion"] = run.get("conclusion")
            entry["status"] = "success" if okay else "failure"
            return entry
        time.sleep(30)
        run = client.get(f"/repos/{repository}/actions/runs/{run['id']}")

    if run is None:
        entry = {
            "name": label,
            "workflow": filename,
            "url": None,
            "sha": None,
            "status": "failure",
            "conclusion": "no matching workflow run appeared after dispatch",
        }
        report.append(entry)
        return entry
    entry = next(item for item in report if item.get("run_id") == run.get("id"))
    entry["status"] = "failure"
    entry["conclusion"] = "timed out while waiting"
    return entry


def _summary(tag: str, sha: str | None, report: dict[str, Any]) -> str:
    lines = ["## Release validation", "", f"- **Tag:** `{tag}`"]
    if sha:
        lines.append(f"- **Resolved commit:** `{sha}`")
    lines.extend(["", "| Gate | Result | Commit | Run |", "|---|---|---|---|"])
    for item in report.get("runs", []):
        url = item.get("url")
        link = f"[run]({url})" if url else "not created"
        lines.append(
            f"| {item.get('name', 'Unknown')} | {item.get('status', 'unknown')} "
            f"({item.get('conclusion') or 'pending'}) | "
            f"`{(item.get('sha') or '')[:12]}` | {link} |"
        )
    if report.get("error"):
        lines.extend(["", f"**Stopped:** {report['error']}"])
    assets = report.get("assets", [])
    if assets:
        lines.extend(["", "### Published release assets", ""])
        for asset in assets:
            lines.append(f"- [{asset['name']}]({asset['url']})")
    elif report.get("release_url"):
        lines.extend(["", f"**Release:** {report['release_url']}"])
    return "\n".join(lines) + "\n"


def _write_outputs(report: dict[str, Any]) -> None:
    report_path = os.environ.get("RELEASE_REPORT_PATH")
    if report_path:
        Path(report_path).parent.mkdir(parents=True, exist_ok=True)
        Path(report_path).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write(_summary(report.get("tag", "unknown"), report.get("sha"), report))
    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path and report.get("sha"):
        with open(output_path, "a", encoding="utf-8") as output:
            output.write(f"tag={report['tag']}\nsha={report['sha']}\n")


def _dispatch_spec(
    client: Any,
    repository: str,
    workflows: dict[str, dict[str, Any]],
    label: str,
    filename: str,
    inputs: dict[str, str],
    tag: str,
) -> tuple[str, int, str]:
    wid = workflow_id(workflows, filename)
    started = dispatch(client, repository, wid, tag, inputs)
    return label, wid, started


def run(tag: str, repository: str, token: str, timeout: int = 19800) -> int:
    validate_tag(tag)
    report: dict[str, Any] = {"tag": tag, "sha": None, "runs": [], "assets": []}
    try:
        client = GitHub(token)
        sha = resolve_tag(client, repository, tag)
        report["sha"] = sha
        print(f"Release tag {tag} resolves to immutable commit {sha}.", flush=True)

        deadline = time.monotonic() + timeout
        workflows = workflow_map(client, repository)
        started: list[tuple[str, int, str, str]] = []
        for label, filename, configured_inputs in REQUIRED:
            item = _dispatch_spec(client, repository, workflows, label, filename, configured_inputs, tag)
            started.append((item[0], filename, item[1], item[2]))

        for label, filename, wid, dispatched_at in started:
            remaining = max(1, int(deadline - time.monotonic()))
            _wait_for_run(client, repository, label, filename, wid, dispatched_at, sha, remaining, report["runs"])

        if not all_gates_pass(report["runs"], sha):
            failed = [f"{item['name']}: {item.get('conclusion') or item['status']}"
                      for item in report["runs"] if item.get("status") != "success"]
            raise OrchestrationError("Required evidence is not green: " + "; ".join(failed))

        # Release evidence itself checks these five workflows. Start it only after they are green.
        checked = subprocess.run(
            ["bash", ".github/required-runs.sh", repository, sha],
            check=False,
            text=True,
            capture_output=True,
            env={**os.environ, "GH_TOKEN": token},
        )
        print(checked.stdout, end="", flush=True)
        if checked.stderr:
            print(checked.stderr, file=sys.stderr, end="", flush=True)
        if checked.returncode != 0:
            raise OrchestrationError("The five exact-SHA prerequisite runs are not all green.")

        evidence_file = "release-evidence.yml"
        evidence_id = workflow_id(workflows, evidence_file)
        evidence_started = dispatch(client, repository, evidence_id, tag, {"sha": sha})
        remaining = max(1, int(deadline - time.monotonic()))
        evidence = _wait_for_run(
            client, repository, "Release evidence", evidence_file, evidence_id,
            evidence_started, sha, remaining, report["runs"]
        )
        if evidence.get("status") != "success":
            raise OrchestrationError(
                f"Release evidence did not succeed: {evidence.get('conclusion') or evidence['status']}"
            )

        # Reuse the repository's existing full-matrix gate instead of duplicating its job list.
        checked = subprocess.run(
            ["bash", ".github/required-runs.sh", repository, sha, "release-evidence.yml"],
            check=False,
            text=True,
            capture_output=True,
            env={**os.environ, "GH_TOKEN": token},
        )
        print(checked.stdout, end="", flush=True)
        if checked.stderr:
            print(checked.stderr, file=sys.stderr, end="", flush=True)
        if checked.returncode != 0:
            raise OrchestrationError("The full exact-SHA release gate check failed.")

        artefact_label, artefact_file = RELEASE_ARTEFACT
        wid = workflow_id(workflows, artefact_file)
        dispatched_at = dispatch(client, repository, wid, tag, {"ref": tag})
        remaining = max(1, int(deadline - time.monotonic()))
        artefact = _wait_for_run(
            client, repository, artefact_label, artefact_file, wid, dispatched_at, sha, remaining, report["runs"]
        )
        if artefact.get("status") != "success":
            raise OrchestrationError(
                f"Release artefact workflow did not succeed: {artefact.get('conclusion') or artefact['status']}"
            )

        release = client.get(f"/repos/{repository}/releases/tags/{urllib.parse.quote(tag, safe='')}")
        release_assets = release.get("assets", [])
        report["release_url"] = release.get("html_url")
        report["assets"] = [
            {"name": asset.get("name", ""), "url": asset.get("browser_download_url", "")}
            for asset in release_assets
        ]
        names = [asset["name"].lower() for asset in report["assets"]]
        has_zip = any(name.endswith(".zip") for name in names)
        has_hash = any(name.endswith(".sha256") for name in names)
        has_sbom = any("sbom" in name or name.endswith(".cdx.json") for name in names)
        if not (has_zip and has_hash and has_sbom):
            raise OrchestrationError(
                "Release workflow completed but the matching GitHub Release is missing a ZIP, SBOM, or SHA-256 asset."
            )
        report["result"] = "success"
        return 0
    except Exception as error:  # Every error leaves the publication path closed.
        report["error"] = str(error)
        report["result"] = "failure"
        return 1
    finally:
        _write_outputs(report)


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[1] != "run":
        print("Usage: release_orchestrator.py run <tag>", file=sys.stderr)
        return 2
    repository = os.environ.get("GH_REPOSITORY") or os.environ.get("GITHUB_REPOSITORY")
    token = os.environ.get("GH_TOKEN")
    if not repository or not token:
        print("GH_REPOSITORY and GH_TOKEN are required.", file=sys.stderr)
        return 2
    return run(argv[2], repository, token)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
