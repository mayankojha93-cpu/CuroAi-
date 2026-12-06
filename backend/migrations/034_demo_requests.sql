-- Store landing page "Book a Demo" / contact form submissions
-- Acts as a durable audit log alongside Resend email notifications

CREATE TABLE IF NOT EXISTS demo_requests (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  workflow TEXT,
  source TEXT NOT NULL DEFAULT 'landing_contact',
  email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  email_error TEXT,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_demo_requests_created_at ON demo_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_demo_requests_email ON demo_requests (email);
