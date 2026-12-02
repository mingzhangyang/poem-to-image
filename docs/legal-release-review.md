# R3-E2-A legal content review

**Status: proposed revision, not owner-approved or formally effective.**
Revision prepared 2026-12-02 (UTC). The previous deployed privacy notice
must remain available until an authorized replacement is approved. Git
history at 993bbe754efdd37d419c1bed3fe2522a38213d2b preserves the previous
copy and its historical October 28, 2026 date; that date is not the
effective date of this revision. This PR does not authorize deployment.

## Implemented content and sources

- Privacy: current account and template records, explicit editable cloud
  save, rolling history, retained content after expiry, tombstones and
  eventual cleanup; see [private cloud projects](private-cloud-projects.md).
- Public sharing: flattened image/metadata, chosen expiry, revocation key,
  Gallery immediate eligible opt-in and post-publication moderation,
  reports and caches; see [shareable artwork links](shareable-artwork-links.md).
- Payment/AI: one-time Stripe purchase, ledger-backed Creator term, AI
  request records and provider requests, E1-C signed risk observations;
  see [pricing](pricing.md) and [operations runbook](operations-runbook.md).
- Account deletion: contact support for a verified request, back up works and
  anonymous revocation keys first. No claim that deleting the Clerk profile
  deletes D1/R2 data. E2-B must independently verify Clerk configuration and
  implement the coordinated deletion workflow before promises are made.
- Retention: distinguish 90-day report/budget aggregate cleanup from logs,
  unresolved risk records, financial/audit records and physical cleanup.
  No invented deletion SLA, backup schedule or provider retention.

## Decisions requiring explicit owner approval before adoption

1. Confirm operating legal entity, contact details/jurisdiction, governing
   law and consumer disclosures appropriate for offered markets, and any
   mandatory privacy/legal rights or notice requirements. Obtain qualified
   legal review where needed; translations are proposed copy, not certified.
2. Approve refund/dispute policy, credit expiry/transfer/cash-value policy
   and whether any later financial adjustments are permitted. This PR
   makes no new refund promise, exclusion or automatic revocation rule.
3. Confirm actual Clerk account-deletion behavior, D1/R2 deletion and audit
   retention, backup and disaster recovery (E2-B/C), provider data
   processing/retention, Worker log configuration, contact and rights
   request handling. Do not claim an automated process or deletion SLA
   before implementing and testing it.
4. Review every locale, choose an actual formal effective date separately
   from the revision date, then authorize a release/change that updates
   LEGAL_EFFECTIVE_DATE, any reviewed copy and the Terms raw HTML robots
   setting and sitemap if indexing is desired. If main is auto-deployed,
   do not merge an unapproved replacement into that deployment path.
5. Verify public accessibility with no authentication, desktop/mobile
   layout, language selection, protected-draft navigation, links, and
   the actual production version/date after authorized deployment.
   Keep previous approved notices and release evidence in restricted
   operational records. Do not introduce clickwrap or retroactive consent
   or claim that viewing the draft accepts a contract.

The two public routes are lazy and require neither Clerk nor account API
requests. Existing pricing and editor workflows are unchanged except for
navigation links. The draft Terms route is noindex until adoption; Privacy
remains discoverable at its existing URL. The raw built route shells identify
the correct page before the client loads. The draft is clearly labeled in
all eight languages. No production deployment, financial operation, or
account deletion is authorized by E2-A.

E2-B1 establishes verified closure intake and a durable account freeze,
not a completed deletion workflow. Do not change the proposed privacy
notice to imply coordinated deletion is available until B2 and staging
verification are complete.
