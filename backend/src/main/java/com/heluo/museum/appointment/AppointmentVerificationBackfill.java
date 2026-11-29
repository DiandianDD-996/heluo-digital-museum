package com.heluo.museum.appointment;

import com.heluo.museum.common.audit.OperationLogService;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Idempotently backfills persisted verification codes for historical appointments.
 */
@Component
public class AppointmentVerificationBackfill implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AppointmentVerificationBackfill.class);
    private static final int BATCH_SIZE = 500;

    private final JdbcTemplate jdbc;
    private final AppointmentVerification verification;
    private final OperationLogService operationLogService;

    public AppointmentVerificationBackfill(
            JdbcTemplate jdbc,
            AppointmentVerification verification,
            OperationLogService operationLogService) {
        this.jdbc = jdbc;
        this.verification = verification;
        this.operationLogService = operationLogService;
    }

    @Override
    public void run(ApplicationArguments args) {
        int totalUpdated = backfillMissingCodes();
        if (totalUpdated > 0) {
            log.info("Backfilled verification codes for {} historical appointment(s)", totalUpdated);
        }
    }

    public int backfillMissingCodes() {
        int updated = 0;
        long lastId = 0L;
        while (true) {
            List<Row> rows = jdbc.query(
                    "select id, appointment_no from appointments "
                            + "where verification_code is null and verification_code_conflict=false and id > ? "
                            + "order by id asc limit ?",
                    (rs, rowNum) -> new Row(rs.getLong("id"), rs.getString("appointment_no")),
                    lastId, BATCH_SIZE);
            if (rows.isEmpty()) {
                break;
            }
            for (Row row : rows) {
                lastId = row.id();
                String code = verification.code(row.appointmentNo());
                try {
                    updated += jdbc.update(
                            "update appointments set verification_code=? where id=? and verification_code is null",
                            code, row.id());
                } catch (DuplicateKeyException ex) {
                    jdbc.update("update appointments set verification_code_conflict=true where id=?", row.id());
                    jdbc.update("update appointments set verification_code_conflict=true where verification_code=?", code);
                    operationLogService.record(null, "APPOINTMENT", "VERIFICATION_CODE_COLLISION", "APPOINTMENT",
                            String.valueOf(row.id()));
                    log.warn("Marked verification code collision for appointment id={}", row.id());
                }
            }
        }
        return updated;
    }

    private record Row(long id, String appointmentNo) {}
}
