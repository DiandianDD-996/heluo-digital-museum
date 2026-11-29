package com.heluo.museum;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.heluo.museum.appointment.AppointmentVerificationBackfill;
import com.heluo.museum.media.LocalMediaStorageService;
import com.heluo.museum.media.MediaStorageService.MediaKind;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-pre-release-fixes;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class PreReleaseReviewFixesTests {
    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;
    @Autowired private Clock clock;
    @Autowired private AppointmentVerificationBackfill verificationBackfill;
    @Value("${museum.security.jwt-secret}") private String jwtSecret;

    @Test
    void verificationCodeCollisionMarksBothRecordsBlocksCodeCheckInAndAllowsExactAppointmentNoCheckIn() throws Exception {
        String suffix = shortSuffix();
        String adminToken = createStaffAndLogin("prf_admin_" + suffix, "ADMIN");
        long adminId = userId("prf_admin_" + suffix);
        registerAndLoginUser("prf_ua_" + suffix);
        registerAndLoginUser("prf_ub_" + suffix);
        long userAId = userId("prf_ua_" + suffix);
        long userBId = userId("prf_ub_" + suffix);

        LocalDate today = LocalDate.now(clock);
        long slotId = insertSlot(adminId, today, LocalTime.of(0, 0, 1), LocalTime.of(23, 59, 59), 50);

        String noA = ("APA" + suffix + "01").toUpperCase();
        String noB = ("APB" + suffix + "02").toUpperCase();
        String collidedCode = deriveVerificationCode(noB);

        // Historical ticket A already persisted `verification_code` equal to derived code of historical ticket B
        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,?,?,?,1,'甲观众','13800001001','a@heluo.test','CONFIRMED',?)
                """, noA, collidedCode, userAId, slotId, "k-a-" + suffix);
        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,null,?,?,2,'乙观众','13800001002','b@heluo.test','CONFIRMED',?)
                """, noB, userBId, slotId, "k-b-" + suffix);

        long idA = jdbc.queryForObject("select id from appointments where appointment_no=?", Long.class, noA);
        long idB = jdbc.queryForObject("select id from appointments where appointment_no=?", Long.class, noB);

        // Before backfill (totalMatches == 2), lookup & check-in-by-code must reject with 409 instead of picking A
        HttpHeaders adminHeaders = authHeaders(adminToken);
        var preLookup = client.exchange("/api/v1/admin/appointments/lookup?code=" + collidedCode,
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(preLookup.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        // Backfill hits duplicate key -> marks both A and B conflicted and records collision log
        int updated = verificationBackfill.backfillMissingCodes();
        assertThat(updated).isZero();
        assertThat(verificationBackfill.backfillMissingCodes()).isZero();
        assertThat(jdbc.queryForObject("select verification_code_conflict from appointments where id=?", Boolean.class, idA))
                .isTrue();
        assertThat(jdbc.queryForObject("select verification_code_conflict from appointments where id=?", Boolean.class, idB))
                .isTrue();
        Integer collisionAuditCount = jdbc.queryForObject(
                "select count(*) from operation_logs where module='APPOINTMENT' and action='VERIFICATION_CODE_COLLISION' and target_id=?",
                Integer.class, String.valueOf(idB));
        assertThat(collisionAuditCount).isEqualTo(1);

        // Code-based lookup and check-in-by-code must keep blocking (409) without modifying A or B
        var collidedLookup = client.exchange("/api/v1/admin/appointments/lookup?code=" + collidedCode,
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(collidedLookup.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(collidedLookup.getBody()).contains("预约编号");

        var collidedCheckIn = client.postForEntity("/api/v1/admin/appointments/check-in-by-code",
                new HttpEntity<>(Map.of("verificationCode", collidedCode), adminHeaders), String.class);
        assertThat(collidedCheckIn.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(jdbc.queryForObject("select status from appointments where id=?", String.class, idA)).isEqualTo("CONFIRMED");
        assertThat(jdbc.queryForObject("select status from appointments where id=?", String.class, idB)).isEqualTo("CONFIRMED");

        // Lookup by appointment_no resolves B accurately and exact ID check-in completes ONLY B
        var exactLookup = client.exchange("/api/v1/admin/appointments/lookup?code=" + noB,
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(exactLookup.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode lookupData = mapper.readTree(exactLookup.getBody()).path("data");
        assertThat(lookupData.path("canCheckInNow").asBoolean()).isTrue();
        assertThat(lookupData.path("appointment").path("id").asLong()).isEqualTo(idB);

        var exactCheckIn = client.postForEntity("/api/v1/admin/appointments/" + idB + "/check-in",
                new HttpEntity<>(Map.of("verificationCode", collidedCode), adminHeaders), String.class);
        assertThat(exactCheckIn.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(jdbc.queryForObject("select status from appointments where id=?", String.class, idB)).isEqualTo("COMPLETED");
        assertThat(jdbc.queryForObject("select status from appointments where id=?", String.class, idA)).isEqualTo("CONFIRMED");
    }

    @Test
    void adminKeywordSearchUsesExclamationEscapeLiterallyForNamePercentUnderscoreAndBang() throws Exception {
        String suffix = shortSuffix();
        String adminToken = createStaffAndLogin("prf_srch_" + suffix, "ADMIN");
        long adminId = userId("prf_srch_" + suffix);
        String user1 = "prf_s1_" + suffix;
        registerAndLoginUser(user1);
        long user1Id = userId(user1);
        LocalDate visitDate = LocalDate.now(clock).plusDays(5);
        long slotId = insertSlot(adminId, visitDate, LocalTime.of(9, 0), LocalTime.of(10, 30), 40);

        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,?,?,?,1,?,'13900001111','literal@heluo.test','CONFIRMED',?)
                """, ("APS1" + suffix).toUpperCase(), ("1111" + suffix + "AA").toUpperCase(),
                user1Id, slotId, "张三_100%!馆友" + suffix, "k-s1-" + suffix);
        jdbc.update("""
                insert into appointments(appointment_no,verification_code,user_id,slot_id,visitor_count,
                contact_name,contact_phone,contact_email,status,creation_idempotency_key)
                values(?,?,?,?,1,?,'13900002222','noise@heluo.test','CONFIRMED',?)
                """, ("APS2" + suffix).toUpperCase(), ("2222" + suffix + "BB").toUpperCase(),
                user1Id, slotId, "张三X100AB馆友" + suffix, "k-s2-" + suffix);

        long prodHit = insertProduct(adminId, "SKU_HIT%" + suffix, "slug-" + suffix, "河洛_100%!文创", new BigDecimal("88.00"), 10);
        insertProduct(adminId, "SKU_NOISE" + suffix, "noise-" + suffix, "河洛X100AB文创", new BigDecimal("88.00"), 10);

        HttpHeaders adminHeaders = authHeaders(adminToken);

        // Literal % and _ and ! must match only the literal row, not wildcard X/AB
        for (String query : List.of("张三_100%!馆友" + suffix, "%!", "_100%")) {
            var resp = client.exchange(URI.create("/api/v1/admin/appointments?page=1&size=20&keyword=" + encode(query)),
                    HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
            assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
            JsonNode items = mapper.readTree(resp.getBody()).path("data").path("items");
            assertThat(items).hasSize(1);
            assertThat(items.get(0).path("contactName").asText()).isEqualTo("张三_100%!馆友" + suffix);
        }

        // Other admin endpoints using unified CsvExportSupport.escapeLike
        for (String endpoint : List.of(
                "/api/v1/admin/products?page=1&size=20&keyword=" + encode("_100%!"),
                "/api/v1/admin/users?page=1&size=20&keyword=" + encode("prf_srch_" + suffix),
                "/api/v1/admin/exhibits?page=1&size=20&keyword=" + encode("100%_"),
                "/api/v1/admin/operation-logs?page=1&size=20&keyword=" + encode("ADMIN"))) {
            var resp = client.exchange(URI.create(endpoint), HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
            assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        }
        var prodResp = client.exchange(URI.create("/api/v1/admin/products?page=1&size=20&keyword=" + encode("_100%!")),
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        JsonNode prodItems = mapper.readTree(prodResp.getBody()).path("data").path("items");
        assertThat(prodItems).hasSize(1);
        assertThat(prodItems.get(0).path("id").asLong()).isEqualTo(prodHit);
    }

    @Test
    void uploadDirectoryPersistsAcrossStorageServiceRestart(@TempDir Path uploadDir) throws Exception {
        byte[] pngHeaderAndPayload = new byte[] {
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
        };
        LocalMediaStorageService writer = new LocalMediaStorageService(uploadDir.toString(), clock);
        var stored = writer.store(new MockMultipartFile("file", "ding.png", "image/png", pngHeaderAndPayload), MediaKind.IMAGE);
        assertThat(stored.url()).startsWith("/uploads/");

        // Simulate container/service restart pointing to the same mounted upload volume path
        new LocalMediaStorageService(uploadDir.toString(), clock);
        Path persistedFile = uploadDir.resolve(stored.url().substring("/uploads/".length()));
        assertThat(Files.exists(persistedFile)).isTrue();
        assertThat(Files.readAllBytes(persistedFile)).isEqualTo(pngHeaderAndPayload);
    }

    private String deriveVerificationCode(String appointmentNo) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] digest = mac.doFinal(("heluo:appointment-check-in:v1:" + appointmentNo).getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 5; i++) {
            sb.append(String.format("%02X", digest[i]));
        }
        return sb.toString();
    }

    private String createStaffAndLogin(String username, String roleCode) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "审查测试员工");
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code=?),?)",
                id, roleCode, id);
        return login(username);
    }

    private String registerAndLoginUser(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.77." + (Math.abs(username.hashCode()) % 200) + ".1");
        var reg = client.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123", "nickname", "观众"), json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return login(username);
    }

    private String login(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.77." + (Math.abs(username.hashCode()) % 200) + ".2");
        var res = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(res.getBody()).path("data").path("accessToken").asText();
    }

    private long userId(String username) {
        return jdbc.queryForObject("select id from users where username=?", Long.class, username);
    }

    private long insertSlot(long actorId, LocalDate date, LocalTime start, LocalTime end, int capacity) {
        jdbc.update("insert into appointment_slots(visit_date,start_time,end_time,capacity,reserved_people,status,created_by,updated_by) "
                        + "values(?,?,?,?,0,'OPEN',?,?)",
                date, start, end, capacity, actorId, actorId);
        return jdbc.queryForObject("select max(id) from appointment_slots", Long.class);
    }

    private long insertProduct(long actorId, String sku, String slug, String name, BigDecimal price, int stock) {
        jdbc.update("insert into products(sku,name,slug,summary,description,price,stock_quantity,locked_stock,status,created_by,updated_by) "
                        + "values(?,?,?,'摘要','描述',?,?,0,'PUBLISHED',?,?)",
                sku, name, slug, price, stock, actorId, actorId);
        return jdbc.queryForObject("select id from products where sku=?", Long.class, sku);
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(token);
        return h;
    }

    private static String shortSuffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 6);
    }

    private static String encode(String value) {
        return java.net.URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
