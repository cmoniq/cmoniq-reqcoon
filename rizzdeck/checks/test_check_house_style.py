#!/usr/bin/env python3
"""Unit tests for 08_devOps_projects/reqcoon/rizzdeck/checks/check_house_style.py (t-0f88ab)."""

from __future__ import annotations

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "check_house_style.py"


def run_git(repo: Path, *args: str) -> str:
    env = dict(os.environ)
    env["GIT_CONFIG_NOSYSTEM"] = "1"
    proc = subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", *args],
        cwd=repo,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


def init_repo(tmp: Path) -> Path:
    repo = tmp / "repo"
    repo.mkdir()
    run_git(repo, "init", "-q", "-b", "main")
    run_git(repo, "config", "user.name", "Test")
    run_git(repo, "config", "user.email", "test-author")
    return repo


def write_and_commit(repo: Path, rel: str, content: str, msg: str = "update") -> str:
    target = repo / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    run_git(repo, "add", rel)
    run_git(repo, "commit", "-q", "-m", msg)
    return run_git(repo, "rev-parse", "HEAD")


def run_check(repo: Path, base: str, head: str | None = "HEAD") -> subprocess.CompletedProcess[str]:
    cmd = ["python3", str(SCRIPT), "--repo", str(repo), "--base", base]
    if head is not None:
        cmd.extend(["--head", head])
    return subprocess.run(cmd, capture_output=True, text=True)


SEED_DOC = """# System requirements — demo

| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-DEM-001 | Old legacy row that says it and they before this check existed. | Test — old. | UC-DEM-001 | verified |
| SRQ-DEM-002 | demo shall validate every manifest cleanly. | Test — old. | UC-DEM-001 | open |
"""

PAGE = ".specify/system-requirements/demo.md"
OTHER_PAGE = ".specify/system-requirements/other.md"
TABLE_HEAD = "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n"
# Long enough that Git still reports a rename after one row changed.
LONG_DOC = TABLE_HEAD + "".join(
    f"| SRQ-DEM-{n:03d} | demo shall write line {n} for every run of demo. | Test. | UC-DEM-001 | open |\n"
    for n in range(1, 11)
)


