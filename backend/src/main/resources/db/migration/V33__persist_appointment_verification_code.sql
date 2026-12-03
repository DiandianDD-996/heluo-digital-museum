ALTER TABLE appointments
  ADD COLUMN verification_code VARCHAR(16) NULL;

CREATE UNIQUE INDEX uq_appointments_verification_code
  ON appointments (verification_code);
