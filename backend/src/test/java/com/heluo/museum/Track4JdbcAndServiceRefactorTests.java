package com.heluo.museum;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.heluo.museum.common.web.CsvExportSupport;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
        "spring.datasource.url=jdbc:h2:mem:museum-track4-jdbc;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class Track4JdbcAndServiceRefactorTests {
    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void expiredOrderMockPaymentReturnsConflictYetCommitsCancellationAndReleasesLockedStock() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String adminToken = createStaffAndLogin("t4_adm_" + suffix, "ADMIN");
        String userToken = registerAndLoginUser("t4_usr_" + suffix);

        // Create and publish a souvenir product
        var createdProduct = client.exchange("/api/v1/admin/products", HttpMethod.POST,
                new HttpEntity<>(Map.of(
                        "sku", "T4-" + suffix,
                        "name", "Track4 过期测试文物",
                        "slug", "t4-prod-" + suffix,
                        "summary", "过期事务提交回归",
                        "description", "描述",
                        "price", "28.00",
                        "stockQuantity", 5,
                        "coverImageUrl", "/media/products/river-map-notebook.webp"),
                        authHeaders(adminToken)), String.class);
        assertThat(createdProduct.getStatusCode()).isEqualTo(HttpStatus.OK);
        long productId = mapper.readTree(createdProduct.getBody()).path("data").path("id").asLong();

        var onShelf = client.exchange("/api/v1/admin/products/" + productId + "/on-shelf", HttpMethod.POST,
                new HttpEntity<>(authHeaders(adminToken)), String.class);
        assertThat(onShelf.getStatusCode()).isEqualTo(HttpStatus.OK);

        // User adds item and creates an order
        var addedCart = client.exchange("/api/v1/cart/items", HttpMethod.POST,
                new HttpEntity<>(Map.of("productId", productId, "quantity", 2), authHeaders(userToken)), String.class);
        assertThat(addedCart.getStatusCode()).isEqualTo(HttpStatus.OK);
        long cartItemId = mapper.readTree(addedCart.getBody()).path("data").get(0).path("id").asLong();

        HttpHeaders orderHeaders = authHeaders(userToken);
        orderHeaders.set("Idempotency-Key", "t4-ord-" + suffix);
        var createdOrder = client.exchange("/api/v1/orders", HttpMethod.POST,
                new HttpEntity<>(Map.of("cartItemIds", List.of(cartItemId), "notificationEmail", "t4@example.test"), orderHeaders),
                String.class);
        assertThat(createdOrder.getStatusCode()).isEqualTo(HttpStatus.OK);
        long orderId = mapper.readTree(createdOrder.getBody()).path("data").path("id").asLong();

        Integer lockedBefore = jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, productId);
        assertThat(lockedBefore).isEqualTo(2);

        // Force expiration of the order in DB
        jdbc.update("update orders set expires_at=? where id=?",
                Timestamp.from(Instant.now().minus(5, ChronoUnit.MINUTES)), orderId);

        // Attempt mock payment -> throws PaymentExpiredException (409) yet @Transactional(noRollbackFor=PaymentExpiredException.class) MUST commit cancellation
        HttpHeaders payHeaders = authHeaders(userToken);
        payHeaders.set("Idempotency-Key", "t4-pay-" + suffix);
        var payResponse = client.exchange("/api/v1/orders/" + orderId + "/mock-payment", HttpMethod.POST,
                new HttpEntity<>(payHeaders), String.class);
        assertThat(payResponse.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        String finalStatus = jdbc.queryForObject("select status from orders where id=?", String.class, orderId);
        Integer lockedAfter = jdbc.queryForObject("select locked_stock from products where id=?", Integer.class, productId);
        Integer expireAuditCount = jdbc.queryForObject(
                "select count(*) from operation_logs where module='ORDER' and action='EXPIRE' and target_id=?",
                Integer.class, String.valueOf(orderId));

        assertThat(finalStatus).isEqualTo("CANCELLED");
        assertThat(lockedAfter).isZero();
        assertThat(expireAuditCount).isEqualTo(1);
    }

    @Test
    void csvExportSupportWritesUtf8BomNeutralizesFormulasAndEscapesLike() {
        StringBuilder csv = CsvExportSupport.newBomCsv();
        csv.append(CsvExportSupport.csvCell("=SUM(A1)"))
                .append(',').append(CsvExportSupport.csvCell(" +cmd"))
                .append(',').append(CsvExportSupport.csvCell("-1"))
                .append(',').append(CsvExportSupport.csvCell("@test"))
                .append(',').append(CsvExportSupport.csvCell("hello,\"world\""))
                .append(',').append(CsvExportSupport.csvCell(null));

        var response = CsvExportSupport.csvResponse("sample.csv", csv);
        byte[] bytes = response.getBody();
        assertThat(bytes).isNotNull();
        assertThat(bytes[0]).isEqualTo((byte) 0xEF);
        assertThat(bytes[1]).isEqualTo((byte) 0xBB);
        assertThat(bytes[2]).isEqualTo((byte) 0xBF);
        String text = new String(bytes, StandardCharsets.UTF_8);
        assertThat(text).contains("\"'=SUM(A1)\",\"' +cmd\",\"'-1\",\"'@test\",\"hello,\"\"world\"\"\",\"\"");
        assertThat(CsvExportSupport.escapeLike("a!b%c_d\\e")).isEqualTo("a!!b!%c!_d\\e");
    }

    private String createStaffAndLogin(String username, String roleCode) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "T4管理员");
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code=?),?)",
                id, roleCode, id);
        return login(username);
    }

    private String registerAndLoginUser(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.60." + (Math.abs(username.hashCode()) % 200) + ".1");
        var reg = client.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(Map.of("username", username, "password", "SafePassword123", "nickname", "观众"), json),
                String.class);
        assertThat(reg.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return login(username);
    }

    private String login(String username) throws Exception {
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.61." + (Math.abs(username.hashCode()) % 200) + ".1");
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
}
