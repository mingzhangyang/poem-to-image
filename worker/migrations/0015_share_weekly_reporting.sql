-- Aggregate reporting only: no user identifiers, artwork contents or R2 changes.
ALTER TABLE share_budget_days ADD COLUMN outcome_samples INTEGER NOT NULL DEFAULT 0;
ALTER TABLE share_budget_days ADD COLUMN outcome_server_errors INTEGER NOT NULL DEFAULT 0;
ALTER TABLE share_budget_days ADD COLUMN outcome_quota_rejections INTEGER NOT NULL DEFAULT 0;
ALTER TABLE share_budget_days ADD COLUMN outcome_rate_limits INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS share_weekly_reports (
  week_start TEXT PRIMARY KEY,
  sent_at TEXT,
  lease_until TEXT,
  lease_token TEXT
);
