<!-- GENERATED FILE - do not edit by hand.
     Source: content/objectives/professional.yaml
     Regenerate: python3 tools/render_objectives.py -->

# Databricks Certified Data Engineer Professional

Official exam guide version **2026-10-09**, retrieved 2026-10-27.
See [SOURCES.md](SOURCES.md) for the guide URL and the full exam facts.

**60 scored multiple-choice items · 120 minutes.**

## Section weightings

| # | Section | Weighting | Objectives |
| --- | --- | --- | --- |
| 1 | Developing Code for Data Processing using Python and SQL | 23% | 12 |
| 2 | Data Ingestion & Acquisition | 12% | 5 |
| 3 | Data Manipulation | 12% | 4 |
| 4 | Monitoring and Alerting | 10% | 5 |
| 5 | Cost & Performance Optimization | 15% | 6 |
| 6 | Ensuring Data Security and Compliance | 8% | 5 |
| 7 | Data Governance | 5% | 2 |
| 8 | Debugging and Deploying | 10% | 4 |
| 9 | Data Modeling | 5% | 2 |
| | **Total** | **100%** | **45** |

## Objectives

### Section 1: Developing Code for Data Processing using Python and SQL (23%)

Guide groups these objectives under:
- Using Python and Tools for development
- Building and Testing an ETL pipeline with Lakeflow Spark Declarative Pipelines, SQL, and Apache Spark on the Databricks Platform

- **`PRO-S1-O1`** — Implement scalable Python project structures for Declarative Automation Bundles (formerly Databricks Asset Bundles / DABs) to support modular development and CI/CD integration.
- **`PRO-S1-O2`** — Apply troubleshooting techniques to dependency conflicts and installation failures for external libraries (PyPI, local wheels, source archives) across serverless, pipeline, and bundle-deployed environments.
  - _Partly hands-on on Free Edition · optional classic-compute lab_
  - Notebook-scoped %pip and serverless environments cover most of this. Cluster-scoped libraries and init scripts - and the conflicts they cause - need classic compute.
- **`PRO-S1-O3`** — Develop User-Defined Functions (UDFs) using Pandas, Python, and SQL, including Unity Catalog functions for the given constraints.
- **`PRO-S1-O4`** — Create production-ready data pipelines for streaming data using Lakeflow Pipelines and Auto Loader.
- **`PRO-S1-O5`** — Create and automate ETL workloads using Lakeflow Jobs via the UI, API, and CLI.
- **`PRO-S1-O6`** — Choose between a streaming table and a materialized view for a given latency, cost, and refresh requirement.
- **`PRO-S1-O7`** — Implement CDC pipelines using AUTO CDC APIs (formerly APPLY CHANGES) in Lakeflow Pipelines, including SCD Type 1 and Type 2 via stored_as_scd_type.
- **`PRO-S1-O8`** — Choose between Spark Structured Streaming and Apache Spark Declarative Pipelines for scalable ETL given operational constraints.
- **`PRO-S1-O9`** — Create Lakeflow Jobs that use control-flow operators such as If/Else conditions and For Each loops.
- **`PRO-S1-O10`** — Choose appropriate compute and configuration for environments and dependencies - including serverless compute (serverless environments, dependency management, performance mode), high-memory notebook tasks, and auto-optimization settings (e.g., disallowing retries).
  - _Partly hands-on on Free Edition · optional classic-compute lab_
  - Retry and environment config is doable on serverless; selecting high-memory compute for a notebook task is not.
- **`PRO-S1-O11`** — Develop unit and integration tests using assertDataFrameEqual, assertSchemaEqual, DataFrame.transform, and testing frameworks to ensure code correctness.
- **`PRO-S1-O12`** — Apply Structured Streaming stateful-processing semantics, including watermarks, output modes, foreachBatch, and checkpoints for fault-tolerant exactly-once state recovery.
  - _lesson and questions in progress_

