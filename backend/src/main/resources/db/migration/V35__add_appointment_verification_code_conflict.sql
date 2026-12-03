ALTER TABLE appointments
  ADD COLUMN verification_code_conflict BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX idx_appointments_verification_conflict
  ON appointments (verification_code_conflict);
