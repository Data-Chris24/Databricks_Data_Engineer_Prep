"""Tests for the study app's content build (tools/build_app_content.py).

The app imports the JSON this script writes, so these guard the shape the app
relies on: every question has a family, notes carry a table of contents whose
anchors match what the client renders, sub-pages attach to their section, and
the committed files are current.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import build_app_content as bac  # noqa: E402
from objectives import load_all, objective_index  # noqa: E402


@pytest.fixture(scope="module")
def bundle():
    return bac.collect()


# --------------------------------------------------------------------------
# Slugs must match rehype-slug (github-slugger) in the client
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text, expected",
    [
        ("Joins — ASSOC-S3-O2", "joins--assoc-s3-o2"),
        ("Cleaning bronze into silver", "cleaning-bronze-into-silver"),
        ("1. DELTA_FAILED_TO_MERGE_FIELDS", "1-delta_failed_to_merge_fields"),
        ("COPY INTO (the simple case)", "copy-into-the-simple-case"),
        ("What's a checkpoint?", "whats-a-checkpoint"),
    ],
)
def test_slugify_matches_github_slugger(text, expected):
    assert bac.slugify(text) == expected


def test_slugger_dedupes_like_github_slugger():
    s = bac.Slugger()
    assert [s.slug("Joins"), s.slug("Joins"), s.slug("Joins")] == ["joins", "joins-1", "joins-2"]


def test_heading_text_strips_inline_markdown():
    assert bac.heading_text("Joins — `ASSOC-S3-O2`") == "Joins — ASSOC-S3-O2"
    assert bac.heading_text("**Bold** [link](x)") == "Bold link"


# --------------------------------------------------------------------------
# Questions
# --------------------------------------------------------------------------


def test_every_question_has_exam_section_and_family(bundle):
    known = objective_index()
    for q in bundle["questions.json"]:
        assert q["exam"] in ("associate", "professional")
        assert q["section"] == known[q["objectives"][0]].section_id
        assert q["family"], q["id"]


def test_families_never_exceed_questions_and_meta_agrees(bundle):
    qs = bundle["questions.json"]
    meta = bundle["meta.json"]
    for exam in bundle["exams.json"]:
        eid = exam["id"]
        for v in exam["versions"]:
            in_guide = [q for q in qs if q["exam"] == eid and v["guide"] in q["guides"]]
            fams = {q["family"] for q in in_guide}
            assert meta["families_per_guide"][eid][v["guide"]] == len(fams)
            assert len(fams) <= len(in_guide)
        # The headline count is the latest guide's: the gate a new learner meets.
        assert meta["families_per_exam"][eid] == meta["families_per_guide"][eid][exam["guide"]]


def test_every_guide_version_clears_the_timed_test_gate(bundle):
    """A learner pinned to an earlier guide can still sit a full timed test."""
    for exam in bundle["exams.json"]:
        for v in exam["versions"]:
            have = bundle["meta.json"]["families_per_guide"][exam["id"]][v["guide"]]
            assert have >= v["items"], f"{exam['id']} {v['guide']}: {have} families < {v['items']} items"


def test_variant_family_resolves_to_the_root():
    """A variant's family is its source; a source's family is itself."""
    objectives = {"X-S1-O1": {"section": "X-S1", "exam": "associate"}}
    fake = {
        "questions": [
            {"id": "X-S1-Q001", "objective_ids": ["X-S1-O1"], "stem": "s", "options": {"A": "a"},
             "correct": "A", "explanation": "e", "provenance": "original"},
            {"id": "X-S1-Q002", "objective_ids": ["X-S1-O1"], "stem": "s", "options": {"A": "a"},
             "correct": "A", "explanation": "e", "provenance": "original",
             "variant_of": "X-S1-Q001"},
        ]
    }

    class FakePath:
        def read_text(self):
            return json.dumps(fake)

    original = bac.QUESTIONS_DIR
    try:
        bac.QUESTIONS_DIR = _SingleFileDir(FakePath())
        qs = bac.collect_questions(objectives)
    finally:
        bac.QUESTIONS_DIR = original
    assert {q["id"]: q["family"] for q in qs} == {"X-S1-Q001": "X-S1-Q001", "X-S1-Q002": "X-S1-Q001"}


class _SingleFileDir:
    def __init__(self, path):
        self._path = path

    def rglob(self, _pattern):
        return [self._path]


# --------------------------------------------------------------------------
# Notes
# --------------------------------------------------------------------------


def test_notes_carry_a_toc_with_resolvable_objectives(bundle):
    known = objective_index()
    notes = bundle["notes.json"]
    assert notes, "no section notes found"
    for sid, note in notes.items():
        assert note["markdown"], f"{sid} has no markdown"
        assert note["toc"], f"{sid} has no headings"
        for entry in note["toc"]:
            assert entry["anchor"] and entry["level"] in (2, 3)
            for oid in entry["objective_ids"]:
                assert oid in known, f"{sid}: unknown objective {oid} in heading"
                assert known[oid].section_id == sid, f"{sid}: heading references {oid}"


def test_s2_supplementary_note_is_a_subpage(bundle):
    """The bug this guards: build_study_app.py silently dropped nested notes."""
    s2 = bundle["notes.json"]["ASSOC-S2"]
    subs = {p["slug"]: p for p in s2["subpages"]}
    assert "errors-worth-meeting" in subs
    sub = subs["errors-worth-meeting"]
    assert sub["objective_ids"] == ["ASSOC-S2-O2", "ASSOC-S2-O3"]
    assert sub["toc"] and all(e["anchor"].startswith("errors-worth-meeting--") for e in sub["toc"])


def test_s2_reader_vs_writer_reference_is_a_subpage(bundle):
    subs = {p["slug"]: p for p in bundle["notes.json"]["ASSOC-S2"]["subpages"]}
    sub = subs["auto-loader-reader-vs-writer"]
    assert sub["objective_ids"] == ["ASSOC-S2-O3"]
    assert any(e["text"].startswith("Which side") for e in sub["toc"])


def test_toc_anchors_are_unique_within_a_page(bundle):
    for sid, note in bundle["notes.json"].items():
        anchors = [e["anchor"] for e in note["toc"]]
        for sub in note["subpages"]:
            anchors += [e["anchor"] for e in sub["toc"]]
        assert len(anchors) == len(set(anchors)), f"{sid} has duplicate anchors"


def test_note_titles_drop_the_weight_suffix(bundle):
    for note in bundle["notes.json"].values():
        assert "%" not in note["title"]


# --------------------------------------------------------------------------
# Notebooks
# --------------------------------------------------------------------------


def test_every_section_lists_its_lesson_notebooks(bundle):
    nbs = bundle["notebooks.json"]
    for exam in load_all():
        for s in exam.sections:
            assert s.id in nbs
            assert nbs[s.id]["lessons"], f"{s.id} has no lesson notebooks"
            for nb in nbs[s.id]["lessons"]:
                assert not nb["path"].endswith(".py")
                assert (bac.REPO_ROOT / (nb["path"] + ".py")).exists()
                assert nb["title"] and "ASSOC-" not in nb["title"] and "PRO-" not in nb["title"]


def test_assignment_starter_and_grade_job_are_detected(bundle):
    nbs = bundle["notebooks.json"]
    assert nbs["ASSOC-S3"]["assignment"]["notebook"] == "notebooks/assignments/ASSOC-S3/assignment"
    assert nbs["ASSOC-S3"]["assignment"]["grade_job"] == "grade_assoc_s3"
    for sid, entry in nbs.items():
        starter = bac.REPO_ROOT / "notebooks" / "assignments" / sid / "assignment.py"
        assert (entry["assignment"]["notebook"] is not None) == starter.exists(), sid
        assert entry["assignment"]["grade_job"], f"{sid} has no grade job in the bundle"


def test_optional_lessons_are_marked_and_only_by_name(bundle):
    lessons = {nb["path"]: nb for entry in bundle["notebooks.json"].values() for nb in entry["lessons"]}
    optional = sorted(p for p, nb in lessons.items() if nb["optional"])
    assert optional == ["notebooks/lessons/associate/S2/04_optional_auto_loader_deep_dive"]
    # The deep dive's helper sits in a subfolder, so it is never listed as a lesson.
    assert not any("_helpers" in p for p in lessons)


def test_extra_assignment_is_detected_beside_its_section(bundle):
    nbs = bundle["notebooks.json"]
    (extra,) = nbs["ASSOC-S2"]["extras"]
    assert extra == {
        "id": "ASSOC-S2-AUTO-LOADER",
        "title": "Five sources, five formats (optional)",
        "readme": "notebooks/assignments/ASSOC-S2-AUTO-LOADER/README.md",
        "notebook": "notebooks/assignments/ASSOC-S2-AUTO-LOADER/assignment",
        "grade_job": "grade_assoc_s2_auto_loader",
        "gate": [nb["path"] for nb in nbs["ASSOC-S2"]["lessons"]],
    }
    # An extra is not a section: no entry of its own, and no other section has one.
    assert "ASSOC-S2-AUTO-LOADER" not in nbs
    assert all(not e["extras"] for sid, e in nbs.items() if sid != "ASSOC-S2")
    assert [x["name"] for x in bundle["starters.json"]["ASSOC-S2-AUTO-LOADER"]] == ["assignment"]


def test_extra_assignment_id_pattern():
    m = bac.EXTRA_ASSIGNMENT_RE.fullmatch
    assert m("ASSOC-S2-AUTO-LOADER").groups() == ("ASSOC-S2", "AUTO-LOADER")
    assert m("PRO-S10-X1").groups() == ("PRO-S10", "X1")
    assert m("ASSOC-S2") is None and m("PRO-S10") is None and m("ASSOC-S2-") is None


# --------------------------------------------------------------------------
# Generated output: not committed, but still deployed
# --------------------------------------------------------------------------


def test_app_content_json_is_gitignored():
    # Committed JSON made every content PR conflict with every other one.
    import subprocess

    paths = [str(bac.OUT_DIR.relative_to(bac.REPO_ROOT) / name) for name in bac.OUTPUTS]
    result = subprocess.run(
        ["git", "check-ignore", "--no-index", *paths],
        cwd=bac.REPO_ROOT,
        capture_output=True,
        text=True,
    )
    ignored = set(result.stdout.split())
    assert ignored == set(paths), f"not gitignored: {sorted(set(paths) - ignored)}"


def test_bundle_sync_reincludes_app_content():
    # Bundle sync honours .gitignore, so without sync.include the deploy would
    # upload an app with no content.
    import fnmatch

    import yaml

    doc = yaml.safe_load((bac.REPO_ROOT / "bundle" / "databricks.yml").read_text())
    includes = (doc.get("sync") or {}).get("include") or []
    for name in bac.OUTPUTS:
        rel = f"../{bac.OUT_DIR.relative_to(bac.REPO_ROOT).as_posix()}/{name}"
        assert any(fnmatch.fnmatch(rel, pat) for pat in includes), f"{rel} not in sync.include"


def test_check_reports_a_stale_file(tmp_path, bundle):
    bac.write(bundle, tmp_path)
    assert bac.check(bundle, tmp_path) == []
    (tmp_path / "meta.json").write_text("{}")
    assert bac.check(bundle, tmp_path) == ["meta.json"]


def test_content_version_is_stable_for_identical_input(bundle):
    assert bundle["meta.json"]["content_version"] == bac.collect()["meta.json"]["content_version"]


def test_starters_embed_every_learner_notebook(bundle):
    starters = bundle["starters.json"]
    for exam in load_all():
        for s in exam.sections:
            folder = bac.REPO_ROOT / "notebooks" / "assignments" / s.id
            expected = sorted(p.stem for p in folder.glob("*.py")) if folder.exists() else []
            assert sorted(x["name"] for x in starters[s.id]) == expected, s.id
            for x in starters[s.id]:
                assert x["source"].startswith("# Databricks notebook source"), f"{s.id}/{x['name']}"
    assert [x["name"] for x in starters["ASSOC-S3"]] == ["assignment"]
    assert [x["name"] for x in starters["ASSOC-S5"]] == ["assignment", "publish_summary"]


def test_every_section_of_both_exams_has_notes(bundle):
    notes = bundle["notes.json"]
    for exam in load_all():
        for s in exam.sections:
            assert s.id in notes, f"{s.id}: no content/lessons/{exam.id}/{s.id}.md"


def test_every_objective_is_named_in_its_section_note():
    """The notes are organised by objective; a heading names each one it covers."""
    for exam in load_all():
        for s in exam.sections:
            path = bac.LESSONS_DIR / exam.id / f"{s.id}.md"
            headings = "\n".join(l for l in path.read_text().splitlines() if l.startswith("#"))
            # content_pending: new in a guide, its lesson is still being written.
            missing = [o.id for o in s.objectives if o.id not in headings and not o.content_pending]
            assert not missing, f"{s.id}: no heading names {missing}"


def test_both_exams_clear_the_timed_test_gate(bundle):
    """Test mode needs at least scored_items question families; never let it regress."""
    families = bundle["meta.json"]["families_per_exam"]
    for exam in bundle["exams.json"]:
        assert families[exam["id"]] >= exam["items"], (
            f"{exam['id']}: {families[exam['id']]} families < {exam['items']} items; the timed test would lock"
        )


def test_every_objective_has_a_question(bundle):
    covered = {o for q in bundle["questions.json"] for o in q["objectives"]}
    missing = [
        o.id for o in objective_index().values() if o.id not in covered and not o.content_pending
    ]
    assert not missing, f"objectives without a question: {missing}"


def test_every_section_names_its_dataset_job(bundle):
    """The app prepares a section's data by running its generate job; a section
    without one would send the learner back to a terminal."""
    nb = bundle["notebooks.json"]
    missing = [sid for sid, s in nb.items() if not s.get("datasets", {}).get("job")]
    assert not missing, f"sections without a datasets job: {missing}"
    assert len(nb) == 17


# --------------------------------------------------------------------------
# Visuals
# --------------------------------------------------------------------------


def _note(markdown: str) -> dict:
    return {"markdown": markdown, "subpages": []}


def test_visuals_are_collected_by_name(tmp_path, monkeypatch):
    (tmp_path / "job-dag.html").write_text("<p>ok</p>")
    (tmp_path / "README.md").write_text("ignored")
    monkeypatch.setattr(bac, "VISUALS_DIR", tmp_path)
    got = bac.collect_visuals({"ASSOC-S4": _note("![DAG](visual:job-dag?h=500)")})
    assert got == {"job-dag": "<p>ok</p>"}


def test_a_note_cannot_embed_a_missing_visual(tmp_path, monkeypatch):
    monkeypatch.setattr(bac, "VISUALS_DIR", tmp_path)
    with pytest.raises(SystemExit, match="visual:nope"):
        bac.collect_visuals({"ASSOC-S4": _note("![x](visual:nope)")})


@pytest.mark.parametrize(
    "html",
    [
        '<script src="https://cdn.example.com/d3.js"></script>',
        "<link href='//fonts.example.com/x.css'>",
        "<style>body { background: url(https://x/y.png) }</style>",
        "<style>@import 'x.css';</style>",
        "<script>fetch('/api')</script>",
    ],
)
def test_visuals_must_be_self_contained(tmp_path, monkeypatch, html):
    (tmp_path / "leaky.html").write_text(html)
    monkeypatch.setattr(bac, "VISUALS_DIR", tmp_path)
    with pytest.raises(SystemExit, match="self-contained"):
        bac.collect_visuals({})


def test_visual_names_are_kebab_case_html(tmp_path, monkeypatch):
    (tmp_path / "Job_DAG.html").write_text("<p></p>")
    monkeypatch.setattr(bac, "VISUALS_DIR", tmp_path)
    with pytest.raises(SystemExit, match="kebab-case"):
        bac.collect_visuals({})


def test_every_embedded_visual_exists(bundle):
    visuals = bundle["visuals.json"]
    for sid, note in bundle["notes.json"].items():
        pages = [note["markdown"]] + [sp["markdown"] for sp in note["subpages"]]
        for name in (n for md in pages for n in bac.VISUAL_REF_RE.findall(md)):
            assert name in visuals, f"{sid} embeds visual:{name}"
