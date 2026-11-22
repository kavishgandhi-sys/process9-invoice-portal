
-- INVOICE HEADER TABLE
CREATE TABLE IF NOT EXISTS invoices (
    id BIGSERIAL PRIMARY KEY,
    invoice_number VARCHAR(50) UNIQUE,

    vendor_user_id BIGINT NOT NULL
        REFERENCES users(id),

    invoice_month DATE NOT NULL,
    invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,

    kind_attn VARCHAR(120) NOT NULL,

    bill_to_name VARCHAR(200) NOT NULL,
    bill_to_address TEXT NOT NULL,

    vendor_snapshot JSONB NOT NULL,

    terms TEXT,
    total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_amount_words TEXT,

    status VARCHAR(30) NOT NULL DEFAULT 'submitted'
        CHECK (status IN (
            'draft',
            'submitted',
            'under_review',
            'correction_required',
            'resubmitted',
            'approved',
            'forwarded_to_accounts',
            'paid'
        )),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at TIMESTAMPTZ
);


-- INVOICE LINE ITEMS TABLE
CREATE TABLE IF NOT EXISTS invoice_items (
    id BIGSERIAL PRIMARY KEY,

    invoice_id BIGINT NOT NULL
        REFERENCES invoices(id) ON DELETE CASCADE,

    line_number INTEGER NOT NULL,

    project_name VARCHAR(200) NOT NULL,
    task_name VARCHAR(200) NOT NULL,

    description TEXT NOT NULL,
    work_date DATE NOT NULL,

    unit_price NUMERIC(12,4) NOT NULL,
    quantity_words INTEGER NOT NULL,

    line_total NUMERIC(14,2) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE(invoice_id, line_number),

    CHECK (unit_price >= 0),
    CHECK (quantity_words > 0),
    CHECK (line_total >= 0)
);


-- PERFORMANCE INDEXES
CREATE INDEX IF NOT EXISTS idx_invoices_vendor
ON invoices(vendor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_invoices_status
ON invoices(status);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice
ON invoice_items(invoice_id);
