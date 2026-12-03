package com.heluo.museum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.actuate.observability.AutoConfigureObservability;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track5-obs;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
@AutoConfigureMockMvc
@AutoConfigureObservability
class Track5ObservabilityAndSecurityTests {
    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void prometheusIsExposedForDirectInternalScrapesAndBlockedForProxiedOrPublicRequests() throws Exception {
        String suffix = shortSuffix();
        String userToken = registerAndLoginUser("t5_usr_" + suffix);
        String adminToken = createAdminAndLogin("t5_adm_" + suffix);

        // Direct loopback scrape without proxy headers succeeds
        mvc.perform(get("/actuator/prometheus")
                        .with(req -> {
                            req.setRemoteAddr("127.0.0.1");
                            return req;
                        }))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString())
                        .contains("# HELP", "# TYPE", "jvm_"));

        // Direct private docker network scrape without proxy headers succeeds
        mvc.perform(get("/actuator/prometheus")
                        .with(req -> {
                            req.setRemoteAddr("172.30.88.50");
                            return req;
                        }))
                .andExpect(status().isOk());

        // Anonymous request with X-Forwarded-For or public IP is rejected
        mvc.perform(get("/actuator/prometheus")
                        .header("X-Forwarded-For", "203.0.113.10")
                        .with(req -> {
                            req.setRemoteAddr("172.30.88.10");
                            return req;
                        }))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/actuator/prometheus")
                        .with(req -> {
                            req.setRemoteAddr("203.0.113.10");
                            return req;
                        }))
                .andExpect(status().isUnauthorized());

        // Authenticated non-admin user via proxy or public IP receives 403
        mvc.perform(get("/actuator/prometheus")
                        .header("Authorization", "Bearer " + userToken)
                        .header("X-Forwarded-For", "203.0.113.10"))
                .andExpect(status().isForbidden());

        mvc.perform(get("/actuator/prometheus")
                        .header("Authorization", "Bearer " + userToken)
                        .header("X-Real-IP", "198.51.100.20"))
                .andExpect(status().isForbidden());

        // Authenticated ADMIN can query Prometheus metrics
        mvc.perform(get("/actuator/prometheus")
                        .header("Authorization", "Bearer " + adminToken)
                        .header("X-Forwarded-For", "203.0.113.10"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).contains("# TYPE"));
    }

    @Test
    void openApiDocsAndSwaggerUiAreDisabledByDefault() throws Exception {
        String suffix = shortSuffix();
        String userToken = registerAndLoginUser("t5_oas_usr_" + suffix);
        String adminToken = createAdminAndLogin("t5_oas_adm_" + suffix);

        mvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/v3/api-docs").header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden());
        mvc.perform(get("/v3/api-docs").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNotFound());
        mvc.perform(get("/swagger-ui/index.html").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNotFound());
    }

    private String createAdminAndLogin(String username) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "观测管理员");
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                id, id);
        return login(username);
    }

    private String registerAndLoginUser(String username) throws Exception {
        mvc.perform(post("/api/v1/auth/register")
                        .header("X-Forwarded-For", "10.50." + (Math.abs(username.hashCode()) % 200) + ".1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "SafePassword123",
                                "nickname", "观众"))))
                .andExpect(status().isCreated());
        return login(username);
    }

    private String login(String username) throws Exception {
        String body = mvc.perform(post("/api/v1/auth/login")
                        .header("X-Forwarded-For", "10.51." + (Math.abs(username.hashCode()) % 200) + ".1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "SafePassword123"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).path("data").path("accessToken").asText();
    }

    private static String shortSuffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }
}
