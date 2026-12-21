-- Personen bleiben für Buchungen, Zahlungen und Rechnungen referenzierbar.
ALTER TABLE people ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
