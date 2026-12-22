#!/usr/bin/env python3
"""Build the study app's content bundle from the YAML and markdown in content/.

The YAML objective maps, the question bank and the lesson notes stay the single
source of truth. This renders them into JSON under app/shared/content/, which the
app imports at build time. The JSON is generated, not committed: every PR used to
rewrite the same files and conflict with every other PR. CI builds it for the PR
checks, deploy.yml builds it before `bundle deploy` (bundle/databricks.yml
re-includes the gitignored files in sync, so the remote app build still needs no
Python), and `npm run dev` / `npm test` in app/ build it locally. The output is
deterministic, so a deployed app is still reproducible from a commit.

    python3 tools/build_app_content.py            # write app/shared/content/*.json
    python3 tools/build_app_content.py --check    # fail if the JSON on disk is stale
    python3 tools/build_app_content.py --stats    # coverage report only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
from objectives import REPO_ROOT, load_all, load_exam  # noqa: E402

QUESTIONS_DIR = REPO_ROOT / "content" / "questions"
LESSONS_DIR = REPO_ROOT / "content" / "lessons"
VISUALS_DIR = REPO_ROOT / "content" / "visuals"
NOTEBOOKS_DIR = REPO_ROOT / "notebooks"
BUNDLE_RESOURCES = REPO_ROOT / "bundle" / "resources"
OUT_DIR = REPO_ROOT / "app" / "shared" / "content"

OUTPUTS = (
    "exams.json",
    "questions.json",
    "notes.json",
    "notebooks.json",
    "starters.json",
    "visuals.json",
    "meta.json",
)

OBJECTIVE_RE = re.compile(r"\b(?:ASSOC|PRO)-S\d+-O\d+\b")
HEADING_RE = re.compile(r"^(#{1,4})\s+(.*?)\s*$")
# `![caption](visual:job-dag)` or `![caption](visual:job-dag?h=520)` in a note.
VISUAL_REF_RE = re.compile(r"!\[[^\]]*\]\(visual:([a-z0-9-]+)(?:\?[^)\s]*)?\)")
VISUAL_NAME_RE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
# A visual must be self-contained: the app renders it in a sandboxed srcdoc
# iframe, and a network fetch would make it depend on something the app does
# not ship.
EXTERNAL_RE = re.compile(
    r"""(?:\b(?:src|href|action)\s*=\s*["\']?\s*(?:https?:)?//)|url\(\s*["\']?\s*(?:https?:)?//|@import|\bfetch\s*\(|XMLHttpRequest|WebSocket""",
    re.IGNORECASE,
)
VISUAL_MAX_BYTES = 200_000
EXAM_DIR = {"associate": "ASSOC", "professional": "PRO"}
# An optional extra assignment sits beside its section's: notebooks/assignments/
# ASSOC-S2-AUTO-LOADER/ belongs to ASSOC-S2. It is graded like any other, never
# counts toward the section's completion, and opens once every lesson of the
# section, the optional ones included, has been opened.
EXTRA_ASSIGNMENT_RE = re.compile(r"((?:ASSOC|PRO)-S\d+)-([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*)")
# A lesson whose file name says `optional` is listed with an Optional badge and
# does not hold the section's assignment back.
OPTIONAL_LESSON_RE = re.compile(r"(?:^|_)optional(?:_|$)")


# ---------------------------------------------------------------------------
# Slugs - must match what rehype-slug (github-slugger) produces in the client,
# because the table of contents links to the headings the client renders.
# ---------------------------------------------------------------------------


def slugify(text: str) -> str:
    """github-slugger's algorithm: lowercase, drop punctuation, spaces to hyphens."""
    lowered = text.lower()
    kept = re.sub(r"[^\w\s-]", "", lowered)
    return kept.replace(" ", "-")


class Slugger:
    """Per-document de-duplication, as github-slugger does with `-1`, `-2` suffixes."""

    def __init__(self) -> None:
        self.seen: dict[str, int] = {}

    def slug(self, text: str) -> str:
        base = slugify(text)
        n = self.seen.get(base, 0)
        self.seen[base] = n + 1
        return base if n == 0 else f"{base}-{n}"


def heading_text(raw: str) -> str:
    """Plain text of a markdown heading as the browser would see it."""
    text = re.sub(r"`([^`]*)`", r"\1", raw)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    return text.strip()


def toc_for(markdown: str, prefix: str = "") -> list[dict]:
    """H2/H3 entries with the anchor the client will give each heading."""
    slugger = Slugger()
    entries = []
    in_fence = False
    for line in markdown.splitlines():
        if line.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = HEADING_RE.match(line)
        if not m:
            continue
        level = len(m.group(1))
        text = heading_text(m.group(2))
        anchor = prefix + slugger.slug(text)
        if level in (2, 3):
            entries.append({
                "level": level,
                "text": OBJECTIVE_RE.sub("", text).replace(" — ", " ").rstrip(" ,—-"),
                "anchor": anchor,
                "objective_ids": OBJECTIVE_RE.findall(m.group(2)),
            })
    return entries


# ---------------------------------------------------------------------------
# Collectors
# ---------------------------------------------------------------------------


def section_summaries(exam) -> list[dict]:
    return [
        {
            "id": s.id,
            "number": s.number,
            "title": s.title,
            "weight": s.weighting_pct,
            # A guide section made of several units shows them as parts:
            # its title and weighting, and this unit's place in it.
            "part": s.part,
            "guideTitle": s.guide_title,
            "guideWeight": s.guide_weighting_pct,
            "objectives": [
                {
                    "id": o.id,
                    "text": o.text,
                    "lab": o.lab_feasibility,
                    "pending": o.content_pending,
                }
                for o in s.objectives
            ],
        }
        for s in exam.sections
    ]


def collect_exams() -> tuple[list[dict], dict[str, dict]]:
    exams = []
    all_objectives: dict[str, dict] = {}
    for exam in load_all():
        # Retired objectives still resolve: their questions belong to an
        # earlier guide version and stay in the bank.
        for u in exam.units.values():
            for o in u.objectives:
                all_objectives[o.id] = {"section": u.id, "exam": exam.id}
        # One snapshot per tracked guide, oldest first, so the app can show
        # the map as any version printed it. The top level is the latest.
        versions = []
        for v in exam.versions:
            snap = load_exam(exam.id, v.version)
            versions.append({
                "guide": snap.guide_version,
                "items": snap.scored_items,
                "weightingSource": snap.weighting_source,
                "sections": section_summaries(snap),
            })
        exams.append({
            "id": exam.id,
            "name": exam.name,
            "short": "Associate" if exam.id == "associate" else "Professional",
            "items": exam.scored_items,
            "minutes": exam.time_limit_minutes,
            "guide": exam.guide_version,
            "sections": section_summaries(exam),
            "versions": versions,
            # Why a guide dropped an objective, for the app's guide comparison.
            "retiredNotes": {
                o.id: o.retired_note
                for u in exam.units.values()
                for o in u.objectives
                if o.retired_note
            },
        })
    return exams, all_objectives


def collect_questions(all_objectives: dict[str, dict]) -> list[dict]:
    questions = []
    for path in sorted(QUESTIONS_DIR.rglob("*.yaml")):
        doc = yaml.safe_load(path.read_text())
        for q in doc["questions"]:
            primary = q["objective_ids"][0]
            meta = all_objectives.get(primary)
            if not meta:
                raise SystemExit(f"{q['id']} references unknown objective {primary}")
            questions.append({
                "id": q["id"],
                "exam": meta["exam"],
                "section": meta["section"],
                "objectives": q["objective_ids"],
                "stem": q["stem"],
                "code": q.get("code"),
                "options": q["options"],
                "correct": q["correct"],
                "explanation": q["explanation"],
                "why": {
                    **q.get("distractor_rationale", {}),
                    **{f"N{i}": n["why"] for i, n in enumerate(q.get("near_misses", []), 1)},
                },
                "near": {f"N{i}": n["text"] for i, n in enumerate(q.get("near_misses", []), 1)},
                "optionStyle": q.get("option_style", "text"),
                "codeLanguage": q.get("code_language"),
                "difficulty": q.get("difficulty", "application"),
                "provenance": q["provenance"],
                "tags": q.get("tags", []),
                "variant_of": q.get("variant_of"),
            })

    # A family is a question plus its variants. Test mode draws one member per
    # family, so a variant can never sit next to its source in the same test.
    by_id = {q["id"]: q for q in questions}
    for q in questions:
        root = q
        hops = 0
        while root.get("variant_of"):
            parent = by_id.get(root["variant_of"])
            if parent is None:
                raise SystemExit(f"{q['id']} is a variant of unknown question {root['variant_of']}")
            root = parent
            hops += 1
            if hops > 10:
                raise SystemExit(f"{q['id']}: variant_of chain does not terminate")
        q["family"] = root["id"]
    return questions


def section_from_stem(stem: str) -> str | None:
    m = re.fullmatch(r"(ASSOC|PRO)-S\d+", stem)
    return m.group(0) if m else None


# A passage of a note that belongs to some guide versions only:
#   <!-- guide: to=2026-10-09 -->  ...  <!-- /guide -->
# from= and to= mean what they mean on an objective row (to is exclusive). The
# markers are HTML comments, so a renderer that ignores them shows every
# passage; the app picks the ones for the guide version a learner selected.
GUIDE_FENCE_RE = re.compile(r"<!--\s*(/?)guide\b(.*?)-->")
FENCE_ATTR_RE = re.compile(r"(from|to)=(\d{4}-\d{2}-\d{2})")


def check_fences(markdown: str, where: str, versions: list[str]) -> None:
    """Fences must pair up, not nest, and name only tracked guide versions."""
    open_at: int | None = None
    for m in GUIDE_FENCE_RE.finditer(markdown):
        line = markdown.count("\n", 0, m.start()) + 1
        if m.group(1):
            if open_at is None:
                raise SystemExit(f"{where}:{line}: <!-- /guide --> without an opening fence")
            open_at = None
            continue
        if open_at is not None:
            raise SystemExit(f"{where}:{line}: guide fence opened inside the one from line {open_at}")
        attrs = dict(FENCE_ATTR_RE.findall(m.group(2)))
        leftover = FENCE_ATTR_RE.sub("", m.group(2)).strip(" :")
        if not attrs or leftover:
            raise SystemExit(
                f"{where}:{line}: write <!-- guide: from=YYYY-MM-DD to=YYYY-MM-DD --> "
                f"(either or both), got {m.group(0)!r}"
            )
        for key, value in attrs.items():
            if value not in versions:
                raise SystemExit(f"{where}:{line}: {key}={value} is not a guide version ({versions})")
        if "from" in attrs and "to" in attrs and attrs["to"] <= attrs["from"]:
            raise SystemExit(f"{where}:{line}: fence ends before it starts")
        open_at = line
    if open_at is not None:
        raise SystemExit(f"{where}:{open_at}: guide fence is never closed")


def filter_guide(markdown: str, guide: str) -> str:
    """The note as one guide version reads it: fenced passages outside that
    version removed (markers included). Mirrors markdownForGuide in
    app/shared/guides.ts - keep the two in step."""
    out: list[str] = []
    pos = 0
    keep = True
    for m in GUIDE_FENCE_RE.finditer(markdown):
        if keep:
            out.append(markdown[pos:m.start()])
        if m.group(1):
            keep = True
        else:
            attrs = dict(FENCE_ATTR_RE.findall(m.group(2)))
            keep = attrs.get("from", guide) <= guide and ("to" not in attrs or guide < attrs["to"])
        pos = m.end()
    if keep:
        out.append(markdown[pos:])
    return "".join(out)


def tocs_by_guide(markdown: str, versions: list[str], prefix: str = "") -> dict[str, list[dict]] | None:
    """Per-guide tables of contents, only for a note that has fences: hiding a
    passage changes which headings exist and how duplicate anchors number."""
    if not GUIDE_FENCE_RE.search(markdown):
        return None
    return {v: toc_for(filter_guide(markdown, v), prefix=prefix) for v in versions}


def collect_notes(exams: list[dict]) -> dict[str, dict]:
    """Section notes keyed by section id, with sub-pages from S<n>/ folders."""
    known = {s["id"]: (e["id"], s) for e in exams for s in e["sections"]}
    versions = {e["id"]: [v["guide"] for v in e["versions"]] for e in exams}
    notes: dict[str, dict] = {}

    for path in sorted(LESSONS_DIR.rglob("*.md")):
        rel = path.relative_to(LESSONS_DIR)
        parts = rel.parts  # e.g. ("associate", "ASSOC-S3.md") or ("associate", "S2", "x.md")
        if len(parts) < 2:
            continue
        exam_id = parts[0]
        prefix = EXAM_DIR.get(exam_id)
        if not prefix:
            raise SystemExit(f"{rel}: lessons must live under associate/ or professional/")

        if len(parts) == 2:
            sid = section_from_stem(path.stem)
            if sid is None or sid not in known:
                raise SystemExit(f"{rel}: file name must be a section id like {prefix}-S3.md")
            markdown = path.read_text()
            check_fences(markdown, f"content/lessons/{rel}", versions[exam_id])
            _, section = known[sid]
            notes.setdefault(sid, _empty_note(sid, exam_id, section))
            notes[sid]["markdown"] = markdown
            notes[sid]["toc"] = toc_for(markdown)
            by_guide = tocs_by_guide(markdown, versions[exam_id])
            if by_guide:
                notes[sid]["tocByGuide"] = by_guide
            first = next((ln for ln in markdown.splitlines() if ln.startswith("# ")), None)
            if first:
                title = heading_text(first[2:])
                notes[sid]["title"] = re.sub(r"\s+—\s+\d+%$", "", title)
            continue

        if len(parts) == 3:
            sid = f"{prefix}-{parts[1]}"
            if sid not in known:
                raise SystemExit(f"{rel}: folder {parts[1]} is not a section of the {exam_id} exam")
            markdown = path.read_text()
            check_fences(markdown, f"content/lessons/{rel}", versions[exam_id])
            _, section = known[sid]
            notes.setdefault(sid, _empty_note(sid, exam_id, section))
            slug = path.stem
            first = next((ln for ln in markdown.splitlines() if ln.startswith("# ")), None)
            objectives_line = next(
                (ln for ln in markdown.splitlines() if ln.startswith("**Objectives:**")), ""
            )
            notes[sid]["subpages"].append({
                "slug": slug,
                "title": heading_text(first[2:]) if first else slug,
                "objective_ids": OBJECTIVE_RE.findall(objectives_line),
                "markdown": markdown,
                "toc": toc_for(markdown, prefix=f"{slug}--"),
                **(
                    {"tocByGuide": by_guide}
                    if (by_guide := tocs_by_guide(markdown, versions[exam_id], prefix=f"{slug}--"))
                    else {}
                ),
            })
            continue

        raise SystemExit(f"{rel}: lessons nest at most one folder deep")

    # A section with only sub-pages and no main note is a content error: the
    # page would have nothing to put the sub-page under.
    for sid, note in notes.items():
        if note["markdown"] is None:
            raise SystemExit(f"{sid} has sub-pages but no {sid}.md")
    return dict(sorted(notes.items()))


def _empty_note(sid: str, exam_id: str, section: dict) -> dict:
    return {
        "section_id": sid,
        "exam": exam_id,
        "title": section["title"],
        "weight": section["weight"],
        "markdown": None,
        "toc": [],
        "subpages": [],
    }


def notebook_title(path: Path) -> str:
    """The notebook's H1, minus the objective list that usually trails it."""
    for line in path.read_text().splitlines():
        if line.startswith("# MAGIC # "):
            title = heading_text(line[len("# MAGIC # "):])
            if " — " in title:
                head, tail = title.split(" — ", 1)
                if OBJECTIVE_RE.search(tail):
                    title = head
            if " · " in title:
                # "PRO-S4 · Delta Sharing" -> "Delta Sharing"
                head, tail = title.split(" · ", 1)
                if re.fullmatch(r"(ASSOC|PRO)-S\d+", head.strip()):
                    title = tail
            title = OBJECTIVE_RE.sub("", title)
            return title.strip(" ,—-·")
    return path.stem


def extra_assignment_ids(section_id: str | None = None) -> list[str]:
    """Ids of the optional extra assignments, e.g. ASSOC-S2-AUTO-LOADER, sorted."""
    root = NOTEBOOKS_DIR / "assignments"
    out = []
    for p in sorted(root.iterdir()) if root.exists() else []:
        m = EXTRA_ASSIGNMENT_RE.fullmatch(p.name)
        if p.is_dir() and m and (section_id is None or m.group(1) == section_id):
            out.append(p.name)
    return out


def readme_title(readme: Path) -> str | None:
    """"Assignment — `ASSOC-S2-AUTO-LOADER` Five sources…" -> "Five sources…"."""
    for line in readme.read_text().splitlines():
        if line.startswith("# "):
            return re.sub(r"^Assignment\s+—\s+\S+\s+", "", heading_text(line[2:]))
    return None


def grade_jobs() -> dict[str, str]:
    """Assignment id (a section, or an extra) -> bundle job key that grades it."""
    jobs: dict[str, str] = {}
    for path in sorted(BUNDLE_RESOURCES.glob("*.yml")):
        doc = yaml.safe_load(path.read_text()) or {}
        for key, job in (doc.get("resources", {}).get("jobs", {}) or {}).items():
            for task in job.get("tasks", []) or []:
                nb = (task.get("notebook_task") or {}).get("notebook_path", "")
                m = re.search(r"grading/((?:ASSOC|PRO)-S\d+(?:-[A-Z0-9]+)*)/grade\.py$", nb)
                if m and key.startswith("grade"):
                    jobs[m.group(1)] = key
    return jobs


def generate_jobs() -> dict[str, str]:
    """Section id -> bundle job key that generates its teach/assess datasets."""
    jobs: dict[str, str] = {}
    for path in sorted(BUNDLE_RESOURCES.glob("*.yml")):
        doc = yaml.safe_load(path.read_text()) or {}
        for key, job in (doc.get("resources", {}).get("jobs", {}) or {}).items():
            for task in job.get("tasks", []) or []:
                nb = (task.get("notebook_task") or {}).get("notebook_path", "")
                m = re.search(r"datasets/generate_((?:ASSOC|PRO)-S\d+)\.py$", nb)
                if m and key.startswith("generate"):
                    jobs[m.group(1)] = key
    return jobs


def unit_resources(sid: str) -> dict:
    path = REPO_ROOT / "grading" / sid / "resources.json"
    doc = json.loads(path.read_text()) if path.exists() else {}
    return {g: doc.get(g, []) for g in ("setup", "lesson", "assignment")}


def collect_notebooks(exams: list[dict]) -> dict[str, dict]:
    grade = grade_jobs()
    generate = generate_jobs()
    out: dict[str, dict] = {}
    for exam in exams:
        for s in exam["sections"]:
            sid = s["id"]
            number = sid.split("-S")[1]
            lesson_dir = NOTEBOOKS_DIR / "lessons" / exam["id"] / f"S{number}"
            lessons = []
            if lesson_dir.exists():
                for nb in sorted(lesson_dir.glob("*.py")):
                    lessons.append({
                        "path": str(nb.relative_to(REPO_ROOT).with_suffix("")),
                        "title": notebook_title(nb),
                        "optional": bool(OPTIONAL_LESSON_RE.search(nb.stem)),
                    })
            assignment_dir = NOTEBOOKS_DIR / "assignments" / sid
            readme = assignment_dir / "README.md"
            starter = assignment_dir / "assignment.py"
            out[sid] = {
                "lessons": lessons,
                "assignment": {
                    "readme": str(readme.relative_to(REPO_ROOT)) if readme.exists() else None,
                    "notebook": str(starter.relative_to(REPO_ROOT).with_suffix("")) if starter.exists() else None,
                    "grade_job": grade.get(sid),
                },
                "extras": [extra_assignment(xid, lessons, grade) for xid in extra_assignment_ids(sid)],
                # The job the unit page's "Set up unit resources" runs, and what the
                # unit creates (grading/<SECTION>/resources.json): the page checks
                # each against Unity Catalog and the cleanup_unit job removes them.
                "datasets": {"job": generate.get(sid)},
                "resources": unit_resources(sid),
            }
    return out


def extra_assignment(xid: str, lessons: list[dict], grade: dict[str, str]) -> dict:
    folder = NOTEBOOKS_DIR / "assignments" / xid
    readme, starter = folder / "README.md", folder / "assignment.py"
    if not readme.exists() or not starter.exists():
        raise SystemExit(f"notebooks/assignments/{xid}: an extra assignment needs README.md and assignment.py")
    if xid not in grade:
        raise SystemExit(f"{xid}: no grade job runs grading/{xid}/grade.py")
    return {
        "id": xid,
        "title": readme_title(readme) or xid,
        "readme": str(readme.relative_to(REPO_ROOT)),
        "notebook": str(starter.relative_to(REPO_ROOT).with_suffix("")),
        "grade_job": grade[xid],
        # Every lesson of the section, the optional ones too: an extra goes
        # deeper than the section, so it waits for the deep dive.
        "gate": [lesson["path"] for lesson in lessons],
    }


def collect_starters(exams: list[dict]) -> dict[str, list[dict]]:
    """Learner starter notebooks, embedded so the app can give each learner a copy.

    Every `.py` in an assignment folder is a starter (assignment.py, plus e.g.
    ASSOC-S5's publish_summary.py). The README is the task and stays a link.
    Extra assignments are keyed by their own id, after their section's.
    """
    out: dict[str, list[dict]] = {}
    for exam in exams:
        for s in exam["sections"]:
            for aid in [s["id"], *extra_assignment_ids(s["id"])]:
                folder = NOTEBOOKS_DIR / "assignments" / aid
                starters = []
                if folder.exists():
                    for nb in sorted(folder.glob("*.py")):
                        starters.append({"name": nb.stem, "source": nb.read_text()})
                out[aid] = starters
    return out


def collect_visuals(notes: dict[str, dict]) -> dict[str, str]:
    """Interactive diagrams from content/visuals/, keyed by name.

    Each is one self-contained HTML file. Notes embed one with
    `![caption](visual:<name>)`; a reference to a visual that does not exist
    fails the build.
    """
    visuals: dict[str, str] = {}
    if VISUALS_DIR.exists():
        for path in sorted(VISUALS_DIR.iterdir()):
            if path.name.startswith(".") or path.name.lower() == "readme.md":
                continue
            rel = f"content/visuals/{path.name}"
            if path.suffix != ".html" or not VISUAL_NAME_RE.fullmatch(path.stem):
                raise SystemExit(f"{rel}: visuals are lowercase-kebab-case .html files")
            html = path.read_text()
            if len(html.encode()) > VISUAL_MAX_BYTES:
                raise SystemExit(f"{rel}: larger than {VISUAL_MAX_BYTES:,} bytes")
            m = EXTERNAL_RE.search(html)
            if m:
                raise SystemExit(f"{rel}: must be self-contained, found {m.group(0)!r}")
            visuals[path.stem] = html

    for sid, note in notes.items():
        pages = [note["markdown"] or ""] + [sp["markdown"] for sp in note["subpages"]]
        for name in (n for md in pages for n in VISUAL_REF_RE.findall(md)):
            if name not in visuals:
                raise SystemExit(f"{sid} embeds visual:{name}, but content/visuals/{name}.html does not exist")
    return visuals


def collect() -> dict[str, object]:
    exams, all_objectives = collect_exams()
    questions = collect_questions(all_objectives)
    notes = collect_notes(exams)
    notebooks = collect_notebooks(exams)
    starters = collect_starters(exams)
    visuals = collect_visuals(notes)

    # A question belongs to every guide version in which one of its objectives
    # is live; a version's tests and practice draw only from its own questions.
    live = {
        (e["id"], v["guide"]): {o["id"] for s in v["sections"] for o in s["objectives"]}
        for e in exams
        for v in e["versions"]
    }
    for q in questions:
        q["guides"] = [
            v["guide"]
            for e in exams if e["id"] == q["exam"]
            for v in e["versions"]
            if live[(e["id"], v["guide"])] & set(q["objectives"])
        ]

    def family_count(exam_id: str, guide: str) -> int:
        return len({q["family"] for q in questions if q["exam"] == exam_id and guide in q["guides"]})

    # families_per_exam is the latest guide's count: the timed-test gate a new
    # learner meets. families_per_guide has every version's.
    families = {e["id"]: family_count(e["id"], e["guide"]) for e in exams}
    families_per_guide = {
        e["id"]: {v["guide"]: family_count(e["id"], v["guide"]) for v in e["versions"]}
        for e in exams
    }

    digest = hashlib.sha256()
    digest.update(json.dumps([exams, questions, notes, notebooks, starters, visuals], sort_keys=True).encode())
    meta = {
        "content_version": digest.hexdigest()[:12],
        "question_count": len(questions),
        "families_per_exam": families,
        "families_per_guide": families_per_guide,
        "notes_count": len(notes),
    }
    return {
        "exams.json": exams,
        "questions.json": questions,
        "notes.json": notes,
        "notebooks.json": notebooks,
        "starters.json": starters,
        "visuals.json": visuals,
        "meta.json": meta,
    }


# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------


def render_file(data: object) -> str:
    return json.dumps(data, ensure_ascii=False, indent=1, sort_keys=False) + "\n"


def write(bundle: dict[str, object], out_dir: Path = OUT_DIR) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    for name in OUTPUTS:
        (out_dir / name).write_text(render_file(bundle[name]))


def check(bundle: dict[str, object], out_dir: Path = OUT_DIR) -> list[str]:
    stale = []
    for name in OUTPUTS:
        target = out_dir / name
        if not target.exists() or target.read_text() != render_file(bundle[name]):
            stale.append(name)
    return stale


def stats(bundle: dict[str, object]) -> None:
    questions = bundle["questions.json"]
    notes = bundle["notes.json"]
    by_obj: dict[str, int] = {}
    for q in questions:
        for oid in q["objectives"]:
            by_obj[oid] = by_obj.get(oid, 0) + 1

    print(f"{len(questions)} questions, {len(notes)} section notes\n")
    for exam in bundle["exams.json"]:
        total_obj = sum(len(s["objectives"]) for s in exam["sections"])
        covered = sum(1 for s in exam["sections"] for o in s["objectives"] if by_obj.get(o["id"]))
        fam = bundle["meta.json"]["families_per_exam"][exam["id"]]
        gate = "test mode ON" if fam >= exam["items"] else f"test mode needs {exam['items']}"
        print(f"{exam['short']}: {fam} families | {covered}/{total_obj} objectives covered | {gate}")
        for s in exam["sections"]:
            n = sum(1 for q in questions if q["section"] == s["id"])
            have = sum(1 for o in s["objectives"] if by_obj.get(o["id"]))
            note = "notes" if s["id"] in notes else "-----"
            bar = "#" * min(20, n)
            print(f"  {s['id']:9} {s['weight']:>3}%  {n:>3}q  obj {have}/{len(s['objectives'])}  {note}  {bar}")
        print()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="fail if the JSON on disk is stale")
    ap.add_argument("--stats", action="store_true", help="print coverage and exit")
    args = ap.parse_args()

    bundle = collect()

    if args.stats:
        stats(bundle)
        return 0

    if args.check:
        stale = check(bundle)
        if stale:
            print(
                f"stale app content: {', '.join(stale)} - run: python3 tools/build_app_content.py",
                file=sys.stderr,
            )
            return 1
        print(f"app content is current ({OUT_DIR.relative_to(REPO_ROOT)})")
        return 0

    write(bundle)
    meta = bundle["meta.json"]
    print(
        f"wrote {OUT_DIR.relative_to(REPO_ROOT)}/  "
        f"({meta['question_count']} questions, {meta['notes_count']} notes, "
        f"version {meta['content_version']})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
