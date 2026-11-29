package com.heluo.museum.store;

import com.heluo.museum.common.audit.OperationLogService;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Releases stock in fixed product_id ASC order for pending orders whose 30-minute mock-payment window expired. */
@Component
public class OrderExpiryJob {
    static final int BATCH_SIZE = 100;
    private static final int MAX_BATCHES_PER_RUN = 50;

    private final JdbcTemplate jdbc;
    private final Clock clock;
    private final OperationLogService audit;
    private final TransactionTemplate txTemplate;

    public OrderExpiryJob(JdbcTemplate jdbc, Clock clock) {
        this(jdbc, clock, new OperationLogService(jdbc), null);
    }

    @Autowired
    public OrderExpiryJob(JdbcTemplate jdbc, Clock clock, OperationLogService audit,
                          PlatformTransactionManager transactionManager) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
        this.txTemplate = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    @Scheduled(initialDelayString = "${museum.orders.expiry-initial-delay-ms:60000}", fixedDelayString = "${museum.orders.expiry-scan-ms:60000}")
    public void cancelExpiredOrders() {
        for (int batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
            int processed = txTemplate == null ? processBatch() : txTemplate.execute(status -> processBatch());
            if (processed < BATCH_SIZE) {
                break;
            }
        }
    }

    private int processBatch() {
        Timestamp now = Timestamp.from(clock.instant());
        List<Long> ids = jdbc.query(
                "select id from orders where status='PENDING_PAYMENT' and expires_at<=? order by id asc limit ? for update",
                (rs, rowNum) -> rs.getLong(1), now, BATCH_SIZE);
        if (ids.isEmpty()) {
            return 0;
        }
        List<Long> cancelledIds = new ArrayList<>(ids.size());
        for (Long id : ids) {
            int changed = jdbc.update(
                    "update orders set status='CANCELLED',cancelled_at=?,cancel_reason='支付超时',status_updated_at=? "
                            + "where id=? and status='PENDING_PAYMENT'",
                    now, now, id);
            if (changed == 1) {
                cancelledIds.add(id);
            }
        }
        if (!cancelledIds.isEmpty()) {
            String marks = String.join(",", Collections.nCopies(cancelledIds.size(), "?"));
            Map<Long, Integer> releaseByProduct = new TreeMap<>();
            jdbc.query("select product_id,quantity from order_items where order_id in (" + marks + ") order by product_id asc, id asc",
                    rs -> {
                        long productId = rs.getLong("product_id");
                        int quantity = rs.getInt("quantity");
                        releaseByProduct.merge(productId, quantity, Integer::sum);
                    },
                    cancelledIds.toArray());
            for (Map.Entry<Long, Integer> entry : releaseByProduct.entrySet()) {
                jdbc.update("update products set locked_stock=greatest(0,locked_stock-?) where id=?",
                        entry.getValue(), entry.getKey());
            }
            for (Long cancelledId : cancelledIds) {
                audit.record(null, "ORDER", "EXPIRE", "ORDER", String.valueOf(cancelledId));
            }
        }
        return ids.size();
    }
}
