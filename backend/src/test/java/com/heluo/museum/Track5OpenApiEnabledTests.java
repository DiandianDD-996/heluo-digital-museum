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
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track5-openapi;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "springdoc.api-docs.enabled=true"
})
@AutoConfigureMockMvc
class Track5OpenApiEnabledTests {
    @Autowired private MockMvc mvc;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void whenExplicitlyEnabledOpenApiStillRequiresAdminAuthentication() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String adminUsername = "t5_en_adm_" + suffix;
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                adminUsername, new BCryptPasswordEncoder().encode("SafePassword123"), "联调管理员");
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, adminUsername);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                id, id);

        String loginBody = mvc.perform(post("/api/v1/auth/login")
                        .header("X-Forwarded-For", "10.52.0.10")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mapper.writeValueAsString(Map.of(
                                "username", adminUsername,
                                "password", "SafePassword123"))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String adminToken = mapper.readTree(loginBody).path("data").path("accessToken").asText();

        // Even when enabled for local integration, unauthenticated requests are blocked
        mvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());

        // Authenticated ADMIN receives valid OpenAPI 3 specification JSON
        String spec = mvc.perform(get("/v3/api-docs").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(spec).contains("\"openapi\"", "/api/v1/health");
    }
}
