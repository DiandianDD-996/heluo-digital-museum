package com.heluo.museum;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track3-rbac;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class Track3RbacAndLockoutTests {
    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void enforcesFourRolePermissionMatrixAcrossAllAdminEndpoints() throws Exception {
        String suffix = shortSuffix();
        String adminToken = createStaffAndLogin("rbac_adm_" + suffix, "ADMIN");

        // Admin creates staff accounts with specialized roles via POST /api/v1/admin/users
        String curatorUsername = "rbac_cur_" + suffix;
        String recepUsername = "rbac_rec_" + suffix;
        String storeUsername = "rbac_sto_" + suffix;

        createStaffViaApi(adminToken, curatorUsername, List.of("CURATOR"));
        createStaffViaApi(adminToken, recepUsername, List.of("RECEPTIONIST"));
        createStaffViaApi(adminToken, storeUsername, List.of("STORE_MANAGER"));

        String curatorToken = login(curatorUsername);
        String recepToken = login(recepUsername);
        String storeToken = login(storeUsername);
        String userToken = registerAndLoginUser("rbac_usr_" + suffix);

        // Public USER -> 403 across all admin modules
        assertStatus("/api/v1/admin/dashboard/summary", HttpMethod.GET, userToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/appointments", HttpMethod.GET, userToken, HttpStatus.FORBIDDEN);

        // CURATOR matrix: dashboard/summary & analytics 200; demo seed 403; curation 200; appointments/slots/products/orders/users/guide/logs 403
        assertStatus("/api/v1/admin/dashboard/summary", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/dashboard/analytics", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/dashboard/demo-analytics/seed", HttpMethod.POST, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/categories", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/artifacts", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/articles", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/exhibits", HttpMethod.GET, curatorToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/appointments", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/appointment-slots/calendar?month=2026-12", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/products", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/orders", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/users", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/guide/overview", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/operation-logs", HttpMethod.GET, curatorToken, HttpStatus.FORBIDDEN);

        // RECEPTIONIST matrix: summary 200; analytics 403; slots GET 200; slots write 403; appointments 200; curation/store/gov 403
        assertStatus("/api/v1/admin/dashboard/summary", HttpMethod.GET, recepToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/dashboard/analytics", HttpMethod.GET, recepToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/appointment-slots/calendar?month=2026-12", HttpMethod.GET, recepToken, HttpStatus.OK);
        assertJsonStatus("/api/v1/admin/appointment-slots/batch-generate", HttpMethod.POST, recepToken, Map.of(), HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/appointments", HttpMethod.GET, recepToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/categories", HttpMethod.GET, recepToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/products", HttpMethod.GET, recepToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/users", HttpMethod.GET, recepToken, HttpStatus.FORBIDDEN);

        // STORE_MANAGER matrix: summary & analytics 200; demo clear 403; products & orders 200; curation/appointments/gov 403
        assertStatus("/api/v1/admin/dashboard/summary", HttpMethod.GET, storeToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/dashboard/analytics", HttpMethod.GET, storeToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/dashboard/demo-analytics", HttpMethod.DELETE, storeToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/products", HttpMethod.GET, storeToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/orders", HttpMethod.GET, storeToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/categories", HttpMethod.GET, storeToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/artifacts", HttpMethod.GET, storeToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/appointments", HttpMethod.GET, storeToken, HttpStatus.FORBIDDEN);
        assertStatus("/api/v1/admin/users", HttpMethod.GET, storeToken, HttpStatus.FORBIDDEN);

        // ADMIN retains full access across every module
        assertStatus("/api/v1/admin/dashboard/analytics", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/categories", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/appointments", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/products", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/users", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/guide/overview", HttpMethod.GET, adminToken, HttpStatus.OK);
        assertStatus("/api/v1/admin/operation-logs", HttpMethod.GET, adminToken, HttpStatus.OK);
    }

    @Test
    void enforcesAntiSelfLockoutAndRevokesSessionsOnRoleChange() throws Exception {
        String suffix = shortSuffix();
        List<Long> previousActiveAdmins = jdbc.queryForList("""
                select u.id from users u join user_roles ur on ur.user_id=u.id join roles r on r.id=ur.role_id
                where r.code='ADMIN' and u.status='ACTIVE' and u.deleted_at is null
                """, Long.class);
        if (!previousActiveAdmins.isEmpty()) {
            jdbc.update("""
                    update users set status='DISABLED' where id in (
                      select ur.user_id from user_roles ur join roles r on r.id=ur.role_id where r.code='ADMIN'
                    )
                    """);
        }
        try {
            String soleAdminUser = "sole_adm_" + suffix;
            String soleToken = createStaffAndLogin(soleAdminUser, "ADMIN");
            long soleAdminId = jdbc.queryForObject("select id from users where username=?", Long.class, soleAdminUser);

            // 1. Sole active ADMIN cannot disable self -> 409 CONFLICT
            assertJsonStatus("/api/v1/admin/users/" + soleAdminId + "/status",
                    HttpMethod.PATCH, soleToken, Map.of("status", "DISABLED"), HttpStatus.CONFLICT);

            // 2. Sole active ADMIN cannot demote self -> 409 CONFLICT
            assertJsonStatus("/api/v1/admin/users/" + soleAdminId + "/roles",
                    HttpMethod.PATCH, soleToken, Map.of("roles", List.of("CURATOR")), HttpStatus.CONFLICT);

            // 3. Create a second active ADMIN -> soleAdmin can manage the second ADMIN, while self-disable remains 409
            String secondAdminUser = "sec_adm_" + suffix;
            long secondAdminId = createStaffViaApi(soleToken, secondAdminUser, List.of("ADMIN"));
            String secondAdminToken = login(secondAdminUser);

            // Self disable is still 409 even with 2 admins!
            assertJsonStatus("/api/v1/admin/users/" + secondAdminId + "/status",
                    HttpMethod.PATCH, secondAdminToken, Map.of("status", "DISABLED"), HttpStatus.CONFLICT);

            // SoleAdmin demotes secondAdmin to RECEPTIONIST -> 200 OK & immediately revokes secondAdmin's old JWT (401)
            assertJsonStatus("/api/v1/admin/users/" + secondAdminId + "/roles",
                    HttpMethod.PATCH, soleToken, Map.of("roles", List.of("RECEPTIONIST")), HttpStatus.OK);
            assertStatus("/api/v1/auth/me", HttpMethod.GET, secondAdminToken, HttpStatus.UNAUTHORIZED);

            // Re-login gets new token with RECEPTIONIST role only -> appointments ok, users forbidden
            String freshRecepToken = login(secondAdminUser);
            assertStatus("/api/v1/admin/appointments", HttpMethod.GET, freshRecepToken, HttpStatus.OK);
            assertStatus("/api/v1/admin/users", HttpMethod.GET, freshRecepToken, HttpStatus.FORBIDDEN);
        } finally {
            for (Long id : previousActiveAdmins) {
                jdbc.update("update users set status='ACTIVE' where id=?", id);
            }
        }
    }

    private void assertStatus(String path, HttpMethod method, String token, HttpStatus expected) {
        var resp = client.exchange(path, method, new HttpEntity<>(authHeaders(token)), String.class);
        assertThat(resp.getStatusCode()).as("%s %s", method, path).isEqualTo(expected);
    }

    private void assertJsonStatus(String path, HttpMethod method, String token, Object payload, HttpStatus expected) {
        var resp = client.exchange(path, method, new HttpEntity<>(payload, authHeaders(token)), String.class);
        assertThat(resp.getStatusCode()).as("%s %s", method, path).isEqualTo(expected);
    }

    private long createStaffViaApi(String adminToken, String username, List<String> roles) throws Exception {
        var resp = client.exchange("/api/v1/admin/users", HttpMethod.POST,
                new HttpEntity<>(Map.of(
                        "username", username,
                        "password", "SafePassword123",
                        "nickname", "职员_" + username,
                        "roles", roles), authHeaders(adminToken)),
                String.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode data = mapper.readTree(resp.getBody()).path("data");
        return data.path("id").asLong();
    }

    private String createStaffAndLogin(String username, String roleCode) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "员工_" + roleCode);
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code=?),?)",
                id, roleCode, id);
        return login(username);
    }

    private String registerAndLoginUser(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.40." + (Math.abs(username.hashCode()) % 200) + ".1");
        var reg = client.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123", "nickname", "观众"), json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return login(username);
    }

    private String login(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.41." + (Math.abs(username.hashCode()) % 200) + ".1");
        var res = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(res.getBody()).path("data").path("accessToken").asText();
    }

    private static HttpHeaders authHeaders(String token) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(token);
        h.setContentType(MediaType.APPLICATION_JSON);
        return h;
    }

    private static String shortSuffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }
}
