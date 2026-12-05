-- 033_campaign_schedule_pause.sql: Track whether a campaign was auto-paused by its schedule/operating hours
ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS paused_by_schedule BOOLEAN NOT NULL DEFAULT FALSE;
