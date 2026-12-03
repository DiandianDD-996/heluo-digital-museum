package com.heluo.museum;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.heluo.museum.appointment.AppointmentVerificationBackfill;
import com.heluo.museum.common.audit.OperationLogService;
import com.heluo.museum.common.schedule.MuseumHousekeepingScheduler;
import com.heluo.museum.store.OrderExpiryJob;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track2-test;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class Track2PerformanceAndHousekeepingTests {
    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;
    @Autowired private Clock clock;
    @Autowired private Environment environment;
    @Autowired private OperationLogService audit;
    @Autowired private AppointmentVerificationBackfill verificationBackfill;
    @Autowired private OrderExpiryJob orderExpiryJob;
    @Autowired private MuseumHousekeepingScheduler housekeepingScheduler;

    @Test
    void persistedVerificationCodeSupportsDirectLookupBackfillAndSecretRotationTolerance() throws Exception {
        String suffix = shortSuffix();
        String adminToken = createAdminToken("t2_appt_admin_" + suffix);
        String userToken = registerAndLogin("t2_appt_user_" + suffix);
        long userId = userId("t2_appt_user_" + suffix);
        long adminId = userId("t2_appt_admin_" + suffix);

        // 1. Booking via API persists 10-char verificationCode in DB and lookup finds it cleanly
        LocalDate futureVisit = nextNonMonday(LocalDate.now(clock).plusDays(3));
        long futureSlotId = insertSlot(adminId, futureVisit, LocalTime.of(10, 0), LocalTime.of(11, 30), 20);
        HttpHeaders userHeaders = authHeaders(userToken);
        var createResp = client.postForEntity("/api/v1/appointments",
                new HttpEntity<>(Map.of(
                        "slotId", futureSlotId,
                        "visitorCount", 2,
                        "contactName", "核验测试观众",
                        "contactPhone", "13800001111",
                        "contactEmail", "t2-appt-" + suffix + "@heluo.test"), userHeaders),
                String.class);
        assertThat(createResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode createdData = mapper.readTree(createResp.getBody()).path("data");
        long apptId = createdData.path("id").asLong();
        String persistedCode = createdData.path("verificationCode").asText();
        assertThat(persistedCode).matches("[0-9A-F]{10}");
        assertThat(jdbc.queryForObject("select verification_code from appointments where id=?", String.class, apptId))
                .isEqualTo(persistedCode);

        HttpHeaders adminHeaders = authHeaders(adminToken);
        var lookupResp = client.exchange("/api/v1/admin/appointments/lookup?code=" + persistedCode,
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(lookupResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(lookupResp.getBody()).path("data").path("appointment").path("id").asLong())
                .isEqualTo(apptId);

        // 2. Backfill idempotently populates NULL verification_code rows without overwriting existing codes
        verificationBackfill.backfillMissingCodes();
        long todaySlotId = insertSlot(adminId, LocalDate.now(clock), LocalTime.of(0, 0, 1), LocalTime.of(23, 59, 59), 40);
        String legacyNo = ("APL" + suffix + "99").toUpperCase();
        String legacyUser = "t2_legacy_" + suffix;
        registerAndLogin(legacyUser);
        long legacyUserId = userId(legacyUser);
        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,null,?,?,1,'历史观众','13800002222','legacy@heluo.test','CONFIRMED',?)
                """, legacyNo, legacyUserId, todaySlotId, "key-" + suffix);

        int firstPass = verificationBackfill.backfillMissingCodes();
        int secondPass = verificationBackfill.backfillMissingCodes();
        assertThat(firstPass).isEqualTo(1);
        assertThat(secondPass).isZero();
        String backfilledCode = jdbc.queryForObject(
                "select verification_code from appointments where appointment_no=?", String.class, legacyNo);
        assertThat(backfilledCode).matches("[0-9A-F]{10}");

        // 3. Stored custom verification code decouples check-in from secret rotation
        String rotatedNo = ("APR" + suffix + "88").toUpperCase();
        String customCode = ("ABCDEF" + suffix.substring(0, 4)).toUpperCase();
        String rotatedUser = "t2_rot_" + suffix;
        registerAndLogin(rotatedUser);
        long rotatedUserId = userId(rotatedUser);
        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,?,?,?,1,'轮换密钥观众','13800003333','rot@heluo.test','CONFIRMED',?)
                """, rotatedNo, customCode, rotatedUserId, todaySlotId, "rot-key-" + suffix);

        var checkInResp = client.postForEntity("/api/v1/admin/appointments/check-in-by-code",
                new HttpEntity<>(Map.of("verificationCode", customCode), adminHeaders), String.class);
        assertThat(checkInResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode checkedIn = mapper.readTree(checkInResp.getBody()).path("data");
        assertThat(checkedIn.path("appointmentNo").asText()).isEqualTo(rotatedNo);
        assertThat(checkedIn.path("status").asText()).isEqualTo("COMPLETED");
        assertThat(checkedIn.path("verificationCode").asText()).isEqualTo(customCode);
    }

    @Test
    void orderPaginationBatchLoadsItemsAndSingleJoinAuthHandlesRolelessUsers() throws Exception {
        String suffix = shortSuffix();
        String adminToken = createAdminToken("t2_page_admin_" + suffix);
        long adminId = userId("t2_page_admin_" + suffix);
        long p1 = insertProduct(adminId, "SKU-PG1-" + suffix, "pg1-" + suffix, "批查文创甲", new BigDecimal("28.00"), 50);
        long p2 = insertProduct(adminId, "SKU-PG2-" + suffix, "pg2-" + suffix, "批查文创乙", new BigDecimal("42.00"), 50);

        String buyer = "t2_pg_buyer_" + suffix;
        String buyerToken = registerAndLogin(buyer);
        HttpHeaders buyerHeaders = authHeaders(buyerToken);

        List<String> createdOrderNos = new ArrayList<>();
        for (int i = 0; i < 3; i++) {
            client.postForEntity("/api/v1/cart/items",
                    new HttpEntity<>(Map.of("productId", p1, "quantity", 1), buyerHeaders), String.class);
            var cartResp = client.postForEntity("/api/v1/cart/items",
                    new HttpEntity<>(Map.of("productId", p2, "quantity", 1), buyerHeaders), String.class);
            JsonNode cartItems = mapper.readTree(cartResp.getBody()).path("data");
            List<Long> cartItemIds = new ArrayList<>();
            cartItems.forEach(item -> cartItemIds.add(item.path("id").asLong()));

            HttpHeaders checkoutHeaders = authHeaders(buyerToken);
            checkoutHeaders.set("Idempotency-Key", "pg-order-" + i + "-" + suffix);
            var orderResp = client.postForEntity("/api/v1/orders",
                    new HttpEntity<>(Map.of("cartItemIds", cartItemIds, "notificationEmail", buyer + "@heluo.test"),
                            checkoutHeaders),
                    String.class);
            assertThat(orderResp.getStatusCode()).isEqualTo(HttpStatus.OK);
            createdOrderNos.add(mapper.readTree(orderResp.getBody()).path("data").path("orderNo").asText());
        }

        // Page 1 (size 2) -> 2 orders, each has 2 items in deterministic order
        var page1 = client.exchange("/api/v1/orders?page=1&size=2", HttpMethod.GET,
                new HttpEntity<>(buyerHeaders), String.class);
        assertThat(page1.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode p1Data = mapper.readTree(page1.getBody()).path("data");
        assertThat(p1Data.path("total").asLong()).isEqualTo(3L);
        assertThat(p1Data.path("items")).hasSize(2);
        assertThat(p1Data.path("items").get(0).path("items")).hasSize(2);
        assertThat(p1Data.path("items").get(0).path("orderNo").asText()).isEqualTo(createdOrderNos.get(2));

        // Page 2 (size 2) -> remaining 1 order; Page 5 -> empty list without error
        var page2 = client.exchange("/api/v1/orders?page=2&size=2", HttpMethod.GET,
                new HttpEntity<>(buyerHeaders), String.class);
        assertThat(mapper.readTree(page2.getBody()).path("data").path("items")).hasSize(1);

        var emptyPage = client.exchange("/api/v1/orders?page=5&size=2", HttpMethod.GET,
                new HttpEntity<>(buyerHeaders), String.class);
        assertThat(emptyPage.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(emptyPage.getBody()).path("data").path("items")).isEmpty();

        // Single-SQL auth supports ACTIVE user even without any user_roles row
        String rolelessUser = "t2_roleless_" + suffix;
        String rolelessToken = registerAndLogin(rolelessUser);
        long rolelessId = userId(rolelessUser);
        jdbc.update("delete from user_roles where user_id=?", rolelessId);
        var meResp = client.exchange("/api/v1/auth/me", HttpMethod.GET,
                new HttpEntity<>(authHeaders(rolelessToken)), String.class);
        assertThat(meResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mapper.readTree(meResp.getBody()).path("data").path("roles")).isEmpty();

        // Still denied on admin endpoint when admin headers not present
        assertThat(client.exchange("/api/v1/admin/products", HttpMethod.GET,
                new HttpEntity<>(authHeaders(rolelessToken)), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(adminToken).isNotBlank();
    }

    @Test
    void oppositeOrderConcurrentCheckoutHasNoDeadlockAndExpiryJobReleasesInBatches() throws Exception {
        String suffix = shortSuffix();
        String adminUsername = "t2_conc_admin_" + suffix;
        createAdminToken(adminUsername);
        long adminId = userId(adminUsername);

        long pLow = insertProduct(adminId, "SKU-LOW-" + suffix, "low-" + suffix, "锁序先品", new BigDecimal("35.00"), 100);
        long pHigh = insertProduct(adminId, "SKU-HIGH-" + suffix, "high-" + suffix, "锁序后品", new BigDecimal("55.00"), 100);

        String userA = "t2_conca_" + suffix;
        String userB = "t2_concb_" + suffix;
        String tokenA = registerAndLogin(userA);
        String tokenB = registerAndLogin(userB);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 3; round++) {
                List<Long> aIds = addPairToCart(tokenA, pLow, pHigh);
                List<Long> bIdsReversed = addPairToCart(tokenB, pHigh, pLow);

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch go = new CountDownLatch(1);
                int roundIdx = round;
                Future<HttpStatus> fA = pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    HttpHeaders h = authHeaders(tokenA);
                    h.set("Idempotency-Key", "conc-a-" + roundIdx + "-" + suffix);
                    return HttpStatus.valueOf(client.postForEntity("/api/v1/orders",
                            new HttpEntity<>(Map.of("cartItemIds", aIds, "notificationEmail", userA + "@heluo.test"), h),
                            String.class).getStatusCode().value());
                });
                Future<HttpStatus> fB = pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    HttpHeaders h = authHeaders(tokenB);
                    h.set("Idempotency-Key", "conc-b-" + roundIdx + "-" + suffix);
                    return HttpStatus.valueOf(client.postForEntity("/api/v1/orders",
                            new HttpEntity<>(Map.of("cartItemIds", bIdsReversed, "notificationEmail", userB + "@heluo.test"), h),
                            String.class).getStatusCode().value());
                });
                ready.await();
                go.countDown();
                assertThat(fA.get()).isEqualTo(HttpStatus.OK);
                assertThat(fB.get()).isEqualTo(HttpStatus.OK);
            }
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, pLow)).isEqualTo(6);
        assertThat(jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, pHigh)).isEqualTo(6);

        // Prepare 105 expired PENDING_PAYMENT orders (> BATCH_SIZE=100) and verify one run clears all batches
        long expP1 = insertProduct(adminId, "SKU-EXP1-" + suffix, "exp1-" + suffix, "批释放甲", new BigDecimal("19.00"), 200);
        long expP2 = insertProduct(adminId, "SKU-EXP2-" + suffix, "exp2-" + suffix, "批释放乙", new BigDecimal("29.00"), 300);
        jdbc.update("update products set locked_stock=105 where id=?", expP1);
        jdbc.update("update products set locked_stock=210 where id=?", expP2);

        Timestamp expiredAt = Timestamp.from(clock.instant().minus(5, ChronoUnit.MINUTES));
        long buyerId = userId(userA);
        for (int i = 0; i < 105; i++) {
            String orderNo = ("OE" + suffix + String.format("%03d", i)).toUpperCase();
            jdbc.update("""
                    insert into orders(order_no,user_id,checkout_idempotency_key,payable_amount,notification_email,expires_at,status_updated_by)
                    values(?,?,?,?,?,?,?)
                    """, orderNo, buyerId, "exp-key-" + i + "-" + suffix, new BigDecimal("77.00"),
                    "exp@heluo.test", expiredAt, buyerId);
            long orderId = jdbc.queryForObject("select id from orders where order_no=?", Long.class, orderNo);
            jdbc.update("""
                    insert into order_items(order_id,product_id,product_sku_snapshot,product_name_snapshot,
                    product_cover_url_snapshot,unit_price,quantity,subtotal_amount) values(?,?,?,?,?,?,?,?)
                    """, orderId, expP1, "SKU-EXP1-" + suffix, "批释放甲", null,
                    new BigDecimal("19.00"), 1, new BigDecimal("19.00"));
            jdbc.update("""
                    insert into order_items(order_id,product_id,product_sku_snapshot,product_name_snapshot,
                    product_cover_url_snapshot,unit_price,quantity,subtotal_amount) values(?,?,?,?,?,?,?,?)
                    """, orderId, expP2, "SKU-EXP2-" + suffix, "批释放乙", null,
                    new BigDecimal("29.00"), 2, new BigDecimal("58.00"));
        }

        long expireLogsBefore = jdbc.queryForObject(
                "select count(*) from operation_logs where module='ORDER' and action='EXPIRE'", Long.class);
        orderExpiryJob.cancelExpiredOrders();

        String orderNoLike = ("OE" + suffix + "%").toUpperCase();
        assertThat(jdbc.queryForObject(
                "select count(*) from orders where order_no like ? and status='CANCELLED'", Integer.class, orderNoLike))
                .isEqualTo(105);
        assertThat(jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, expP1)).isZero();
        assertThat(jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, expP2)).isZero();
        long expireLogsAfter = jdbc.queryForObject(
                "select count(*) from operation_logs where module='ORDER' and action='EXPIRE'", Long.class);
        assertThat(expireLogsAfter - expireLogsBefore).isEqualTo(105L);
    }

    @Test
    void housekeepingDefaultsDisableRollingSlotsWarnsDashboardAndPreservesDailyStats() throws Exception {
        assertThat(environment.getProperty("museum.housekeeping.rolling-slots-enabled", Boolean.class)).isFalse();
        String suffix = shortSuffix();
        String adminToken = createAdminToken("t2_hk_admin_" + suffix);
        long adminId = userId("t2_hk_admin_" + suffix);
        HttpHeaders adminHeaders = authHeaders(adminToken);

        // 1. Default housekeeping scheduler must NOT auto-seed appointment slots
        long slotsBefore = jdbc.queryForObject("select count(*) from appointment_slots", Long.class);
        assertThat(housekeepingScheduler.ensureRollingSlotsIfEnabled()).isZero();
        long slotsAfter = jdbc.queryForObject("select count(*) from appointment_slots", Long.class);
        assertThat(slotsAfter).isEqualTo(slotsBefore);

        // 2. Dashboard lowFutureSlotDaysCount warns for non-Monday missing days and ignores Mondays
        LocalDate openDay = findDateWithoutOpenSlot(LocalDate.now(clock).plusDays(2), false);
        LocalDate closedMonday = findDateWithoutOpenSlot(LocalDate.now(clock).plusDays(1), true);
        long missingBefore = fetchLowFutureSlotDays(adminHeaders);

        insertSlot(adminId, openDay, LocalTime.of(14, 0), LocalTime.of(15, 30), 60);
        assertThat(fetchLowFutureSlotDays(adminHeaders)).isEqualTo(missingBefore - 1);

        insertSlot(adminId, closedMonday, LocalTime.of(14, 0), LocalTime.of(15, 30), 60);
        assertThat(fetchLowFutureSlotDays(adminHeaders)).isEqualTo(missingBefore - 1);

        // 3. purgeExpiredRecords removes >7d sessions/tokens and >30d daily uniques, keeps site_page_daily_stats
        Timestamp oldTs = Timestamp.from(clock.instant().minus(10, ChronoUnit.DAYS));
        Timestamp freshTs = Timestamp.from(clock.instant().plus(2, ChronoUnit.DAYS));
        String oldSessId = UUID.randomUUID().toString();
        String freshSessId = UUID.randomUUID().toString();
        jdbc.update("insert into auth_sessions(id,user_id,expires_at) values(?,?,?)", oldSessId, adminId, oldTs);
        jdbc.update("insert into auth_sessions(id,user_id,expires_at) values(?,?,?)", freshSessId, adminId, freshTs);

        String oldTokenId = UUID.randomUUID().toString();
        String freshTokenId = UUID.randomUUID().toString();
        String hashA = (UUID.randomUUID().toString() + UUID.randomUUID().toString()).replace("-", "");
        String hashB = (UUID.randomUUID().toString() + UUID.randomUUID().toString()).replace("-", "");
        jdbc.update("insert into password_reset_tokens(id,user_id,token_hash,expires_at) values(?,?,?,?)",
                oldTokenId, adminId, hashA, oldTs);
        jdbc.update("insert into password_reset_tokens(id,user_id,token_hash,expires_at) values(?,?,?,?)",
                freshTokenId, adminId, hashB, freshTs);

        LocalDate oldDate = LocalDate.now(clock).minusDays(40);
        LocalDate recentDate = LocalDate.now(clock).minusDays(2);
        String oldVisitorHash = (UUID.randomUUID().toString() + UUID.randomUUID().toString()).replace("-", "");
        String recentVisitorHash = (UUID.randomUUID().toString() + UUID.randomUUID().toString()).replace("-", "");
        jdbc.update("insert into site_visitor_daily_uniques(stat_date,scope_key,visitor_hash) values(?,?,?)",
                oldDate, "SITE", oldVisitorHash);
        jdbc.update("insert into site_visitor_daily_uniques(stat_date,scope_key,visitor_hash) values(?,?,?)",
                recentDate, "SITE", recentVisitorHash);

        String preservedSlug = "preserved-" + suffix;
        jdbc.update("""
                insert into site_page_daily_stats(stat_date,route_type,target_slug,target_title,pv_count,uv_count,is_demo)
                values(?,'EXHIBIT',?,'长期归档展项',88,44,0)
                """, oldDate, preservedSlug);

        MuseumHousekeepingScheduler.PurgeResult purgeResult = housekeepingScheduler.purgeExpiredRecords();
        assertThat(purgeResult.deletedSessions()).isGreaterThanOrEqualTo(1);
        assertThat(purgeResult.deletedResetTokens()).isGreaterThanOrEqualTo(1);
        assertThat(purgeResult.deletedVisitorUniques()).isGreaterThanOrEqualTo(1);

        assertThat(jdbc.queryForObject("select count(*) from auth_sessions where id=?", Integer.class, oldSessId)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from auth_sessions where id=?", Integer.class, freshSessId)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from password_reset_tokens where id=?", Integer.class, oldTokenId)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from password_reset_tokens where id=?", Integer.class, freshTokenId)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from site_visitor_daily_uniques where visitor_hash=?", Integer.class, oldVisitorHash)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from site_visitor_daily_uniques where visitor_hash=?", Integer.class, recentVisitorHash)).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "select pv_count from site_page_daily_stats where target_slug=?", Integer.class, preservedSlug))
                .isEqualTo(88);

        assertThat(jdbc.queryForObject(
                "select count(*) from operation_logs where module='SYSTEM' and action='HOUSEKEEPING_PURGE' and target_type='TABLE'",
                Integer.class)).isGreaterThanOrEqualTo(1);
        assertThat(audit).isNotNull();
    }

    private long fetchLowFutureSlotDays(HttpHeaders adminHeaders) throws Exception {
        var resp = client.exchange("/api/v1/admin/dashboard/analytics?days=30&includeDemo=false",
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(resp.getBody()).path("data").path("todoCounts").path("lowFutureSlotDaysCount").asLong();
    }

    private LocalDate findDateWithoutOpenSlot(LocalDate start, boolean wantMonday) {
        for (int i = 0; i < 28; i++) {
            LocalDate d = start.plusDays(i);
            boolean isMonday = d.getDayOfWeek() == DayOfWeek.MONDAY;
            if (isMonday != wantMonday) {
                continue;
            }
            Integer count = jdbc.queryForObject(
                    "select count(*) from appointment_slots where visit_date=? and status='OPEN'", Integer.class, d);
            if (count != null && count == 0) {
                return d;
            }
        }
        throw new IllegalStateException("未找到符合条件的测试日期");
    }

    private List<Long> addPairToCart(String token, long firstProductId, long secondProductId) throws Exception {
        HttpHeaders h = authHeaders(token);
        client.postForEntity("/api/v1/cart/items",
                new HttpEntity<>(Map.of("productId", firstProductId, "quantity", 1), h), String.class);
        var resp = client.postForEntity("/api/v1/cart/items",
                new HttpEntity<>(Map.of("productId", secondProductId, "quantity", 1), h), String.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<Long> ids = new ArrayList<>();
        mapper.readTree(resp.getBody()).path("data").forEach(node -> ids.add(node.path("id").asLong()));
        return ids;
    }

    private long insertSlot(long actorId, LocalDate visitDate, LocalTime start, LocalTime end, int capacity) {
        jdbc.update("""
                insert into appointment_slots(visit_date,start_time,end_time,capacity,reserved_people,status,created_by,updated_by)
                values(?,?,?,?,0,'OPEN',?,?)
                """, visitDate, start, end, capacity, actorId, actorId);
        return jdbc.queryForObject(
                "select id from appointment_slots where visit_date=? and start_time=? and end_time=?",
                Long.class, visitDate, start, end);
    }

    private long insertProduct(long actorId, String sku, String slug, String name, BigDecimal price, int stock) {
        jdbc.update("""
                insert into products(sku,name,slug,summary,description,price,stock_quantity,locked_stock,status,published_at,created_by,updated_by)
                values(?,?,?,?,'Track2 测试商品',?,?,0,'PUBLISHED',current_timestamp(3),?,?)
                """, sku, name, slug, name, price, stock, actorId, actorId);
        return jdbc.queryForObject("select id from products where sku=?", Long.class, sku);
    }

    private long userId(String username) {
        return jdbc.queryForObject("select id from users where username=?", Long.class, username);
    }

    private String registerAndLogin(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.20." + (Math.abs(username.hashCode()) % 200) + ".1");
        var reg = client.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123", "nickname", "测试用户"), json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        var login = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(login.getBody()).path("data").path("accessToken").asText();
    }

    private String createAdminToken(String username) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "Track2 管理员");
        long adminId = userId(username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                adminId, adminId);
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.30." + (Math.abs(username.hashCode()) % 200) + ".1");
        var login = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(login.getBody()).path("data").path("accessToken").asText();
    }

    private static HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    private static LocalDate nextNonMonday(LocalDate date) {
        return date.getDayOfWeek() == DayOfWeek.MONDAY ? date.plusDays(1) : date;
    }

    private static String shortSuffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }
}
