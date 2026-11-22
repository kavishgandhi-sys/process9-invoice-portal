
-- Assign one primary PM to each vendor
ALTER TABLE vendor_profiles
ADD COLUMN IF NOT EXISTS assigned_pm_user_id BIGINT
REFERENCES users(id);

-- Store the PM assigned to each invoice
ALTER TABLE invoices
ADD COLUMN IF NOT EXISTS assigned_pm_user_id BIGINT
REFERENCES users(id);

-- Link notifications to individual invoices
ALTER TABLE notifications
ADD COLUMN IF NOT EXISTS related_invoice_id BIGINT
REFERENCES invoices(id);

-- Keep all workflow statuses available
ALTER TABLE invoices
DROP CONSTRAINT IF EXISTS invoices_status_check;

ALTER TABLE invoices
ADD CONSTRAINT invoices_status_check
CHECK (
    status IN (
        'draft',
        'submitted',
        'under_review',
        'correction_required',
        'resubmitted',
        'approved',
        'forwarded_to_accounts',
        'paid'
    )
);

-- PM and Vendor shared comments
CREATE TABLE IF NOT EXISTS invoice_comments (
    id BIGSERIAL PRIMARY KEY,
    invoice_id BIGINT NOT NULL
        REFERENCES invoices(id) ON DELETE CASCADE,
    author_user_id BIGINT NOT NULL
        REFERENCES users(id),
    message TEXT NOT NULL,
    comment_type VARCHAR(30) NOT NULL DEFAULT 'general'
        CHECK (comment_type IN ('general', 'correction', 'system')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_comments_invoice
ON invoice_comments(invoice_id, created_at);

CREATE INDEX IF NOT EXISTS idx_invoices_pm_month
ON invoices(assigned_pm_user_id, invoice_month);
