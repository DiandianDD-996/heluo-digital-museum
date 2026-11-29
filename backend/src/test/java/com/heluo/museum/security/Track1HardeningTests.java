package com.heluo.museum.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.heluo.museum.auth.JwtService;
import com.heluo.museum.common.error.GlobalExceptionHandler;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.dao.IncorrectResultSizeDataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track1-hardening;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "museum.security.access-token-ttl=PT15M",
        "museum.security.login-ip-limit-per-minute=25",
        "museum.security.login-account-failures-per-5m=3",
        "museum.security.register-ip-limit-per-minute=8"
})
class Track1HardeningTests {
    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JwtService jwtService;
    @Autowired private GlobalExceptionHandler exceptionHandler;

    @Test
    void jwtTtlConfigurationTakesEffectAndRejectsOutOfRangeValues() {
        assertThat(jwtService.accessTokenTtl()).isEqualTo(Duration.ofMinutes(15));
        Instant fixed = Instant.parse("2026-11-28T10:00:00Z");
        JwtService custom = new JwtService("test-secret-with-at-least-32-characters-001",
                Duration.ofMinutes(15), Clock.fixed(fixed, ZoneId.of("Asia/Shanghai")));
        JwtService.Token token = custom.issue(99L);
        assertThat(token.expiresAt()).isEqualTo(fixed.plus(Duration.ofMinutes(15)));

        assertThatThrownBy(() -> new JwtService("test-secret-with-at-least-32-characters-001",
                Duration.ofMinutes(1), Clock.systemUTC()))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new JwtService("test-secret-with-at-least-32-characters-001",
                Duration.ofDays(8), Clock.systemUTC()))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void disablingUserRevokesOldSessionsEvenAfterReEnabling() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = createAdminToken("sec_admin_" + suffix);
        String username = "sec_user_" + suffix;
        String userToken = registerAndLogin(username, "10.10.1.11");
        long userId = jdbc.queryForObject("select id from users where username=?", Long.class, username);

