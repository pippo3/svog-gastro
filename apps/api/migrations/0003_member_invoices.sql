CREATE TABLE billing_profiles(person_id TEXT PRIMARY KEY REFERENCES people(id),profile TEXT NOT NULL) STRICT;
CREATE TABLE invoice_counters(month TEXT PRIMARY KEY,value INTEGER NOT NULL CHECK(value BETWEEN 1 AND 9999)) STRICT;
CREATE TABLE invoices(id TEXT PRIMARY KEY,number TEXT NOT NULL UNIQUE,person_id TEXT NOT NULL REFERENCES people(id),month TEXT NOT NULL,issued_at TEXT NOT NULL,due_on TEXT NOT NULL,total INTEGER NOT NULL CHECK(total>0),snapshot TEXT NOT NULL,pdf BLOB NOT NULL,create_key TEXT NOT NULL UNIQUE,request TEXT NOT NULL,cancel_reason TEXT,cancelled_at TEXT) STRICT;
CREATE TABLE invoice_claims(invoice_id TEXT NOT NULL REFERENCES invoices(id),booking_id TEXT NOT NULL REFERENCES bookings(id),position INTEGER NOT NULL,amount INTEGER NOT NULL CHECK(amount>0),PRIMARY KEY(invoice_id,booking_id,position)) STRICT;
CREATE TABLE payment_invoice_links(payment_id TEXT PRIMARY KEY REFERENCES payments(id),invoice_id TEXT NOT NULL REFERENCES invoices(id)) STRICT;
CREATE INDEX invoices_person ON invoices(person_id,issued_at);
CREATE INDEX invoice_claims_booking ON invoice_claims(booking_id);
