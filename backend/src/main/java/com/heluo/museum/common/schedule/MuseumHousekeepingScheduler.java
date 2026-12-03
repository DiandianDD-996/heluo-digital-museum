package com.heluo.museum.common.schedule;

import com.heluo.museum.common.audit.OperationLogService;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Periodic housekeeping for expired tokens/sessions/daily-uniques and optional rolling slot maintenance.
 * Rolling slot auto-generation is disabled by default so the museum never opens holiday/special closure dates without review.
 */
@Component
public class MuseumHousekeepingScheduler {
    private static final Logger log = LoggerFactory.getLogger(MuseumHousekeepingScheduler.class);
    private static final int DELETE_BATCH_SIZE = 1000;
    private static final int MAX_DELETE_BATCHES = 50;
    private static final int ROLLING_WINDOW_DAYS = 30;
    private static final List<SlotTemplate> DEFAULT_DAILY_SLOTS = List.of(
            new SlotTemplate(LocalTime.of(9, 0), LocalTime.of(10, 30), 120),
            new SlotTemplate(LocalTime.of(10, 30), LocalTime.of(12, 0), 120),
            new SlotTemplate(LocalTime.of(13, 30), LocalTime.of(15, 0), 120),
            new SlotTemplate(LocalTime.of(15, 15), LocalTime.of(16, 45), 100));

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final OperationLogService audit;
    private final boolean rollingSlotsEnabled;
    private final int sessionRetentionDays;
    private final int uniqueRetentionDays;

    @Autowired
    public MuseumHousekeepingScheduler(
            JdbcTemplate jdbc,
            Clock clock,
            OperationLogService audit,
            @Value("${museum.housekeeping.rolling-slots-enabled:false}") boolean rollingSlotsEnabled,
            @Value("${museum.housekeeping.session-retention-days:7}") int sessionRetentionDays,
            @Value("${museum.housekeeping.unique-retention-days:30}") int uniqueRetentionDays) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
        this.rollingSlotsEnabled = rollingSlotsEnabled;
        this.sessionRetentionDays = Math.max(1, sessionRetentionDays);
        this.uniqueRetentionDays = Math.max(7, uniqueRetentionDays);
    }

    @Scheduled(cron = "${museum.housekeeping.cleanup-cron:0 15 3 * * *}", zone = "Asia/Shanghai")
    public void runDailyHousekeeping() {
        purgeExpiredRecords();
        ensureRollingSlotsIfEnabled();
    }

    public PurgeResult purgeExpiredRecords() {
        Timestamp tokenCutoff = Timestamp.from(clock.instant().minus(sessionRetentionDays, ChronoUnit.DAYS));
        LocalDate uniqueCutoff = LocalDate.now(clock).minusDays(uniqueRetentionDays);

        int deletedSessions = deleteByStringIds(
                "select id from auth_sessions where expires_at < ? order by expires_at asc limit ?",
                "delete from auth_sessions where id in ",
                tokenCutoff);
        int deletedResetTokens = deleteByStringIds(
                "select id from password_reset_tokens where expires_at < ? order by expires_at asc limit ?",
                "delete from password_reset_tokens where id in ",
                tokenCutoff);
        int deletedUniques = deleteByLongIds(
                "select id from site_visitor_daily_uniques where stat_date < ? order by id asc limit ?",
                "delete from site_visitor_daily_uniques where id in ",
                uniqueCutoff);

        if (deletedSessions > 0 || deletedResetTokens > 0 || deletedUniques > 0) {
            String summary = "s=" + deletedSessions + ",t=" + deletedResetTokens + ",u=" + deletedUniques;
            if (summary.length() > 64) {
                summary = summary.substring(0, 64);
            }
            audit.record(null, "SYSTEM", "HOUSEKEEPING_PURGE", "TABLE", summary);
            log.info("Housekeeping purged expired records: {}", summary);
        }
        return new PurgeResult(deletedSessions, deletedResetTokens, deletedUniques);
    }

    public int ensureRollingSlotsIfEnabled() {
        if (!rollingSlotsEnabled) {
            return 0;
        }
        LocalDate today = LocalDate.now(clock);
        LocalDate end = today.plusDays(ROLLING_WINDOW_DAYS - 1L);
        Set<LocalDate> existingAnyStatusDates = new HashSet<>(jdbc.query(
                "select distinct visit_date from appointment_slots where visit_date >= ? and visit_date <= ?",
                (rs, rowNum) -> rs.getObject("visit_date", LocalDate.class),
                today, end));

        Long systemActorId = jdbc.query(
                "select id from users where deleted_at is null order by id asc limit 1",
                (rs, rowNum) -> rs.getLong(1)).stream().findFirst().orElse(null);
        if (systemActorId == null) {
            return 0;
        }
        int insertedSlots = 0;
        for (int i = 0; i < ROLLING_WINDOW_DAYS; i++) {
            LocalDate date = today.plusDays(i);
            if (date.getDayOfWeek() == DayOfWeek.MONDAY || existingAnyStatusDates.contains(date)) {
                continue;
            }
            for (SlotTemplate template : DEFAULT_DAILY_SLOTS) {
                insertedSlots += jdbc.update(
                        "insert into appointment_slots(visit_date, start_time, end_time, capacity, reserved_people, status, created_by, updated_by) "
                                + "values(?, ?, ?, ?, 0, 'OPEN', ?, ?)",
                        date, template.start(), template.end(), template.capacity(), systemActorId, systemActorId);
            }
        }
        if (insertedSlots > 0) {
            audit.record(null, "APPOINTMENT", "ROLLING_SLOTS_SEED", "APPOINTMENT_SLOT", String.valueOf(insertedSlots));
        }
        return insertedSlots;
    }

    private int deleteByStringIds(String selectSql, String deletePrefix, Object cutoffParam) {
        return deleteBatches(
                limit -> jdbc.queryForList(selectSql, String.class, cutoffParam, limit),
                ids -> jdbc.update(deletePrefix + inClause(ids.size()), ids.toArray()));
    }

    private int deleteByLongIds(String selectSql, String deletePrefix, Object cutoffParam) {
        return deleteBatches(
                limit -> jdbc.queryForList(selectSql, Long.class, cutoffParam, limit),
                ids -> jdbc.update(deletePrefix + inClause(ids.size()), ids.toArray()));
    }

    private <T> int deleteBatches(Function<Integer, List<T>> fetcher, Function<List<T>, Integer> deleter) {
        int totalDeleted = 0;
        for (int batch = 0; batch < MAX_DELETE_BATCHES; batch++) {
            List<T> ids = fetcher.apply(DELETE_BATCH_SIZE);
            if (ids.isEmpty()) {
                break;
            }
            totalDeleted += deleter.apply(ids);
            if (ids.size() < DELETE_BATCH_SIZE) {
                break;
            }
        }
        return totalDeleted;
    }

    private static String inClause(int count) {
        return "(" + String.join(",", Collections.nCopies(count, "?")) + ")";
    }

    public record PurgeResult(int deletedSessions, int deletedResetTokens, int deletedVisitorUniques) {}
    private record SlotTemplate(LocalTime start, LocalTime end, int capacity) {}
}
