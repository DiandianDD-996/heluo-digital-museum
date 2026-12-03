package com.heluo.museum.auth;

import com.heluo.museum.common.api.ApiResponse;
import com.heluo.museum.common.audit.OperationLogService;
import com.heluo.museum.common.error.ConflictException;
import com.heluo.museum.common.error.ContentPage;
import com.heluo.museum.common.error.ResourceNotFoundException;
import com.heluo.museum.common.notification.NotificationService;
import com.heluo.museum.common.web.CsvExportSupport;
import org.springframework.transaction.annotation.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** User administration. SecurityConfiguration restricts this controller to ADMIN. */
@RestController
@RequestMapping("/api/v1/admin/users")
public class AdminUserController {
    private static final Set<String> VALID_STATUSES = Set.of("ACTIVE", "DISABLED");
    private static final Set<String> VALID_ROLES = Set.of("USER", "ADMIN", "CURATOR", "RECEPTIONIST", "STORE_MANAGER");

    private final JdbcTemplate jdbc;
    private final OperationLogService operationLogService;
    private final NotificationService notificationService;
    private final Clock clock;
    private final BCryptPasswordEncoder passwordEncoder = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    AdminUserController(JdbcTemplate jdbc, OperationLogService operationLogService, NotificationService notificationService, Clock clock) {
        this.jdbc = jdbc;
        this.operationLogService = operationLogService;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @GetMapping
    public ApiResponse<ContentPage<UserAdminView>> list(@RequestParam(defaultValue = "1") int page,
                                                        @RequestParam(defaultValue = "20") int size,
                                                        @RequestParam(required = false) String keyword,
                                                        @RequestParam(required = false) String status) {
        if (page < 1 || size < 1 || size > 100) {
            throw new IllegalArgumentException("page 必须大于 0，size 必须在 1 到 100 之间");
        }
        StringBuilder where = new StringBuilder(" where u.deleted_at is null");
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank()) {
            String normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!VALID_STATUSES.contains(normalizedStatus)) {
                throw new IllegalArgumentException("用户状态不合法");
            }
            where.append(" and u.status=?");
            params.add(normalizedStatus);
        }
        if (keyword != null && !keyword.isBlank()) {
            String escaped = CsvExportSupport.escapeLike(keyword.trim().toLowerCase(Locale.ROOT));
            String pattern = "%" + escaped + "%";
            where.append(" and (lower(u.username) like ? escape '!'"
                    + " or lower(u.nickname) like ? escape '!'"
                    + " or lower(coalesce(u.email,'')) like ? escape '!'"
                    + " or lower(coalesce(u.phone,'')) like ? escape '!')");
            for (int i = 0; i < 4; i++) {
                params.add(pattern);
            }
        }
        long total = jdbc.queryForObject("select count(*) from users u" + where, Long.class, params.toArray());
        List<Object> dataArguments = new ArrayList<>(params);
        dataArguments.add(size);
        dataArguments.add((page - 1) * size);
        List<UserAdminView> items = jdbc.query(
                "select u.id,u.username,u.nickname,u.email,u.phone,u.status,u.created_at,"
                        + "group_concat(r.code order by r.code separator ',') role_codes from users u "
                        + "left join user_roles ur on ur.user_id=u.id left join roles r on r.id=ur.role_id" + where
                        + " group by u.id,u.username,u.nickname,u.email,u.phone,u.status,u.created_at"
                        + " order by u.created_at desc,u.id desc limit ? offset ?",
                (rs, rowNum) -> new UserAdminView(rs.getLong("id"), rs.getString("username"), rs.getString("nickname"),
                        empty(rs.getString("email")), empty(rs.getString("phone")), rs.getString("status"),
                        parseRoles(rs.getString("role_codes")), rs.getTimestamp("created_at").toInstant().toString()),
                dataArguments.toArray());
        return ApiResponse.ok(ContentPage.of(items, page, size, total), "admin-users");
    }

    @PostMapping
    @Transactional
    public ApiResponse<UserAdminView> create(Authentication authentication, @Valid @RequestBody CreateUser body) {
        List<String> rolesToAssign = normalizeRoles(body.roles(), List.of("USER"));
        String email = blank(body.email());
        String phone = blank(body.phone());
        if (count("select count(*) from users where username=?", body.username()) > 0
                || (email != null && count("select count(*) from users where email=?", email) > 0)
                || (phone != null && count("select count(*) from users where phone=?", phone) > 0)) {
            throw new ConflictException("用户名、邮箱或手机号已被使用");
        }
        long actorId = actorId(authentication);
        jdbc.update("insert into users(username,password_hash,nickname,email,phone) values(?,?,?,?,?)", body.username(),
                passwordEncoder.encode(body.password()), body.nickname(), email, phone);
        long id = jdbc.queryForObject("select id from users where username=?", Long.class, body.username());
        for (String roleCode : rolesToAssign) {
            jdbc.update("insert into user_roles(user_id,role_id,assigned_by) select ?,id,? from roles where code=?",
                    id, actorId, roleCode);
        }
        operationLogService.record(actorId, "USER", "CREATE", "USER", String.valueOf(id));
        return ApiResponse.ok(userById(id), "admin-user-create");
    }

    @PatchMapping("/{id}/roles")
    @Transactional
    public ApiResponse<UserAdminView> updateRoles(Authentication authentication, @PathVariable long id,
                                                   @Valid @RequestBody RoleUpdate body) {
        long actorId = actorId(authentication);
        List<String> targetRoles = normalizeRoles(body.roles(), null);
        lockUserRow(id);
        UserAdminView current = userById(id);

        boolean losingAdmin = current.roles().contains("ADMIN") && !targetRoles.contains("ADMIN");
        if (losingAdmin) {
            if (id == actorId) {
                throw new ConflictException("禁止取消当前登录管理员自身的 ADMIN 角色");
            }
            if ("ACTIVE".equals(current.status()) && countOtherActiveAdmins(id) == 0) {
                throw new ConflictException("系统至少需保留一名活跃管理员，禁止移除最后一个 ADMIN 权限");
            }
        }

        boolean rolesChanged = !Set.copyOf(current.roles()).equals(Set.copyOf(targetRoles));
        jdbc.update("delete from user_roles where user_id=?", id);
        for (String roleCode : targetRoles) {
            jdbc.update("insert into user_roles(user_id,role_id,assigned_by) select ?,id,? from roles where code=?",
                    id, actorId, roleCode);
        }
        if (rolesChanged && id != actorId) {
            jdbc.update("update auth_sessions set revoked_at=? where user_id=? and revoked_at is null",
                    Timestamp.from(clock.instant()), id);
        }
        operationLogService.record(actorId, "USER", "ROLE_UPDATE", "USER", String.valueOf(id));
        return ApiResponse.ok(userById(id), "admin-user-roles");
    }

    @PatchMapping("/{id}/status")
    @Transactional
    public ApiResponse<UserAdminView> updateStatus(Authentication authentication, @PathVariable long id,
                                                    @Valid @RequestBody StatusUpdate body) {
        long actorId = actorId(authentication);
        lockUserRow(id);
        UserAdminView user = userById(id);
        if ("DISABLED".equals(body.status())) {
            if (id == actorId) {
                throw new ConflictException("禁止禁用当前正在使用的管理员账号");
            }
            if (user.roles().contains("ADMIN") && countOtherActiveAdmins(id) == 0) {
                throw new ConflictException("系统至少需保留一名活跃管理员，禁止禁用最后一个 ADMIN 账号");
            }
        }
        jdbc.update("update users set status=? where id=?", body.status(), id);
        if ("DISABLED".equals(body.status())) {
            jdbc.update("update auth_sessions set revoked_at=? where user_id=? and revoked_at is null",
                    Timestamp.from(clock.instant()), id);
        }
        operationLogService.record(actorId, "USER", "STATUS_" + body.status(), "USER", String.valueOf(id));
        return ApiResponse.ok(userById(id), "admin-user-status");
    }

    @PostMapping("/{id}/reset-password")
    @Transactional
    public ApiResponse<java.util.Map<String, String>> resetPassword(Authentication authentication, @PathVariable long id) {
        UserAdminView user = userById(id);
        if (user.email().isBlank()) {
            throw new ConflictException("该账号未绑定邮箱，无法发送重置链接");
        }
        String rawToken = newToken();
        Timestamp now = Timestamp.from(clock.instant());
        jdbc.update("update password_reset_tokens set used_at=? where user_id=? and used_at is null", now, id);
        jdbc.update("insert into password_reset_tokens(id,user_id,token_hash,expires_at) values(?,?,?,?)", UUID.randomUUID().toString(),
                id, sha256(rawToken), Timestamp.from(clock.instant().plus(30, ChronoUnit.MINUTES)));
        notificationService.sendPasswordReset(user.email(), rawToken);
        operationLogService.record(actorId(authentication), "USER", "PASSWORD_RESET", "USER", String.valueOf(id));
        return ApiResponse.ok(java.util.Map.of("status", "accepted"), "admin-user-reset-password");
    }

    private UserAdminView userById(long id) {
        List<UserAdminView> users = jdbc.query(
                "select u.id,u.username,u.nickname,u.email,u.phone,u.status,u.created_at,"
                        + "group_concat(r.code order by r.code separator ',') role_codes from users u "
                        + "left join user_roles ur on ur.user_id=u.id left join roles r on r.id=ur.role_id"
                        + " where u.id=? and u.deleted_at is null group by u.id,u.username,u.nickname,u.email,u.phone,u.status,u.created_at",
                (rs, rowNum) -> new UserAdminView(rs.getLong("id"), rs.getString("username"), rs.getString("nickname"),
                        empty(rs.getString("email")), empty(rs.getString("phone")), rs.getString("status"),
                        parseRoles(rs.getString("role_codes")), rs.getTimestamp("created_at").toInstant().toString()), id);
        if (users.isEmpty()) {
            throw new ResourceNotFoundException("用户不存在");
        }
        return users.get(0);
    }

    private void lockUserRow(long id) {
        List<Long> found = jdbc.query(
                "select id from users where id=? and deleted_at is null for update",
                (rs, rowNum) -> rs.getLong(1), id);
        if (found.isEmpty()) {
            throw new ResourceNotFoundException("用户不存在");
        }
    }

    private int countOtherActiveAdmins(long excludedUserId) {
        List<Long> ids = jdbc.query(
                "select u.id from users u where u.status='ACTIVE' and u.deleted_at is null and u.id<>? "
                        + "and exists (select 1 from user_roles ur join roles r on r.id=ur.role_id "
                        + "where ur.user_id=u.id and r.code='ADMIN') for update",
                (rs, rowNum) -> rs.getLong(1), excludedUserId);
        return ids.size();
    }

    private static List<String> parseRoles(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        return Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    private static List<String> normalizeRoles(List<String> requested, List<String> fallback) {
        if (requested == null || requested.isEmpty()) {
            if (fallback != null) {
                return fallback;
            }
            throw new IllegalArgumentException("请至少选择一个有效角色");
        }
        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        for (String role : requested) {
            if (role == null || role.isBlank()) {
                continue;
            }
            String code = role.trim().toUpperCase(Locale.ROOT);
            if (!VALID_ROLES.contains(code)) {
                throw new IllegalArgumentException("不支持的角色编码：" + code);
            }
            normalized.add(code);
        }
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException("请至少选择一个有效角色");
        }
        return List.copyOf(normalized);
    }

    private long count(String sql, Object... values) {
        return jdbc.queryForObject(sql, Long.class, values);
    }

    private static long actorId(Authentication authentication) {
        return (Long) authentication.getPrincipal();
    }

    private String newToken() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sha256(String input) {
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder result = new StringBuilder(64);
            for (byte value : bytes) {
                result.append(String.format("%02x", value));
            }
            return result.toString();
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成安全令牌摘要", exception);
        }
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String empty(String value) {
        return value == null ? "" : value;
    }

    public record UserAdminView(long id, String username, String nickname, String email, String phone, String status,
                                List<String> roles, String createdAt) {
    }

    public record CreateUser(@NotBlank @Pattern(regexp = "[A-Za-z0-9_]{3,32}") String username,
                             @NotBlank @Size(min = 8, max = 72) String password,
                             @NotBlank @Size(max = 50) String nickname, @Email String email, @Size(max = 20) String phone,
                             List<String> roles) {
    }

    public record RoleUpdate(@NotEmpty List<String> roles) {
    }

    public record StatusUpdate(@NotBlank @Pattern(regexp = "ACTIVE|DISABLED") String status) {
    }
}
