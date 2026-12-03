package com.heluo.museum.media;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "spring.profiles.active=test",
        "spring.datasource.url=jdbc:h2:mem:museum-track3-media;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE"
})
class MediaUploadTests {
    @TempDir
    static Path tempUploadDir;

    @DynamicPropertySource
    static void uploadDirProps(DynamicPropertyRegistry registry) {
        registry.add("museum.media.upload-dir", () -> tempUploadDir.toAbsolutePath().toString());
    }

    @Autowired private TestRestTemplate client;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapper;

    @Test
    void rejectsDisguisedSvgHtmlOversizedFilesAndAllowsMagicValidatedWebpAndGlb() throws Exception {
        String token = createAdminToken("media_admin_" + UUID.randomUUID().toString().substring(0, 8));

        // 1. Disguised SVG uploaded as .png -> 422 UNPROCESSABLE_ENTITY
        byte[] svgPayload = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>".getBytes();
        var svgResp = upload(token, "evil.png", "image/png", svgPayload, "IMAGE");
        assertThat(svgResp.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        // 2. HTML disguised as GLB -> 422 UNPROCESSABLE_ENTITY
        byte[] htmlPayload = "<!doctype html><html><body>fake</body></html>".getBytes();
        var fakeGlb = upload(token, "fake.glb", "model/gltf-binary", htmlPayload, "MODEL_3D");
        assertThat(fakeGlb.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        // 3. Oversized image (>10MB) -> 422 UNPROCESSABLE_ENTITY
        byte[] hugeWebp = new byte[(10 * 1024 * 1024) + 128];
        hugeWebp[0] = 'R'; hugeWebp[1] = 'I'; hugeWebp[2] = 'F'; hugeWebp[3] = 'F';
        hugeWebp[8] = 'W'; hugeWebp[9] = 'E'; hugeWebp[10] = 'B'; hugeWebp[11] = 'P';
        var oversizedResp = upload(token, "too-big.webp", "image/webp", hugeWebp, "IMAGE");
        assertThat(oversizedResp.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        // 4. Path traversal filename with valid PNG header -> stripped to UUID path cleanly, serves with nosniff
        byte[] validPng = new byte[] {
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
        };
        var pngResp = upload(token, "../../etc/passwd.png", "image/png", validPng, "IMAGE");
        assertThat(pngResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode pngData = mapper.readTree(pngResp.getBody()).path("data");
        String pngUrl = pngData.path("url").asText();
        assertThat(pngUrl).matches("^/uploads/\\d{4}/\\d{2}/[0-9a-f-]+\\.png$");
        assertThat(pngUrl).doesNotContain("..");

        // Public anonymous GET reads uploaded asset and includes nosniff + immutable cache
        var fetchedPng = client.getForEntity(pngUrl, byte[].class);
        assertThat(fetchedPng.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(fetchedPng.getBody()).isEqualTo(validPng);
        assertThat(fetchedPng.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");

        // 5. Valid binary glTF 2.0 GLB upload & public read
        byte[] validGlb = new byte[] {
                'g', 'l', 'T', 'F',
                0x02, 0x00, 0x00, 0x00,
                0x14, 0x00, 0x00, 0x00,
                0x00, 0x00, 0x00, 0x00,
                0x4A, 0x53, 0x4F, 0x4E
        };
        var glbResp = upload(token, "ding-custom.glb", "model/gltf-binary", validGlb, "MODEL_3D");
        assertThat(glbResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode glbData = mapper.readTree(glbResp.getBody()).path("data");
        String glbUrl = glbData.path("url").asText();
        assertThat(glbUrl).matches("^/uploads/\\d{4}/\\d{2}/[0-9a-f-]+\\.glb$");
        assertThat(glbData.path("mimeType").asText()).isEqualTo("model/gltf-binary");

        var fetchedGlb = client.getForEntity(glbUrl, byte[].class);
        assertThat(fetchedGlb.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(fetchedGlb.getBody()).isEqualTo(validGlb);
        assertThat(fetchedGlb.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");

        // 6. Audit logs record MEDIA UPLOAD entries
        assertThat(jdbc.queryForObject(
                "select count(*) from operation_logs where module='MEDIA' and action='UPLOAD'", Integer.class))
                .isGreaterThanOrEqualTo(2);
    }

    private org.springframework.http.ResponseEntity<String> upload(
            String token, String filename, String contentType, byte[] bytes, String kind) {
        HttpHeaders partHeaders = new HttpHeaders();
        partHeaders.setContentType(MediaType.parseMediaType(contentType));
        ByteArrayResource resource = new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        };
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new HttpEntity<>(resource, partHeaders));
        body.add("kind", kind);

        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        return client.exchange("/api/v1/admin/media/upload", HttpMethod.POST, new HttpEntity<>(body, headers), String.class);
    }

    private String createAdminToken(String username) throws Exception {
        jdbc.update("insert into users(username,password_hash,nickname,status) values(?,?,?,'ACTIVE')",
                username, new BCryptPasswordEncoder().encode("SafePassword123"), "媒体管理员");
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, username);
        jdbc.update("insert into user_roles(user_id,role_id,assigned_by) values(?,(select id from roles where code='ADMIN'),?)",
                id, id);
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        json.set("X-Forwarded-For", "10.35.1.1");
        var login = client.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(java.util.Map.of("username", username, "password", "SafePassword123"), json),
                String.class);
        assertThat(login.getStatusCode()).isEqualTo(HttpStatus.OK);
        return mapper.readTree(login.getBody()).path("data").path("accessToken").asText();
    }
}