### Section 2: Data Ingestion & Acquisition (12%)

#### PRO-S2: Data Ingestion & Acquisition

- **`PRO-S2-O1`** — Develop data ingestion pipelines to ingest a variety of data formats, including Delta Lake, Parquet, JSON, Iceberg, CSV, and Binary from diverse sources such as message buses (Kafka, Kinesis, Pub/Sub) and cloud storage.
- **`PRO-S2-O3`** — Configure incremental CDC pipelines using Lakeflow Pipelines with Delta or Iceberg as the target table format.
  - _lesson and questions in progress_
- **`PRO-S2-O4`** — Configure CDC ingestion pipelines from relational database sources, including SQL Server, MySQL, and PostgreSQL, using Lakeflow Connect.
  - _feasibility unverified · lesson and questions in progress_
  - Lakeflow Connect database connectors run an ingestion gateway on classic compute; whether Free Edition can create one is unmeasured.

#### PRO-S4: Data Sharing and Federation

- **`PRO-S4-O1`** — Implement OpenSharing (D2D and Databricks-to-Open) and Clean Rooms for privacy-preserving collaboration.
  - _Partly hands-on on Free Edition · feasibility unverified_
  - Settled by measurement 2026-09-09. The whole provider side is hands-on: CREATE SHARE, ALTER SHARE ADD TABLE/VOLUME with aliases and history options, CREATE RECIPIENT (DATABRICKS auth), GRANT SELECT ON SHARE, SHOW ALL IN SHARE and SHOW GRANTS ON SHARE. Open-protocol (TOKEN) recipients are refused - "External Delta Sharing is not enabled on the metastore", delta_sharing_scope is INTERNAL. The consumer side needs a second metastore: sharing to your own produces no provider, so CREATE CATALOG ... USING SHARE cannot be run. Clean Rooms is new in the October 2026 guide and unmeasured on Free Edition.
- **`PRO-S4-O2`** — Configure Lakehouse Federation with governance across supported source systems, applying UC permissions and connection-level credentials.
  - _Partly hands-on on Free Edition_
  - Settled by measurement 2026-09-09, for the two targets reachable here. All the DDL and governance is hands-on: CREATE CONNECTION, CREATE FOREIGN CATALOG, GRANT USE CONNECTION, grants on the foreign catalog, system.information_schema.connections, and the dependency rule that blocks dropping a connection a foreign catalog uses. None of it validates anything - a connection to a nonexistent host is accepted. The query path fails with FAILED_JDBC.CONNECTION, including for a databricks-type connection pointed at this workspace's own SQL warehouse. A Lakebase Postgres target is untested: the account gets one Lakebase project and it is reserved for the study app.

### Section 3: Data Manipulation (12%)

- **`PRO-S3-O1`** — Apply advanced data transformations, including window functions, joins, and aggregations, using Spark SQL and PySpark to process large datasets.
- **`PRO-S3-O3`** — Develop a model and query semi-structured data using the VARIANT data type and related functions (e.g., parse_json, variant_get).
  - _lesson and questions in progress_
- **`PRO-S3-O4`** — Apply AI functions, including ai_query, to perform model inference within data pipelines for enrichment and classification tasks.
  - _feasibility unverified · lesson and questions in progress_
  - ai_query needs a model serving endpoint; which foundation models Free Edition can call, and at what rate, is unmeasured.
- **`PRO-S3-O2`** — Implement data quality expectations in Lakeflow Pipelines to quarantine, drop, or fail on bad records.

### Section 4: Monitoring and Alerting (10%)

Guide groups these objectives under:
- Monitoring
- Alerting

- **`PRO-S5-O1`** — Use Databricks system tables (billing, compute, access, lakeflow) for cost analysis, auditing, and workload monitoring.
  - Settled by measurement 2026-09-09. Thirteen system schemas are present and readable: access, ai, ai_gateway, alert, billing, compute, information_schema, lakeflow, mlflow, query, serving, storage, tags. system.billing.usage and system.access.audit both return rows, so cost and audit observability are fully hands-on.