class CheckHouseStyleTests(unittest.TestCase):
    def test_cross_row_id_refused_and_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            bad = SEED_DOC + "| SRQ-DEM-003 | demo shall follow SRQ-DEM-001 when running. | Test — pending. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", bad, "add bad row")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 10, res.stdout + res.stderr)
            self.assertIn(".specify/system-requirements/demo.md", res.stdout)
            self.assertIn("SRQ-DEM-003", res.stdout)
            self.assertIn("SRQ-DEM-001", res.stdout)

            good = SEED_DOC + "| SRQ-DEM-003 | demo shall validate every manifest before writing. | Test — pending. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", good, "fix row")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

    def test_capitalized_tool_name_outside_backticks_refused_and_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            bad = SEED_DOC + "| SRQ-DEM-003 | Reqcoon shall index every requirement row for a Cmoniq tool. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", bad, "bad tool cap")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 10, res.stdout + res.stderr)
            self.assertIn("SRQ-DEM-003", res.stdout)
            self.assertIn("Reqcoon", res.stdout)

            good = SEED_DOC + "| SRQ-DEM-003 | reqcoon shall index every row for a Cmoniq tool and keep `Reqcoon` code literals untouched. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", good, "fix tool cap")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

    def test_pronouns_outside_backticks_refused_and_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            for pronoun in ["it", "its", "itself", "they", "them", "their", "he", "his", "him", "she", "her", "the former", "the latter"]:
                bad = SEED_DOC + f"| SRQ-DEM-003 | WHEN demo runs, {pronoun} stops on error. | Test. | UC-DEM-001 | open |\n"
                write_and_commit(repo, ".specify/system-requirements/demo.md", bad, f"pronoun {pronoun}")
                res = run_check(repo, base)
                self.assertEqual(res.returncode, 10, f"{pronoun}: {res.stdout}{res.stderr}")
                self.assertIn("SRQ-DEM-003", res.stdout)
                self.assertIn(pronoun, res.stdout.lower())

            good = SEED_DOC + "| SRQ-DEM-003 | WHEN demo runs, demo rejects the literal word `it` and `the former` inside backticks. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", good, "backticked pronouns")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

    def test_escape_clauses_outside_backticks_refused_and_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            for clause in ["if possible", "as appropriate", "where feasible", "etc."]:
                bad = SEED_DOC + f"| SRQ-DEM-003 | demo shall report errors {clause} on exit. | Test. | UC-DEM-001 | open |\n"
                write_and_commit(repo, ".specify/system-requirements/demo.md", bad, f"clause {clause}")
                res = run_check(repo, base)
                self.assertEqual(res.returncode, 10, f"{clause}: {res.stdout}{res.stderr}")
                self.assertIn("SRQ-DEM-003", res.stdout)
                self.assertIn(clause, res.stdout.lower())

            good = SEED_DOC + "| SRQ-DEM-003 | demo shall refuse the literal token `etc.` and `if possible` inside backticks. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", good, "backticked clauses")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

    def test_escaped_pipe_inside_requirement_cell_is_split_properly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            bad = SEED_DOC + r"| SRQ-DEM-003 | demo shall accept `a \| b` and reject it cleanly. | Test. | UC-DEM-001 | open |" + "\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", bad, "escaped pipe bad")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 10, res.stdout + res.stderr)
            self.assertIn("SRQ-DEM-003", res.stdout)
            self.assertIn("it", res.stdout.lower())

            good = SEED_DOC + r"| SRQ-DEM-003 | demo shall accept `a \| b` cleanly. | Test — it passed. | UC-DEM-001 | verified |" + "\n"
            write_and_commit(repo, ".specify/system-requirements/demo.md", good, "escaped pipe good")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

    def test_unchanged_old_row_with_pronoun_and_verification_only_edit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, "08_devOps_projects/demo/.specify/system-requirements/demo.md", SEED_DOC, "seed")
            # Change ONLY Verification and State cells (SRQ-DEM-001 still carries "it" and "they" untouched)
            edited = SEED_DOC.replace("| Test — old. | UC-DEM-001 | open |", "| Test — `test/a.test.ts` proves it. | UC-DEM-001 | verified |")
            write_and_commit(repo, "08_devOps_projects/demo/.specify/system-requirements/demo.md", edited, "verification only")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 11, res.stdout + res.stderr)

    def test_renamed_page_with_a_changed_row_is_checked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, PAGE, LONG_DOC, "seed")
            run_git(repo, "mv", PAGE, OTHER_PAGE)
            bad = LONG_DOC.replace("demo shall write line 5", "demo shall write its line 5")
            (repo / OTHER_PAGE).write_text(bad, encoding="utf-8")
            run_git(repo, "add", OTHER_PAGE)
            for head in (None, "HEAD"):
                if head is not None:
                    run_git(repo, "commit", "-q", "-m", "rename and change")
                res = run_check(repo, base, head)
                self.assertEqual(res.returncode, 10, f"head={head}: {res.stdout}{res.stderr}")
                self.assertIn(f"{OTHER_PAGE}: SRQ-DEM-005", res.stdout)
                self.assertEqual(len(res.stdout.splitlines()), 1, res.stdout)

    def test_old_row_moved_unchanged_to_another_page_is_not_checked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, PAGE, SEED_DOC, "seed")
            legacy = next(line for line in SEED_DOC.splitlines(keepends=True) if "SRQ-DEM-001" in line)
            write_and_commit(repo, PAGE, SEED_DOC.replace(legacy, ""), "take the row out")
            write_and_commit(repo, OTHER_PAGE, TABLE_HEAD + legacy, "add the row to another page")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 11, res.stdout + res.stderr)

            changed = legacy.replace("Old legacy row", "Old changed row")
            write_and_commit(repo, OTHER_PAGE, TABLE_HEAD + changed, "change the moved row")
            res_changed = run_check(repo, base)
            self.assertEqual(res_changed.returncode, 10, res_changed.stdout + res_changed.stderr)
            self.assertIn(f"{OTHER_PAGE}: SRQ-DEM-001", res_changed.stdout)

    def test_abbreviation_it_is_accepted_and_the_pronoun_at_a_sentence_start_is_refused(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, PAGE, SEED_DOC, "seed")
            good = SEED_DOC + "| SRQ-DEM-003 | demo shall inform the IT department. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, PAGE, good, "abbreviation")
            res_ok = run_check(repo, base)
            self.assertEqual(res_ok.returncode, 0, res_ok.stdout + res_ok.stderr)

            bad = SEED_DOC + "| SRQ-DEM-003 | demo shall stop. It shall report. | Test. | UC-DEM-001 | open |\n"
            write_and_commit(repo, PAGE, bad, "pronoun")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 10, res.stdout + res.stderr)

    def test_where_old_ids_went_two_column_table_is_ignored(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            base = write_and_commit(repo, PAGE, SEED_DOC, "seed")
            retired = (
                SEED_DOC
                + "\n## Where the old IDs went\n\n"
                + "| Old ID | Place |\n|---|---|\n"
                + "| SRQ-DEM-098 | retired: replaced by SRQ-DEM-002 |\n"
            )
            write_and_commit(repo, PAGE, retired, "record retired id")
            res = run_check(repo, base)
            self.assertEqual(res.returncode, 11, res.stdout + res.stderr)

    def test_missing_base_exits_with_error_code(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            repo = init_repo(Path(tmp))
            write_and_commit(repo, ".specify/system-requirements/demo.md", SEED_DOC, "seed")
            res = run_check(repo, "refs/heads/does-not-exist")
            self.assertNotIn(res.returncode, (0, 10, 11), res.stdout + res.stderr)


if __name__ == "__main__":
    unittest.main()
