package com.heluo.museum.auth;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
  private static final Duration MIN_TTL = Duration.ofMinutes(5);
  private static final Duration MAX_TTL = Duration.ofDays(7);

  private final String secret;
  private final Duration accessTokenTtl;
  private final Clock clock;

  public JwtService(String secret) {
    this(secret, Duration.ofHours(8), Clock.systemUTC());
  }

  @Autowired
  public JwtService(
      @Value("${museum.security.jwt-secret:}") String secret,
      @Value("${museum.security.access-token-ttl:PT8H}") Duration accessTokenTtl,
      Clock clock) {
    if (accessTokenTtl == null || accessTokenTtl.compareTo(MIN_TTL) < 0 || accessTokenTtl.compareTo(MAX_TTL) > 0) {
      throw new IllegalArgumentException("museum.security.access-token-ttl must be between PT5M and P7D");
    }
    this.secret = secret;
    this.accessTokenTtl = accessTokenTtl;
    this.clock = clock == null ? Clock.systemUTC() : clock;
  }

  public byte[] secretBytes() { return secret.getBytes(StandardCharsets.UTF_8); }

  public Duration accessTokenTtl() { return accessTokenTtl; }

  public Token issue(long userId) {
    if (secret.length() < 32) throw new IllegalStateException("MUSEUM_JWT_SECRET must be at least 32 characters");
    String id = UUID.randomUUID().toString();
    Instant now = clock.instant();
    Instant expires = now.plus(accessTokenTtl);
    SecretKey key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    String token = Jwts.builder()
        .subject(String.valueOf(userId))
        .id(id)
        .issuedAt(java.util.Date.from(now))
        .expiration(java.util.Date.from(expires))
        .signWith(key)
        .compact();
    return new Token(id, token, expires);
  }

  public record Token(String id, String value, Instant expiresAt) {}
}
