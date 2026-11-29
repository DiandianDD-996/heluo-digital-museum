package com.heluo.museum.common.notification;

import com.heluo.museum.common.audit.OperationLogService;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.lang.Nullable;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Sends user notifications through the configured SMTP boundary. Delivery failures retry once with light backoff,
 * record sanitized audit trails, and must not roll back an already completed business transaction.
 */
@Service
public class NotificationService {
    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);
    private final JavaMailSender mailSender;
    private final String from;
    private final String publicBaseUrl;
    private final ApplicationEventPublisher events;
    private final Executor executor;
    private final OperationLogService operationLogService;
    private final long retryDelayMs;

    public NotificationService(@Nullable JavaMailSender mailSender,
                               String from,
                               String publicBaseUrl,
                               ApplicationEventPublisher events,
                               Executor executor) {
        this(mailSender, from, publicBaseUrl, events, executor, null, 0L);
    }

    @Autowired
    public NotificationService(@Nullable JavaMailSender mailSender,
                               @Value("${museum.mail.from}") String from,
                               @Value("${museum.mail.public-base-url}") String publicBaseUrl,
                               ApplicationEventPublisher events,
                               @Qualifier("notificationExecutor") Executor executor,
                               @Nullable OperationLogService operationLogService,
                               @Value("${museum.mail.retry-delay-ms:200}") long retryDelayMs) {
        this.mailSender = mailSender;
        this.from = from;
        this.publicBaseUrl = publicBaseUrl;
        this.events = events;
        this.executor = executor;
        this.operationLogService = operationLogService;
        this.retryDelayMs = Math.max(0L, retryDelayMs);
    }

    public void sendPasswordReset(String email, String rawToken) {
        String resetUrl = UriComponentsBuilder.fromUriString(publicBaseUrl)
                .path("/reset-password")
                .queryParam("token", rawToken)
                .encode(StandardCharsets.UTF_8)
                .toUriString();
        events.publishEvent(new NotificationRequested(email, "重置河洛数字博物馆密码", "请在 30 分钟内打开以下链接设置新密码：\n" + resetUrl
                + "\n\n若非本人操作，请忽略此邮件。", "password-reset"));
    }

    public void sendStatusNotification(String email, String subject, String summary) {
        events.publishEvent(new NotificationRequested(email, subject, summary, "status"));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void dispatch(NotificationRequested notification) {
        try {
            executor.execute(() -> send(notification.email(), notification.subject(), notification.text(), notification.kind()));
        } catch (RejectedExecutionException exception) {
            log.warn("Notification not delivered: kind={}, reason=queue-unavailable", notification.kind());
            recordDeliveryFailure(notification.kind(), "QUEUE_REJECTED");
        }
    }

    private void send(String email, String subject, String text, String kind) {
        if (mailSender == null) {
            log.warn("Notification not delivered: kind={}, reason=smtp-not-configured", kind);
            return;
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(email);
        message.setSubject(subject);
        message.setText(text);

        try {
            mailSender.send(message);
            log.info("Notification delivered: kind={}", kind);
            return;
        } catch (MailException firstFailure) {
            log.warn("Notification first attempt failed, retrying once: kind={}, reason={}",
                    kind, firstFailure.getClass().getSimpleName());
        }

        if (retryDelayMs > 0) {
            try {
                Thread.sleep(retryDelayMs);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
        }

        try {
            mailSender.send(message);
            log.info("Notification delivered on retry: kind={}", kind);
        } catch (MailException finalFailure) {
            String reason = finalFailure.getClass().getSimpleName();
            log.warn("Notification not delivered after retry: kind={}, reason={}", kind, reason);
            recordDeliveryFailure(kind, "SMTP_" + reason);
        }
    }

    private void recordDeliveryFailure(String kind, String reasonCode) {
        if (operationLogService == null) {
            return;
        }
        try {
            String safeTarget = ((kind == null ? "unknown" : kind) + ":" + reasonCode);
            if (safeTarget.length() > 64) {
                safeTarget = safeTarget.substring(0, 64);
            }
            operationLogService.record(null, "NOTIFICATION", "DELIVERY_FAILED", "EMAIL", safeTarget);
        } catch (Exception logException) {
            log.warn("Failed to persist notification failure audit: reason={}", logException.getClass().getSimpleName());
        }
    }

    public record NotificationRequested(String email, String subject, String text, String kind) {}
}
