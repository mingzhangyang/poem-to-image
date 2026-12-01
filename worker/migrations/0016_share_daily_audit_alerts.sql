-- Retain aggregate daily audit reasons across failed alert deliveries.
ALTER TABLE share_budget_days ADD COLUMN audit_stale_cleanup INTEGER NOT NULL DEFAULT 0 CHECK (audit_stale_cleanup IN (0, 1));
ALTER TABLE share_budget_days ADD COLUMN audit_ledger_mismatch INTEGER NOT NULL DEFAULT 0 CHECK (audit_ledger_mismatch IN (0, 1));
