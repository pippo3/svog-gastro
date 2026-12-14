ALTER TABLE bookings ADD COLUMN reversal_of TEXT REFERENCES bookings(id);
CREATE UNIQUE INDEX bookings_one_reversal ON bookings(reversal_of) WHERE reversal_of IS NOT NULL;
CREATE TABLE booking_lines_new(booking_id TEXT NOT NULL REFERENCES bookings(id),position INTEGER NOT NULL,article_id TEXT NOT NULL REFERENCES articles(id),name TEXT NOT NULL,size TEXT NOT NULL,category TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>=0),quantity INTEGER NOT NULL CHECK(quantity BETWEEN -99 AND 99 AND quantity<>0),PRIMARY KEY(booking_id,position)) STRICT;
INSERT INTO booking_lines_new SELECT * FROM booking_lines;
DROP TABLE booking_lines;
ALTER TABLE booking_lines_new RENAME TO booking_lines;
INSERT INTO bookings(id,person_id,date,status,note,reversal_of) SELECT 'migration-reversal-'||id,person_id,COALESCE(cancelled_at,date),'posted',note,id FROM bookings WHERE status='cancelled';
INSERT INTO booking_lines(booking_id,position,article_id,name,size,category,price,quantity) SELECT 'migration-reversal-'||l.booking_id,l.position,l.article_id,l.name,l.size,l.category,l.price,-l.quantity FROM booking_lines l JOIN bookings b ON b.id=l.booking_id WHERE b.status='cancelled';
UPDATE bookings SET status='posted',cancelled_at=COALESCE(cancelled_at,date) WHERE status='cancelled';
