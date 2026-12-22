# Professional study roadmap

A study order for the **Databricks Certified Data Engineer Professional** exam
(60 items, 120 minutes, guide version 2026-10-09).

Full objective list, and what changed from the July 2026 guide:
[professional-objectives.md](../exam-guides/professional-objectives.md).

> **Prepared for the July 2026 exam?** The study app keeps that guide too. Pick
> it in the header's *Exam guide* switch to see the exam as you sat it, or open
> *What changed* to compare the two.

---

## Before you start

The Professional exam assumes the Associate material. It isn't a formal
prerequisite, but the objectives don't re-teach Delta, Unity Catalog or the
medallion architecture — they build on them. Databricks recommends roughly **a
year of hands-on data engineering** on the platform.

If the Associate content feels shaky, do that first. This exam is harder in kind,
not just in degree: it asks you to *diagnose* and *choose between trade-offs*
rather than recall.

---

## Where the marks are

| Section | Weight | Roughly this many of 60 |
| --- | --- | --- |
| 1 · Developing Code for Data Processing (Python + SQL) | **23%** | ~14 |
| 5 · Cost & Performance Optimization | **15%** | ~9 |
| 2 · Data Ingestion & Acquisition | 12% | ~7 |
| 3 · Data Manipulation | 12% | ~7 |
| 4 · Monitoring and Alerting | 10% | ~6 |
| 8 · Debugging and Deploying | 10% | ~6 |
| 6 · Ensuring Data Security and Compliance | 8% | ~5 |
| 7 · Data Governance | 5% | ~3 |
| 9 · Data Modeling | 5% | ~3 |

Section 1 alone is **almost a quarter of the exam**. Start there and give it the
most time. Since the October 2026 guide, Ingestion includes what used to be its
own Sharing and Federation section; the app shows it as two parts, S2a and S2b.

---

## Suggested order

### 1. Code, pipelines and testing (Section 1, 23%)

The centre of gravity. Modular Python structured for bundles, dependency
troubleshooting on serverless, pipelines and bundles, Pandas, Python and SQL UDFs
(including Unity Catalog functions), Lakeflow Pipelines with Auto Loader, AUTO CDC
with SCD Type 1 and 2, control-flow in Lakeflow Jobs, serverless compute settings,
and **testing with `assertDataFrameEqual` / `assertSchemaEqual` /
`DataFrame.transform`**.

Three things reliably show up:

- **Streaming tables vs materialized views** — choose for a latency, cost and
  refresh requirement.
- **Structured Streaming vs Declarative Pipelines** — when each is the right tool.
- **Stateful streaming** — watermarks, output modes, `foreachBatch` and
  checkpoints, and how they give exactly-once recovery.

> The grading harness in this repo is built from exactly the testing APIs
> `PRO-S1-O11` examines. Read `grading/*/tests/` — it's a worked
> example of a testable objective.

### 2. Ingestion and manipulation (Sections 2 + 3, 24%)

Formats (Delta, Parquet, JSON, Iceberg, CSV, binary) from message buses (Kafka,
Kinesis, Pub/Sub) and cloud storage; incremental CDC into Delta or Iceberg; CDC
from relational databases with Lakeflow Connect. Then OpenSharing, Clean Rooms
and Lakehouse Federation. Then window functions and advanced joins, **VARIANT**
for semi-structured data, AI functions such as `ai_query`, and expectations that
quarantine, drop or fail bad records.

The quarantine pattern is worth real practice — it recurs, and it's the kind of
thing that's obvious once built and vague if only read about.

> Sharing is hard to fully practise solo — D2D needs a second party. You can
> still create shares and recipients and inspect what's produced.

### 3. Optimization (Section 5, 15%)

The second-biggest section. Managed tables with Predictive Optimization, choosing
between deletion vectors, Liquid Clustering and `CLUSTER BY AUTO`, the Delta
cache, Change Data Feed for incremental downstream work, and reading a query
profile to find bad skipping, join strategies and shuffles.

Know **why Liquid Clustering supersedes partitioning + ZORDER**. It's a genuine
shift in platform guidance and is tested as such.

### 4. Modeling (Section 9, 5%)

Small, and it pairs naturally with optimization: Delta and Iceberg table layouts
(partitioning to grain, clustering to access patterns, compaction), and
dimensional models with materialized views and Unity Catalog metric views.

### 5. Monitoring, alerting and debugging (Sections 4 + 8, 20%)

Together a fifth of the exam. System tables for cost, audit and workloads; the
REST API, CLI and SDK; pipeline event logs; Lakehouse alerts; job status and
performance — then the Spark UI, logs and query profiles for diagnosis,
**job repair with parameter overrides**, and deploying via bundles and Git
folders.

> Some of this is limited on Free Edition — cluster logs don't exist without
> clusters. See the [constraints doc](../free-edition-constraints.md) and the
> [optional classic track](../optional-classic-track.md).

### 6. Security, compliance and governance (Sections 6 + 7, 13%)

Least-privilege ACLs, **ABAC policies with governed tags** for row filters and
column masks at scale, and **anonymization vs pseudonymization** — hashing,
tokenization, suppression, generalization. Then PII detection and masking
pipelines, GDPR-style erasure, tags and comments for discoverability, and UC
permission inheritance.

The distinction between anonymization (irreversible) and pseudonymization
(reversible with a key) is precise, and questions exploit imprecision about it.

---

## Before you book

- Re-check the guide version against [SOURCES.md](../exam-guides/SOURCES.md).
- Take a timed mock at real shape: **60 items, 120 minutes**.
- The exam expects **Python and SQL**, and no test aids — including no API
  documentation. Syntax you'd normally look up needs to be in your head.
- Expect to *diagnose*. Many questions describe a symptom — inconsistent microbatch
  times, a stage reading 5 GB while its peers read 400 MB — and ask what to change.
  Practise reading the evidence, not just recalling features.
