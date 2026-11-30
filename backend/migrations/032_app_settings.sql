CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (key, value, updated_at)
VALUES ('tts_provider', 'sarvam', NOW())
ON CONFLICT (key) DO NOTHING;
