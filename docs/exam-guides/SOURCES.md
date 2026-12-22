# Exam Guide Sources

Every objective in this repository traces back to an official Databricks exam
guide. This file records exactly which versions were used, where they came from,
and how to check for a newer one.

> Databricks updates these guides whenever the live exam changes. **Re-verify
> before relying on the objective maps for a scheduled exam sitting.**

## Guide versions tracked

The repo keeps every guide version it has tracked, not only the latest: the
objective maps hold each version (`guide_versions` in
`content/objectives/*.yaml`), and the study app lets a learner pick one. Newest
first:

| Exam | Guide version | Retrieved | Scored items | Weightings from |
| --- | --- | --- | --- | --- |
| Professional | **October 9, 2026** (current) | 2026-10-27 | 60 | the guide PDF |
| Professional | July 3, 2026 | 2026-09-09 | 59 | the certification page |
| Associate | **May 4, 2026** (current) | 2026-09-09 | 45 | the guide PDF |

### Data Engineer Professional - October 9, 2026

| Field | Value |
| --- | --- |
| Guide PDF | <https://www.databricks.com/sites/default/files/2026-10/Databricks-Certified-Data-Engineer-Professional-Exam-Guide-9-Oct-2026.pdf> |
| Certification page | <https://www.databricks.com/learn/certification/data-engineer-professional> |
| Scored items | 60 multiple-choice |
| Time limit | 120 minutes |
| Registration fee | USD 200 (plus local tax) |
| Delivery | Online proctored or test center |
| Test aids | None allowed |
| Prerequisite | None required; related training and ~1 year hands-on experience recommended |
| Validity | 2 years |

Nine sections instead of ten: *Data Sharing and Federation* is folded into
*Data Ingestion & Acquisition*, and *Data Transformation, Cleansing, and Quality*
is renamed *Data Manipulation*. The repo keeps its ten stable units (PRO-S1 to
PRO-S10) and maps both PRO-S2 and PRO-S4 to guide section 2. The objective-level
changes are listed at the end of
[professional-objectives.md](professional-objectives.md).

This guide's PDF embeds a font that remaps letters, so text extracted from it
reads garbled (`DaSa` for `Data`). The objective text in the YAML was decoded
from it and checked against the guide's sample questions, which quote their
objectives in plain text.

### Data Engineer Professional - July 3, 2026

| Field | Value |
| --- | --- |
| Guide PDF | <https://www.databricks.com/sites/default/files/2026-07/databricks-certified-data-engineer-professional-exam-guide-july-3-2026.pdf> |
| Scored items | 59 multiple-choice |
| Time limit | 120 minutes |
| Test aids | None provided, including API documentation |

Its PDF lists the ten sections *without* percentages. The weightings recorded
for this version come from the Databricks certification web page at the time,
marked `weighting_source: certification_page`.

### Data Engineer Associate - May 4, 2026

| Field | Value |
| --- | --- |
| Guide PDF | <https://www.databricks.com/sites/default/files/2026-05/databricks-certified-data-engineer-associate-exam-guide-may-2026-000.pdf> |
| Certification page | <https://www.databricks.com/learn/certification/data-engineer-associate> |
| Scored items | 45 multiple-choice |
| Time limit | 90 minutes |
| Registration fee | USD 200 (plus local tax) |
| Delivery | Online proctored or test center |
| Test aids | None allowed |
| Prerequisite | None required; course attendance and ~6 months hands-on Databricks experience recommended |
| Validity | 2 years |

## How to refresh

1. Open the certification page for the exam. The current guide PDF is linked
   there; the filename encodes the version date.
2. Compare that date against the table above.
3. If it changed, download the PDF and extract its text:
   ```bash
   python3 -m venv .venv && .venv/bin/pip install pypdf
   .venv/bin/python -c "
   from pypdf import PdfReader
   print('\n'.join(p.extract_text() for p in PdfReader('guide.pdf').pages))
   "
   ```
   (macOS ships no PDF text extractor; `pypdf` in a throwaway venv is the
   lowest-friction option.) If the text comes out garbled, the PDF's font
   remaps letters; check each objective against the guide's sample questions.
4. Diff the outline against `content/objectives/*.yaml` and add the new guide as
   a version - [docs/authoring-guide.md](../authoring-guide.md), "When the exam
   guide changes", has the steps. Never edit the older version away: learners
   who sat it can still study it. Then add the version to the table above.

## Copyright note

The objective text in this repo is quoted from the Databricks exam guides for
study purposes and is attributed above. The official sample questions carried in
`content/questions/*/official-samples*.yaml` are the sample questions Databricks
publishes in those same guides. Do not add real exam content — Databricks
certification has an NDA, and braindump material would make this repo
unshareable.
