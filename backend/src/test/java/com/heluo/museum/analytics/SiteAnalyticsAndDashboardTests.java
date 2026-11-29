package com.heluo.museum.analytics;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
        "spring.datasource.url=jdbc:h2:mem:museum-analytics;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class SiteAnalyticsAndDashboardTests {
    @Autowired private TestRestTemplate restTemplate;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void pageViewDeduplicatesDailyVisitorsIgnoresClientTitleAndRejectsFakeOrUnpublishedSlugs() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String adminToken = createAdminToken("author_an_" + suffix);
        long adminId = jdbc.queryForObject("select id from users where username=?", Long.class, "author_an_" + suffix);
        String catCode = "ANA_" + suffix.toUpperCase();
        jdbc.update("insert into categories(code,name,description,sort_order,enabled) values(?,?,?,1,1)",
                catCode, "统计分类" + suffix, "测试分类");
        long catId = jdbc.queryForObject("select id from categories where code=?", Long.class, catCode);
        String realSlug = "bronze-ding-" + suffix;
        jdbc.update("insert into artifacts(category_id,title,slug,summary,content,status,published_at,created_by,updated_by) "
                        + "values(?,?,?,?,?,'PUBLISHED',current_timestamp(3),?,?)",
                catId, "权威青铜鼎原名", realSlug, "摘要", "正文", adminId, adminId);
        String draftSlug = "draft-ding-" + suffix;
        jdbc.update("insert into artifacts(category_id,title,slug,summary,content,status,created_by,updated_by) "
                        + "values(?,?,?,?,?,'DRAFT',?,?)",
                catId, "未发布草稿", draftSlug, "摘要", "正文", adminId, adminId);

        String visitorA = "v-a-" + UUID.randomUUID();
        String visitorB = "v-b-" + UUID.randomUUID();

        // Client passes forged targetTitle -> must be discarded in favor of authoritative DB title
        var first = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "ARTIFACT", "targetSlug", realSlug, "targetTitle", "恶意篡改热门标题", "visitorId", visitorA),
                String.class);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(first.getBody()).contains("\"recorded\":true");

        var duplicateVisitor = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "ARTIFACT", "targetSlug", realSlug, "targetTitle", "二次篡改标题", "visitorId", visitorA),
                String.class);
        assertThat(duplicateVisitor.getStatusCode()).isEqualTo(HttpStatus.OK);

        var secondVisitor = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "ARTIFACT", "targetSlug", realSlug, "targetTitle", "第三次篡改", "visitorId", visitorB),
                String.class);
        assertThat(secondVisitor.getStatusCode()).isEqualTo(HttpStatus.OK);

        var row = jdbc.queryForMap(
                "select pv_count, uv_count, target_title from site_page_daily_stats where route_type='ARTIFACT' and target_slug=? and is_demo=0",
                realSlug);
        assertThat(((Number) row.get("pv_count")).intValue()).isEqualTo(3);
        assertThat(((Number) row.get("uv_count")).intValue()).isEqualTo(2);
        assertThat(row.get("target_title")).isEqualTo("权威青铜鼎原名");

        // Fake slug & draft slug must be silently dropped without persisting
        var fakeResp = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "ARTIFACT", "targetSlug", "non-existent-" + suffix, "targetTitle", "幽灵标题", "visitorId", visitorA),
                String.class);
        assertThat(fakeResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(fakeResp.getBody()).contains("\"recorded\":false");
        assertThat(jdbc.queryForObject(
                "select count(*) from site_page_daily_stats where target_slug=?", Integer.class, "non-existent-" + suffix))
                .isZero();

        var draftResp = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "ARTIFACT", "targetSlug", draftSlug, "visitorId", visitorA),
                String.class);
        assertThat(draftResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(draftResp.getBody()).contains("\"recorded\":false");

        // Static route ignores client slug & title
        var homeResp = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "HOME", "targetSlug", "forged-home-slug", "targetTitle", "伪造首页", "visitorId", visitorA),
                String.class);
        assertThat(homeResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(homeResp.getBody()).contains("\"recorded\":true");
        assertThat(jdbc.queryForObject(
                "select count(*) from site_page_daily_stats where route_type='HOME' and target_slug='forged-home-slug'",
                Integer.class)).isZero();

        // Unknown routeType still returns 422
        var invalid = restTemplate.postForEntity("/api/v1/analytics/page-view",
                Map.of("routeType", "UNKNOWN_PAGE", "targetSlug", realSlug),
                String.class);
        assertThat(invalid.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(adminToken).isNotBlank();
    }

    @Test
    void analyticsDashboardRequiresAdminReflectsRenamedTitlesAndIsolatesDemoFromRealData() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String userToken = registerAndLogin("viewer_" + suffix);
        String adminToken = createAdminToken("analyst_" + suffix);
        long adminId = jdbc.queryForObject("select id from users where username=?", Long.class, "analyst_" + suffix);

        HttpHeaders userHeaders = authHeaders(userToken);
        HttpHeaders adminHeaders = authHeaders(adminToken);

        assertThat(restTemplate.exchange("/api/v1/admin/dashboard/analytics?days=30",
                HttpMethod.GET, new HttpEntity<>(userHeaders), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(restTemplate.postForEntity("/api/v1/admin/dashboard/demo-analytics/seed",
                new HttpEntity<>(userHeaders), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(restTemplate.exchange("/api/v1/admin/dashboard/demo-analytics",
                HttpMethod.DELETE, new HttpEntity<>(userHeaders), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        var invalidRange = restTemplate.exchange("/api/v1/admin/dashboard/analytics?days=15",
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(invalidRange.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        // Seed published artifact for authoritative join check
        String catCode = "D_" + suffix.toUpperCase();
        jdbc.update("insert into categories(code,name,description,sort_order,enabled) values(?,?,?,2,1)",
                catCode, "看板分类" + suffix, "测试分类");
        long catId = jdbc.queryForObject("select id from categories where code=?", Long.class, catCode);
        String realSlug = "real-jade-" + suffix;
        jdbc.update("insert into artifacts(category_id,title,slug,summary,content,status,published_at,created_by,updated_by) "
                        + "values(?,?,?,?,?,'PUBLISHED',current_timestamp(3),?,?)",
                catId, "真实玉璧旧标题", realSlug, "摘要", "正文", adminId, adminId);

        // Record real views before renaming artifact
        for (int i = 0; i < 10; i++) {
            restTemplate.postForEntity("/api/v1/analytics/page-view",
                    Map.of("routeType", "ARTIFACT", "targetSlug", realSlug, "targetTitle", "被忽略标题", "visitorId", "real-v-" + i + "-" + suffix),
                    String.class);
        }

        // Rename artifact in authoritative catalog -> topContent must reflect new title immediately
        jdbc.update("update artifacts set title=? where slug=?", "真实玉璧权威新名-" + suffix, realSlug);

        var seedResp = restTemplate.postForEntity("/api/v1/admin/dashboard/demo-analytics/seed",
                new HttpEntity<>(adminHeaders), String.class);
        assertThat(seedResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(seedResp.getBody()).contains("\"seeded\":true");

        var demoView = restTemplate.exchange("/api/v1/admin/dashboard/analytics?days=7&includeDemo=true",
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(demoView.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode demoData = mapper.readTree(demoView.getBody()).path("data");
        assertThat(demoData.path("rangeDays").asInt()).isEqualTo(7);
        assertThat(demoData.path("usingDemoTraffic").asBoolean()).isTrue();
        assertThat(demoData.path("trafficSeries").size()).isEqualTo(7);
        assertThat(demoData.path("appointmentSeries").size()).isEqualTo(7);
        assertThat(demoData.path("upcomingSlots").size()).isEqualTo(14);
        assertThat(demoData.path("salesSeries").size()).isEqualTo(7);
        assertThat(demoData.path("kpis").path("periodPv").asLong()).isGreaterThan(100L);
        assertThat(demoData.path("topContent").size()).isGreaterThan(0);

        var realView = restTemplate.exchange("/api/v1/admin/dashboard/analytics?days=30&includeDemo=false",
                HttpMethod.GET, new HttpEntity<>(adminHeaders), String.class);
        assertThat(realView.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode realData = mapper.readTree(realView.getBody()).path("data");
        assertThat(realData.path("usingDemoTraffic").asBoolean()).isFalse();
        assertThat(realData.path("hasRealTraffic").asBoolean()).isTrue();
        assertThat(realData.path("hasDemoTraffic").asBoolean()).isTrue();
        assertThat(realData.path("trafficSeries").size()).isEqualTo(30);
        assertThat(realData.path("topContent").toString()).contains(realSlug).contains("真实玉璧权威新名-" + suffix);

        var clearResp = restTemplate.exchange("/api/v1/admin/dashboard/demo-analytics",
                HttpMethod.DELETE, new HttpEntity<>(adminHeaders), String.class);
        assertThat(clearResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(clearResp.getBody()).contains("\"cleared\":true");

        assertThat(jdbc.queryForObject("select count(*) from site_page_daily_stats where is_demo=1", Integer.class))
                .isZero();
        assertThat(jdbc.queryForObject(
                "select count(*) from site_page_daily_stats where is_demo=0 and target_slug=?",
                Integer.class, realSlug)).isEqualTo(1);
    }

    private String registerAndLogin(String username) {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        var reg = restTemplate.postForEntity("/api/v1/auth/register",
                new HttpEntity<>("{\"username\":\"" + username + "\",\"password\":\"SafePassword123\",\"nickname\":\"访客\"}", json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        var login = restTemplate.postForEntity("/api/v1/auth/login",
                new HttpEntity<>("{\"username\":\"" + username + "\",\"password\":\"SafePassword123\"}", json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return login.getBody().replaceAll(".*\"accessToken\":\"([^\"]+)\".*", "$1");
    }

    private String createAdminToken(String username) {
        String password = "SafePassword123";
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode(password), "数据管理员");
        long adminId = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                adminId, adminId);
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        var login = restTemplate.postForEntity("/api/v1/auth/login",
                new HttpEntity<>("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}", json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return login.getBody().replaceAll(".*\"accessToken\":\"([^\"]+)\".*", "$1");
    }

    private static HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }
}