- **`PRO-S5-O3`** — Use Databricks REST APIs / CLI and SDK for monitoring and analyzing jobs and pipelines.
- **`PRO-S5-O4`** — Use pipeline event logs to monitor pipeline health and data quality.
- **`PRO-S5-O5`** — Use Databricks Lakehouse alerts to monitor governed business metrics, data quality and anomaly signals, usage and cost, SQL warehouse/query health, audit and security events, AI agent quality, and Lakeflow Job branching.
- **`PRO-S5-O6`** — Use Lakeflow Jobs UI and Jobs API to monitor job status and performance metrics.

### Section 5: Cost & Performance Optimization (15%)

- **`PRO-S6-O1`** — Explain how Unity Catalog managed tables, Predictive Optimization, and Liquid Clustering reduce operational and maintenance overhead for a given workload.
- **`PRO-S6-O2`** — Choose the appropriate Delta optimization technique (deletion vectors, Liquid Clustering, CLUSTER BY AUTO) for a given table access pattern.
- **`PRO-S6-O6`** — Understand how caching (Delta cache) improves query performance for repeated reads of the same data.
  - _feasibility unverified · lesson and questions in progress_
  - Serverless SQL warehouses manage the disk cache themselves; how much of its behaviour is observable on Free Edition is unmeasured.
- **`PRO-S6-O4`** — Apply Change Data Feed (CDF) to expose row-level changes (updates/deletes) for efficient incremental downstream processing.
- **`PRO-S6-O5`** — Use the query profile to identify performance bottlenecks, such as data-skipping inefficiencies, join strategies, and shuffle operations.
- **`PRO-S6-O7`** — Compare Liquid Clustering vs partitioning/ZORDER for a given table size and query pattern.
  - _lesson and questions in progress_

### Section 6: Ensuring Data Security and Compliance (8%)

Guide groups these objectives under:
- Applying Data Security mechanisms
- Ensuring Compliance

- **`PRO-S7-O1`** — Apply least-privilege access control lists (ACLs) to secure Unity Catalog securable objects and workspace resources.
- **`PRO-S7-O2`** — Apply attribute-based access control (ABAC) policies with governed tags to enforce row filters and column masks at scale.
  - _feasibility unverified_
  - ABAC policies with governed tags are new in the October 2026 guide and unmeasured on Free Edition.
- **`PRO-S7-O3`** — Apply anonymization and pseudonymization methods - such as hashing, tokenization, suppression, and generalization - to confidential data (e.g., using column masks and related Unity Catalog features).
- **`PRO-S7-O4`** — Implement a compliant data pipeline that enforces PII detection and masking controls across batch and streaming workloads using Unity Catalog features.
- **`PRO-S7-O5`** — Implement a data purging strategy that satisfies data retention and deletion policies (e.g., GDPR right-to-erasure, GDPR right-to-be-forgotten deletion) using Delta Lake and Unity Catalog features.

### Section 7: Data Governance (5%)

- **`PRO-S8-O1`** — Demonstrate understanding of Unity Catalog tags and comments as mechanisms for adding metadata to securable objects to improve data discoverability.
- **`PRO-S8-O2`** — Demonstrate understanding of the Unity Catalog permission inheritance model as a mechanism for managing access control across catalogs, schemas, and objects.

### Section 8: Debugging and Deploying (10%)

Guide groups these objectives under:
- Debugging and Troubleshooting
- Deploying CI/CD

- **`PRO-S9-O1`** — Identify pertinent diagnostic information using Spark UI, cluster logs, system tables, and query profiles to troubleshoot errors.
  - _Partly hands-on on Free Edition · optional classic-compute lab_
  - Query profiles are available; cluster log delivery is not, since there are no clusters. The classic lab covers root-causing a failure from delivered cluster logs.