        HttpHeaders userHeaders = authHeaders(userToken);
        assertThat(client.exchange("/api/v1/auth/me", HttpMethod.GET, new HttpEntity<>(userHeaders), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.OK);

        HttpHeaders adminHeaders = authHeaders(adminToken);
        var disableResp = client.exchange("/api/v1/admin/users/" + userId + "/status",
                HttpMethod.PATCH, new HttpEntity<>(Map.of("status", "DISABLED"), adminHeaders), String.class);
        assertThat(disableResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(jdbc.queryForObject(
                "select count(*) from auth_sessions where user_id=? and revoked_at is null",
                Integer.class, userId)).isZero();

        var reactivateResp = client.exchange("/api/v1/admin/users/" + userId + "/status",
                HttpMethod.PATCH, new HttpEntity<>(Map.of("status", "ACTIVE"), adminHeaders), String.class);
        assertThat(reactivateResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        // Previously issued token must remain revoked after reactivation
        assertThat(client.exchange("/api/v1/auth/me", HttpMethod.GET, new HttpEntity<>(userHeaders), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void loginAccountFailuresAndRegisterIpAreRateLimitedWith429() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String username = "brute_" + suffix;
        registerAndLogin(username, "10.10.2.1");

        // 3 bad password attempts -> 401; 4th attempt -> 429 RATE_LIMITED
        for (int i = 0; i < 3; i++) {
            var bad = client.postForEntity("/api/v1/auth/login",
                    Map.of("username", username, "password", "WrongPassword123"), String.class);
            assertThat(bad.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        var throttled = client.postForEntity("/api/v1/auth/login",
                Map.of("username", username, "password", "WrongPassword123"), String.class);
        assertThat(throttled.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(throttled.getBody()).contains("RATE_LIMITED");

        // Exceed register IP limit (configured as 8 in test properties)
        HttpStatus lastStatus = HttpStatus.CREATED;
        for (int i = 0; i < 12; i++) {
            var reg = client.postForEntity("/api/v1/auth/register",
                    Map.of("username", "reglim_" + i + "_" + suffix,
                            "password", "SafePassword123",
                            "nickname", "Lim " + i),
                    String.class);
            lastStatus = HttpStatus.valueOf(reg.getStatusCode().value());
            if (lastStatus == HttpStatus.TOO_MANY_REQUESTS) {
                break;
            }
        }
        assertThat(lastStatus).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
    }

    @Test
    void incorrectResultSizeMapsTo500InsteadOf401InvalidCredentials() throws Exception {
        var method = GlobalExceptionHandler.class.getDeclaredMethod(
                "unexpectedResultSize", IncorrectResultSizeDataAccessException.class, jakarta.servlet.http.HttpServletRequest.class);
        method.setAccessible(true);
        @SuppressWarnings("unchecked")
        var response = (org.springframework.http.ResponseEntity<com.heluo.museum.common.error.ApiError>) method.invoke(
                exceptionHandler,
                new IncorrectResultSizeDataAccessException(1, 2),
                new MockHttpServletRequest("GET", "/api/v1/internal-check"));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody().code()).isEqualTo("INTERNAL_ERROR");
        assertThat(response.getBody().message()).doesNotContain("用户名或密码错误");
    }

    @Test
    void adminContentControllerRecordsAuditLogsAcrossCategoryArtifactAndArticleLifecycle() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = createAdminToken("cnt_admin_" + suffix);
        HttpHeaders adminHeaders = authHeaders(adminToken);

        String catCode = "CAT_" + suffix.toUpperCase();
        var catCreate = client.postForEntity("/api/v1/admin/categories",
                new HttpEntity<>(Map.of("code", catCode, "name", "审计分类" + suffix, "sortOrder", 99, "enabled", true), adminHeaders),
                String.class);
        assertThat(catCreate.getStatusCode()).isEqualTo(HttpStatus.OK);
        long catId = mapper.readTree(catCreate.getBody()).path("data").path("id").asLong();

        var catUpdate = client.exchange("/api/v1/admin/categories/" + catId, HttpMethod.PATCH,
                new HttpEntity<>(Map.of("code", catCode, "name", "审计分类改" + suffix, "sortOrder", 98, "enabled", true), adminHeaders),
                String.class);
        assertThat(catUpdate.getStatusCode()).isEqualTo(HttpStatus.OK);

        String artSlug = "audit-art-" + suffix;
        var artCreate = client.postForEntity("/api/v1/admin/artifacts",
                new HttpEntity<>(Map.of("categoryId", catId, "title", "审计文物", "slug", artSlug, "content", "正文"), adminHeaders),
                String.class);
        assertThat(artCreate.getStatusCode()).isEqualTo(HttpStatus.OK);
        long artId = mapper.readTree(artCreate.getBody()).path("data").path("id").asLong();

        assertThat(client.exchange("/api/v1/admin/artifacts/" + artId, HttpMethod.PATCH,
                new HttpEntity<>(Map.of("title", "审计文物更新"), adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/artifacts/" + artId + "/publish",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/artifacts/" + artId + "/withdraw",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.exchange("/api/v1/admin/artifacts/" + artId, HttpMethod.DELETE,
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/artifacts/" + artId + "/restore",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);

        String postSlug = "audit-post-" + suffix;
        var postCreate = client.postForEntity("/api/v1/admin/articles",
                new HttpEntity<>(Map.of("categoryId", catId, "title", "审计文章", "slug", postSlug, "summary", "摘要", "content", "正文"), adminHeaders),
                String.class);
        assertThat(postCreate.getStatusCode()).isEqualTo(HttpStatus.OK);
        long postId = mapper.readTree(postCreate.getBody()).path("data").path("id").asLong();

        assertThat(client.exchange("/api/v1/admin/articles/" + postId, HttpMethod.PATCH,
                new HttpEntity<>(Map.of("title", "审计文章更新"), adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/articles/" + postId + "/publish",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/articles/" + postId + "/withdraw",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.exchange("/api/v1/admin/articles/" + postId, HttpMethod.DELETE,
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(client.postForEntity("/api/v1/admin/articles/" + postId + "/restore",
                new HttpEntity<>(adminHeaders), String.class).getStatusCode()).isEqualTo(HttpStatus.OK);

        List<String> categoryActions = jdbc.queryForList(
                "select action from operation_logs where module='CONTENT' and target_type='CATEGORY' and target_id=?",
                String.class, String.valueOf(catId));
        assertThat(categoryActions).containsExactlyInAnyOrder("CATEGORY_CREATE", "CATEGORY_UPDATE");

        List<String> artifactActions = jdbc.queryForList(
                "select action from operation_logs where module='CONTENT' and target_type='ARTIFACT' and target_id=?",
                String.class, String.valueOf(artId));
        assertThat(artifactActions).containsExactlyInAnyOrder(
                "ARTIFACT_CREATE", "ARTIFACT_UPDATE", "ARTIFACT_PUBLISH", "ARTIFACT_WITHDRAW", "ARTIFACT_DELETE", "ARTIFACT_RESTORE");

        List<String> articleActions = jdbc.queryForList(
                "select action from operation_logs where module='CONTENT' and target_type='ARTICLE' and target_id=?",
                String.class, String.valueOf(postId));
        assertThat(articleActions).containsExactlyInAnyOrder(
                "ARTICLE_CREATE", "ARTICLE_UPDATE", "ARTICLE_PUBLISH", "ARTICLE_WITHDRAW", "ARTICLE_DELETE", "ARTICLE_RESTORE");
    }

    @Test
    void securityHeadersArePresentOnApiEndpoints() {
        var health = client.getForEntity("/api/v1/health", String.class);
        assertThat(health.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(health.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(health.getHeaders().getFirst("Referrer-Policy")).isEqualTo("strict-origin-when-cross-origin");
        assertThat(health.getHeaders().getFirst("Permissions-Policy")).isEqualTo("camera=(), microphone=(), geolocation=()");
        assertThat(health.getHeaders().getFirst("X-Frame-Options")).isEqualTo("SAMEORIGIN");
        assertThat(health.getHeaders().getFirst("Content-Security-Policy"))
                .contains("default-src 'self'")
                .contains("'wasm-unsafe-eval'")
                .contains("worker-src 'self' blob:")
                .contains("frame-ancestors 'self'");
    }

    private String registerAndLogin(String username, String ip) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", ip);
        var reg = client.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123", "nickname", "测试用户"), json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        var login = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode root = mapper.readTree(login.getBody());
        return root.path("data").path("accessToken").asText();
    }

    private String createAdminToken(String username) throws Exception {
        String password = "SafePassword123";
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode(password), "安全管理员");
        long adminId = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                adminId, adminId);
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        var login = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", password), json),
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
}
