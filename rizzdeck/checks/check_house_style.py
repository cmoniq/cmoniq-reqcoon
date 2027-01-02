#!/usr/bin/env python3
"""Adherence check for req-house-style: verify wording rules on added or changed Requirement cells.

A row is identified by its id, not by its page: a row that moves to another page with the same
Requirement cell is unchanged, and a renamed page is read like any other changed page.

Exit codes (rizzler check script contract):
  0  - passed (at least one added/changed Requirement cell checked, zero findings)
  10 - failed (one or more wording findings printed to stdout)
  11 - not-applicable (no added or changed Requirement cells in .specify/system-requirements/*.md)
  2  - error (invalid arguments, missing/unresolvable base or head ref, or git failure)
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

EXIT_PASSED = 0
EXIT_FAILED = 10
EXIT_NOT_APPLICABLE = 11
EXIT_ERROR = 2

REQ_FILE_RE = re.compile(r"(?:^|/)(\.specify/system-requirements/[^/]+\.md)$")
ROW_ID_RE = re.compile(r"^(?:VIS|PRQ|EPI|UC|SRQ)-[A-Z0-9]+-\d+$")
ANY_ROW_ID_RE = re.compile(r"\b(?:VIS|PRQ|EPI|UC|SRQ)-[A-Z0-9]+-\d+\b")

# Cmoniq tool names that must stay lowercase outside backticks (never includes the brand name "Cmoniq").
CMONIQ_TOOLS = (
    "benchhound",
    "cmon-logging",
    "cmoniq-config",
    "converseal",
    "ide-adapter",
    "lockodile",
    "quotapus-pro",
    "quotapus",
    "rattorney",
    "readmeerkat",
    "redactor",
    "reqcoon",
    "reqflect",
    "reqoncile",
    "rizzler",
    "rizzstructions",
    "squirrelevant",
    "taskybara",
    "tracehound-pro",
    "tracehound",
    "wotter",
)
TOOL_RE = re.compile(
    r"(?<![A-Za-z0-9_-])(" + "|".join(re.escape(t) for t in CMONIQ_TOOLS) + r")(?![A-Za-z0-9_-])",
    re.IGNORECASE,
)

PRONOUNS = (
    "the former",
    "the latter",
    "itself",
    "their",
    "they",
    "them",
    "its",
    "his",
    "him",
    "her",
    "she",
    "he",
    "it",
)
PRONOUN_RE = re.compile(
    r"\b(" + "|".join(re.escape(p) for p in PRONOUNS) + r")\b",
    re.IGNORECASE,
)
# The abbreviation of "information technology" matches the pronoun pattern and is no pronoun.
IT_ABBREVIATION = "IT"

ESCAPE_CLAUSES = (
    r"\bif\s+possible\b",
    r"\bas\s+appropriate\b",
    r"\bwhere\s+feasible\b",
    r"(?<!\w)etc\.(?!\w)",
)
ESCAPE_RE = re.compile("(" + "|".join(ESCAPE_CLAUSES) + ")", re.IGNORECASE)

# Without rename detection a renamed page is one deleted page and one added page, so the rows of both are read.
CHANGED_PAGES_DIFF = ("diff", "--name-only", "--no-renames", "--diff-filter=AMD")


def run_git(repo: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
    )


def strip_backtick_spans(text: str) -> str:
    """Replace markdown inline code spans (`...` or ``...``) with spaces so positions remain clean."""
    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        if text[i] == "`":
            ticks = 0
            while i + ticks < n and text[i + ticks] == "`":
                ticks += 1
            delim = "`" * ticks
            end = text.find(delim, i + ticks)
            if end != -1:
                out.append(" ")
                i = end + ticks
                continue
        out.append(text[i])
        i += 1
    return "".join(out)


def split_table_cells(line: str) -> list[str] | None:
    """Split a markdown table row into trimmed cells, preserving escaped pipes (\\|)."""
    stripped = line.strip()
    if not stripped.startswith("|") or not stripped.endswith("|"):
        return None
    inner = stripped[1:-1]
    cells: list[str] = []
    buf: list[str] = []
    i = 0
    n = len(inner)
    while i < n:
        ch = inner[i]
        if ch == "\\" and i + 1 < n and inner[i + 1] == "|":
            buf.append("\\|")
            i += 2
            continue
        if ch == "|":
            cells.append("".join(buf).strip())
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    cells.append("".join(buf).strip())
    return cells


def extract_requirement_rows(markdown: str) -> dict[str, str]:
    """Return {row_id: requirement_cell} for every 5-column requirement table row in a markdown document.

    Two-column provenance tables such as `## Where the old IDs went` (`| Old ID | Place |`)
    are skipped because their second column records successor IDs rather than requirement text.
    """
    rows: dict[str, str] = {}
    in_fence = False
    for raw_line in markdown.splitlines():
        trimmed = raw_line.strip()
        if trimmed.startswith("```") or trimmed.startswith("~~~"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        cells = split_table_cells(raw_line)
        if not cells or len(cells) < 5:
            continue
        row_id = cells[0]
        if ROW_ID_RE.match(row_id):
            rows[row_id] = cells[1]
    return rows


def check_cell(rel_path: str, row_id: str, cell: str) -> list[str]:
    findings: list[str] = []
    for match in ANY_ROW_ID_RE.finditer(cell):
        found_id = match.group(0)
        if found_id != row_id:
            findings.append(f"{rel_path}: {row_id}: cross-row ID reference: {found_id}")

    plain = strip_backtick_spans(cell)
    for match in TOOL_RE.finditer(plain):
        word = match.group(1)
        if word != word.lower():
            findings.append(f"{rel_path}: {row_id}: capitalized Cmoniq tool name outside backticks: {word}")

    for match in PRONOUN_RE.finditer(plain):
        if match.group(1) == IT_ABBREVIATION:
            continue
        findings.append(f"{rel_path}: {row_id}: pronoun outside backticks: {match.group(1)}")

    for match in ESCAPE_RE.finditer(plain):
        findings.append(f"{rel_path}: {row_id}: escape clause outside backticks: {match.group(1)}")

    return findings


def read_git_blob(repo: Path, spec: str) -> str:
    res = run_git(repo, ["show", spec])
    if res.returncode != 0:
        return ""
    return res.stdout


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Check req-house-style wording on changed Requirement cells.")
    parser.add_argument("--repo", required=True, help="Git repository root directory")
    parser.add_argument("--base", required=True, help="Base Git ref")
    parser.add_argument("--head", default=None, help="Head Git ref (omit for staged changes)")
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    try:
        args = parse_args(argv)
    except SystemExit as exc:
        return EXIT_ERROR if exc.code != 0 else EXIT_PASSED

    repo = Path(args.repo)
    if not repo.is_dir():
        print(f"ERROR: repository path does not exist: {repo}", file=sys.stderr)
        return EXIT_ERROR

    if args.head is not None:
        mb = run_git(repo, ["merge-base", args.base, args.head])
        if mb.returncode != 0 or not mb.stdout.strip():
            print(f"ERROR: cannot compute merge-base of {args.base} and {args.head}: {mb.stderr.strip()}", file=sys.stderr)
            return EXIT_ERROR
        compare_base = mb.stdout.strip()
        diff_res = run_git(repo, [*CHANGED_PAGES_DIFF, compare_base, args.head])
        if diff_res.returncode != 0:
            print(f"ERROR: git diff failed: {diff_res.stderr.strip()}", file=sys.stderr)
            return EXIT_ERROR
    else:
        verify = run_git(repo, ["rev-parse", "--verify", f"{args.base}^{{commit}}"])
        if verify.returncode != 0 or not verify.stdout.strip():
            print(f"ERROR: base ref cannot be resolved: {args.base}: {verify.stderr.strip()}", file=sys.stderr)
            return EXIT_ERROR
        compare_base = verify.stdout.strip()
        diff_res = run_git(repo, [*CHANGED_PAGES_DIFF, "--cached", compare_base])
        if diff_res.returncode != 0:
            print(f"ERROR: git diff --cached failed: {diff_res.stderr.strip()}", file=sys.stderr)
            return EXIT_ERROR

    changed_req_files = [
        line.strip()
        for line in diff_res.stdout.splitlines()
        if line.strip() and REQ_FILE_RE.search(line.strip())
    ]
    if not changed_req_files:
        return EXIT_NOT_APPLICABLE

    # Every text a row id had before, on any changed page: a row that only moved is unchanged.
    base_cells: dict[str, set[str]] = {}
    for rel_path in changed_req_files:
        for row_id, req_cell in extract_requirement_rows(read_git_blob(repo, f"{compare_base}:{rel_path}")).items():
            base_cells.setdefault(row_id, set()).add(req_cell)

    checked_cells = 0
    all_findings: list[str] = []
    for rel_path in sorted(changed_req_files):
        head_spec = f"{args.head}:{rel_path}" if args.head is not None else f":{rel_path}"
        for row_id, req_cell in extract_requirement_rows(read_git_blob(repo, head_spec)).items():
            if req_cell in base_cells.get(row_id, set()):
                continue
            checked_cells += 1
            all_findings.extend(check_cell(rel_path, row_id, req_cell))

    if checked_cells == 0:
        return EXIT_NOT_APPLICABLE
    if all_findings:
        for finding in all_findings:
            print(finding)
        return EXIT_FAILED
    return EXIT_PASSED


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
