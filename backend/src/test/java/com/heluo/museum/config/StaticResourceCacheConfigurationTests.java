package com.heluo.museum.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.profiles.active=test,pocketbay",
        "spring.datasource.url=jdbc:h2:mem:museum-static-cache;MODE=MySQL;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "museum.media.upload-dir=${java.io.tmpdir}/heluo-museum-test-uploads-static-cache",
        "museum.bootstrap.enabled=true",
        "museum.bootstrap.admin-username=static-cache-admin",
        "museum.bootstrap.admin-password=only-for-static-cache-tests"
})
@AutoConfigureMockMvc
class StaticResourceCacheConfigurationTests {
    @Autowired
    MockMvc mvc;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Test
    @org.springframework.transaction.annotation.Transactional
    void publishedDetailsEscapeMetadataAndDraftsNeverExposeIt() throws Exception {
        jdbc.update("update articles set title=?,summary=?,cover_image_url=? where slug='how-to-read-bronze'",
                "A <script> & \"quote\"", "Summary < &", "/media/example.webp");
        mvc.perform(get("/articles/how-to-read-bronze").header("Host", "forged.example"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8))
                        .contains("<title>A &lt;script&gt; &amp; &quot;quote&quot;</title>",
                                "Summary &lt; &amp;", "http://localhost:8088/media/example.webp",
                                "http://localhost:8088/articles/how-to-read-bronze")
                        .doesNotContain("forged.example", "<script>"));
        jdbc.update("update articles set status='DRAFT' where slug='how-to-read-bronze'");
        mvc.perform(get("/articles/how-to-read-bronze")).andExpect(status().isNotFound())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).doesNotContain("Summary"));
    }

    @Test
    void hashedAssetsAreImmutableForGetAndHead() throws Exception {
        mvc.perform(get("/assets/app-abcdefgh.js"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control"))
                        .contains("max-age=31536000", "public", "immutable"));
        mvc.perform(head("/assets/app-abcdefgh.js"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("immutable"));
    }

    @Test
    void versionedMediaSupportsImmutableRangeRequests() throws Exception {
        mvc.perform(get("/media/model-v5.5.glb").header("Range", "bytes=0-3"))
                .andExpect(status().isPartialContent())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("immutable"))
                .andExpect(result -> assertThat(result.getResponse().getHeader("Content-Range")).startsWith("bytes 0-3/"));
        mvc.perform(head("/media/model-v5.5-mobile.glb"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("immutable"));
    }

    @Test
    void unversionedMediaAndFaviconUseShortPublicCaching() throws Exception {
        mvc.perform(get("/media/poster.webp"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control"))
                        .contains("max-age=86400", "public").doesNotContain("immutable"))
                .andExpect(header().exists("Last-Modified"));
        mvc.perform(head("/favicon.svg"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("max-age=86400"));
    }

    @Test
    void htmlRevalidatesAndMissingResourcesAreNeverPubliclyCached() throws Exception {
        mvc.perform(get("/index.html"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-cache, must-revalidate"));
        mvc.perform(get("/exhibits/heluo-bronze-ding-3d"))
                .andExpect(status().isOk())
                .andExpect(content().string(org.hamcrest.Matchers.containsString("og:title")))
                .andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get("/exhibits/fixture")).andExpect(status().isNotFound())
                .andExpect(header().string("Cache-Control", "no-store"));
        var missing = mvc.perform(get("/assets/missing-abcdefgh.js"))
                .andExpect(status().isNotFound())
                .andReturn().getResponse();
        assertThat(missing.getHeader("Cache-Control")).doesNotContain("public", "immutable");
    }

    @Test
    void apiResponsesRemainNoStoreAndPrivateHeadStaysProtected() throws Exception {
        mvc.perform(get("/api/v1/health"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store"));
        mvc.perform(get("/api/v1/exhibits"))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store"));
        mvc.perform(head("/api/v1/orders"))
                .andExpect(status().isUnauthorized())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store"));
    }

    @Test
    void authenticationStateEndpointRequiresAuthenticationAndRemainsNoStore() throws Exception {
        mvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(result -> assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store"))
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).contains("AUTH_REQUIRED"));
    }

    @Test
    void unknownPublicPagesRenderTheSpaWithoutOpeningApiOrManagementPaths() throws Exception {
        mvc.perform(get("/unknown/page"))
                .andExpect(status().isNotFound())
                .andExpect(forwardedUrl("/index.html"));
        mvc.perform(get("/api/v1/unknown"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/actuator/env"))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/assets/missing.js"))
                .andExpect(status().isNotFound());
    }

    @Test
    void pocketbayProfileAppliesCspAndSecurityHeadersAcrossHtmlStaticAndApiRoutes() throws Exception {
        for (String path : new String[] { "/index.html", "/assets/app-abcdefgh.js", "/api/v1/health" }) {
            var response = mvc.perform(get(path)).andExpect(status().isOk()).andReturn().getResponse();
            assertThat(response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
            assertThat(response.getHeader("Referrer-Policy")).isEqualTo("strict-origin-when-cross-origin");
            assertThat(response.getHeader("Permissions-Policy")).isEqualTo("camera=(), microphone=(), geolocation=()");
            assertThat(response.getHeader("X-Frame-Options")).isNull();
            assertThat(response.getHeader("Content-Security-Policy"))
                    .contains("https://*.pocketbay.app")
                    .contains("'wasm-unsafe-eval'")
                    .contains("worker-src 'self' blob:");
        }
    }
}
