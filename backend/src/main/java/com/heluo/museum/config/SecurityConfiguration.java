package com.heluo.museum.config;

import com.heluo.museum.auth.JwtAuthenticationFilter;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.function.Supplier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;

@Configuration
@EnableWebSecurity
public class SecurityConfiguration {
    private static final String BASE_CSP =
            "default-src 'self'; "
            + "script-src 'self' 'wasm-unsafe-eval'; "
            + "style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; "
            + "media-src 'self' blob: data:; "
            + "font-src 'self' data:; "
            + "connect-src 'self' blob: data:; "
            + "worker-src 'self' blob:; "
            + "object-src 'none'; "
            + "base-uri 'self'; "
            + "form-action 'self'; ";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JwtAuthenticationFilter jwtAuthenticationFilter,
                                            RestAuthenticationEntryPoint authenticationEntryPoint,
                                            RestAccessDeniedHandler accessDeniedHandler,
                                            Environment environment) throws Exception {
        boolean pocketbay = Arrays.asList(environment.getActiveProfiles()).contains("pocketbay");
        String cspPolicy = BASE_CSP + (pocketbay
                ? "frame-ancestors 'self' https://*.pocketbay.app http://127.0.0.1:* http://localhost:*"
                : "frame-ancestors 'self'");

        return http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf.disable())
                .headers(headers -> {
                    headers.cacheControl(cache -> cache.disable());
                    headers.contentTypeOptions(Customizer.withDefaults());
                    headers.referrerPolicy(referrer -> referrer.policy(
                            ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN));
                    headers.permissionsPolicyHeader(permissions -> permissions.policy(
                            "camera=(), microphone=(), geolocation=()"));
                    headers.contentSecurityPolicy(csp -> csp.policyDirectives(cspPolicy));
                    if (pocketbay) {
                        headers.frameOptions(frame -> frame.disable());
                    } else {
                        headers.frameOptions(frame -> frame.sameOrigin());
                    }
                })
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ERROR, DispatcherType.ASYNC).permitAll()
                        .requestMatchers("/api/v1/health", "/api/v1/ready", "/actuator/health").permitAll()
                        .requestMatchers("/actuator/prometheus").access(SecurityConfiguration::allowPrometheusScrape)
                        .requestMatchers("/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/robots.txt", "/sitemap.xml").permitAll()
                        .requestMatchers(HttpMethod.HEAD, "/robots.txt", "/sitemap.xml").permitAll()
                        .requestMatchers(HttpMethod.POST,
                                "/api/v1/auth/register", "/api/v1/auth/login",
                                "/api/v1/auth/password-reset/request",
                                "/api/v1/auth/password-reset/confirm",
                                "/api/v1/analytics/page-view",
                                "/api/v1/guide/chat", "/api/v1/guide/chat/stream").permitAll()
                        .requestMatchers(HttpMethod.GET,
                                "/", "/index.html", "/favicon.ico", "/favicon.svg", "/assets/**", "/media/**", "/uploads/**",
                                "/explore", "/artifacts/*", "/articles/*", "/exhibits", "/exhibits/*",
                                "/appointment", "/shop", "/login", "/reset-password", "/profile",
                                "/admin", "/admin/**").permitAll()
                        .requestMatchers(HttpMethod.HEAD,
                                "/", "/index.html", "/favicon.ico", "/favicon.svg", "/assets/**", "/media/**", "/uploads/**",
                                "/explore", "/artifacts/*", "/articles/*", "/exhibits", "/exhibits/*",
                                "/appointment", "/shop", "/login", "/reset-password", "/profile",
                                "/admin", "/admin/**").permitAll()
                        .requestMatchers(HttpMethod.GET,
                                "/api/v1/categories/**", "/api/v1/artifacts/**", "/api/v1/articles/**",
                                "/api/v1/exhibits/**", "/api/v1/guide/exhibits/*", "/api/v1/products/**", "/api/v1/search",
                                "/api/v1/appointment-slots/**").permitAll()
                        .requestMatchers("/api/v1/admin/dashboard/demo-analytics/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/admin/dashboard/summary")
                                .hasAnyRole("ADMIN", "CURATOR", "RECEPTIONIST", "STORE_MANAGER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/admin/dashboard/analytics")
                                .hasAnyRole("ADMIN", "CURATOR", "STORE_MANAGER")
                        .requestMatchers("/api/v1/admin/categories/**", "/api/v1/admin/artifacts/**",
                                        "/api/v1/admin/articles/**", "/api/v1/admin/exhibits/**")
                                .hasAnyRole("ADMIN", "CURATOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/admin/media/upload")
                                .hasAnyRole("ADMIN", "CURATOR", "STORE_MANAGER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/admin/appointment-slots",
                                        "/api/v1/admin/appointment-slots/calendar")
                                .hasAnyRole("ADMIN", "RECEPTIONIST")
                        .requestMatchers("/api/v1/admin/appointment-slots/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/admin/appointments/**").hasAnyRole("ADMIN", "RECEPTIONIST")
                        .requestMatchers("/api/v1/admin/products/**", "/api/v1/admin/orders/**")
                                .hasAnyRole("ADMIN", "STORE_MANAGER")
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers(PocketBaySpaController::isPublicPageRequest).permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint(authenticationEntryPoint)
                        .accessDeniedHandler(accessDeniedHandler))
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .build();
    }

    private static AuthorizationDecision allowPrometheusScrape(
            Supplier<Authentication> authentication, RequestAuthorizationContext context) {
        Authentication auth = authentication.get();
        if (auth != null && auth.isAuthenticated()
                && auth.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()))) {
            return new AuthorizationDecision(true);
        }
        return new AuthorizationDecision(isDirectInternalScrape(context.getRequest()));
    }

    private static boolean isDirectInternalScrape(HttpServletRequest request) {
        if (request == null) {
            return false;
        }
        // Any forwarded header indicates traffic arrived via an external/reverse proxy, not an internal container scrape.
        if (hasHeader(request, "X-Forwarded-For")
                || hasHeader(request, "Forwarded")
                || hasHeader(request, "X-Real-IP")
                || hasHeader(request, "X-Forwarded-Host")) {
            return false;
        }
        String remoteAddr = request.getRemoteAddr();
        if (remoteAddr == null || remoteAddr.isBlank()) {
            return false;
        }
        try {
            InetAddress address = InetAddress.getByName(remoteAddr.strip());
            return address.isLoopbackAddress() || address.isSiteLocalAddress() || address.isLinkLocalAddress();
        } catch (UnknownHostException invalid) {
            return false;
        }
    }

    private static boolean hasHeader(HttpServletRequest request, String name) {
        String value = request.getHeader(name);
        return value != null && !value.isBlank();
    }
}
