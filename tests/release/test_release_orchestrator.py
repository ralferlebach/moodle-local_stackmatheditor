"""Unit tests for tagged release orchestration gates."""

import unittest

from pathlib import Path
import importlib.util

SCRIPT = Path(__file__).resolve().parents[2] / ".github" / "scripts" / "release_orchestrator.py"
SPEC = importlib.util.spec_from_file_location("release_orchestrator", SCRIPT)
release_orchestrator = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(release_orchestrator)


class FakeGitHub:
    def __init__(self, objects):
        self.objects = objects
        self.requests = []

    def get(self, path):
        self.requests.append(path)
        if path not in self.objects:
            raise AssertionError(f"Unexpected API path: {path}")
        return self.objects[path]


class ReleaseOrchestratorTests(unittest.TestCase):
    def test_accepts_release_semver_and_prerelease_tags(self):
        for tag in ("v1.5.0", "v2.0.0-rc.1", "v1.5.0+build.4"):
            with self.subTest(tag=tag):
                self.assertEqual(release_orchestrator.validate_tag(tag), tag)

    def test_rejects_non_release_refs(self):
        for ref in ("main", "development", "1.5.0", "v1.5", "v1.5.0/foo", "-v1.5.0"):
            with self.subTest(ref=ref):
                with self.assertRaises(release_orchestrator.OrchestrationError):
                    release_orchestrator.validate_tag(ref)

    def test_resolves_lightweight_tag_to_one_commit_sha(self):
        sha = "a" * 40
        client = FakeGitHub({
            "/repos/acme/plugin/git/ref/tags/v1.5.0": {
                "object": {"type": "commit", "sha": sha},
            },
        })

        self.assertEqual(release_orchestrator.resolve_tag(client, "acme/plugin", "v1.5.0"), sha)
        self.assertEqual(len(client.requests), 1)

    def test_dereferences_annotated_tag_to_commit(self):
        tag_object = "b" * 40
        commit_sha = "c" * 40
        client = FakeGitHub({
            "/repos/acme/plugin/git/ref/tags/v1.5.0": {
                "object": {"type": "tag", "sha": tag_object},
            },
            f"/repos/acme/plugin/git/tags/{tag_object}": {
                "object": {"type": "commit", "sha": commit_sha},
            },
        })

        self.assertEqual(release_orchestrator.resolve_tag(client, "acme/plugin", "v1.5.0"), commit_sha)

    def test_run_must_be_completed_successfully_on_the_resolved_sha(self):
        sha = "d" * 40
        valid = {"head_sha": sha, "status": "completed", "conclusion": "success"}
        self.assertEqual(release_orchestrator.validate_run(valid, sha), (True, "success"))

        for run in (
            {"head_sha": "e" * 40, "status": "completed", "conclusion": "success"},
            {"head_sha": sha, "status": "in_progress", "conclusion": None},
            {"head_sha": sha, "status": "completed", "conclusion": "cancelled"},
            {"head_sha": sha, "status": "completed", "conclusion": "failure"},
        ):
            with self.subTest(run=run):
                self.assertFalse(release_orchestrator.validate_run(run, sha)[0])

    def test_publication_gate_rejects_missing_failed_or_sha_foreign_evidence(self):
        sha = "f" * 40
        green = [
            {"name": "CI", "sha": sha, "status": "success"},
            {"name": "Playwright", "sha": sha, "status": "success"},
        ]
        self.assertTrue(release_orchestrator.all_gates_pass(green, sha))
        self.assertFalse(release_orchestrator.all_gates_pass([], sha))
        self.assertFalse(release_orchestrator.all_gates_pass([green[0], {
            "name": "NVDA", "sha": sha, "status": "failure",
        }], sha))
        self.assertFalse(release_orchestrator.all_gates_pass([green[0], {
            "name": "Playwright", "sha": "0" * 40, "status": "success",
        }], sha))


if __name__ == "__main__":
    unittest.main()