- **`PRO-S9-O2`** — Analyze the errors and remediate the failed job runs with job repairs and parameter overrides.
- **`PRO-S9-O4`** — Deploy Databricks resources using Declarative Automation Bundles (formerly Databricks Asset Bundles).
- **`PRO-S9-O5`** — Configure Git-based CI/CD workflows using Databricks Git folders (formerly Repos) to deploy notebooks and code.

### Section 9: Data Modeling (5%)

- **`PRO-S10-O1`** — Design scalable Delta/Iceberg table layouts for large data assets by mapping partitioning to data grain, aligning clustering to relationship access patterns, and maintaining balanced file sizes through compaction.
- **`PRO-S10-O4`** — Design dimensional models for analytical workloads, leveraging Materialized Views for pre-computed aggregation and Unity Catalog Metric Views for governed, reusable metric definitions, to ensure efficient querying and aggregation.

## Changes from earlier guides

Earlier guides stay in the map: the study app can show any of them. Per guide, what it changed from the one before:

### 2026-07-03 → 2026-10-09

**Added** (7)

- `PRO-S1-O12`
- `PRO-S2-O3`
- `PRO-S2-O4`
- `PRO-S3-O3`
- `PRO-S3-O4`
- `PRO-S6-O6`
- `PRO-S6-O7`

**Reworded** (36)

- `PRO-S1-O1`
- `PRO-S1-O2`
- `PRO-S1-O3`
- `PRO-S1-O4`
- `PRO-S1-O5`
- `PRO-S1-O6`
- `PRO-S1-O7`
- `PRO-S1-O8`
- `PRO-S1-O9`
- `PRO-S1-O10`
- `PRO-S1-O11`
- `PRO-S2-O1`
- `PRO-S3-O1`
- `PRO-S3-O2`
- `PRO-S4-O1`
- `PRO-S4-O2`
- `PRO-S5-O1`
- `PRO-S5-O3`
- `PRO-S5-O4`
- `PRO-S5-O5`
- `PRO-S5-O6`
- `PRO-S6-O1`
- `PRO-S6-O2`
- `PRO-S6-O4`
- `PRO-S6-O5`
- `PRO-S7-O1`
- `PRO-S7-O2`
- `PRO-S7-O3`
- `PRO-S7-O4`
- `PRO-S7-O5`
- `PRO-S8-O1`
- `PRO-S8-O2`
- `PRO-S9-O4`
- `PRO-S9-O5`
- `PRO-S10-O1`
- `PRO-S10-O4`

**Dropped** (7)

- `PRO-S2-O2` — The October 2026 guide drops the append-only objective; incremental CDC (PRO-S2-O3) takes its place.
- `PRO-S4-O3` — Folded into PRO-S4-O1: OpenSharing's Databricks-to-Open protocol is how data reaches any platform.
- `PRO-S5-O2` — The October 2026 guide drops Query Profiler / Spark UI monitoring from this section; the query profile stays in PRO-S6-O5 and PRO-S9-O1.
- `PRO-S6-O3` — The October 2026 guide drops data skipping / file pruning as an objective of its own; it lives on in PRO-S6-O5's query profile.
- `PRO-S9-O3` — The October 2026 guide drops this; pipeline event logs are monitored under PRO-S5-O4.
- `PRO-S10-O2` — Folded into PRO-S10-O1 (table layouts) and PRO-S6-O2 (choosing Liquid Clustering).
- `PRO-S10-O3` — Moved to Cost & Performance Optimization as PRO-S6-O7.

## Recommended training (from the guide)

**Instructor-led**

- Advanced Data Engineering with Databricks

**Self-paced**

- Advanced Techniques with Spark Declarative Pipelines
- Databricks Data Privacy
- Databricks Performance Optimization
- Automated Deployment with Declarative Automation Bundles
