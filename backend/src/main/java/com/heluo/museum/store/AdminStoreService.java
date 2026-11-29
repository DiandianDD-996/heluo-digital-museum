package com.heluo.museum.store;

import com.heluo.museum.common.audit.OperationLogService;
import com.heluo.museum.common.error.ConflictException;
import com.heluo.museum.common.error.ContentPage;
import com.heluo.museum.common.error.ResourceNotFoundException;
import com.heluo.museum.common.web.CsvExportSupport;
import com.heluo.museum.guide.GuideKnowledgeService;
import com.heluo.museum.store.AdminStoreController.OrderAdminView;
import com.heluo.museum.store.AdminStoreController.OrderDetailView;
import com.heluo.museum.store.AdminStoreController.OrderItemDetail;
import com.heluo.museum.store.AdminStoreController.ProductAdminView;
import com.heluo.museum.store.AdminStoreController.ProductInput;
import com.heluo.museum.store.AdminStoreController.StockInput;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Store administration service for cultural products, inventory updates,
 * order timelines, completion transitions, and UTF-8 BOM CSV exports.
 */
@Service
public class AdminStoreService {
    private static final ZoneId SHANGHAI_ZONE = ZoneId.of("Asia/Shanghai");
    private static final Set<String> VALID_PRODUCT_STATUSES = Set.of("DRAFT", "PUBLISHED", "WITHDRAWN");
    private static final Set<String> VALID_ORDER_STATUSES = Set.of("PENDING_PAYMENT", "PAID", "CANCELLED", "COMPLETED");

    private final JdbcTemplate jdbc;
    private final OperationLogService audit;
    private final GuideKnowledgeService guideKnowledge;
    private final Clock clock;

    AdminStoreService(JdbcTemplate jdbc, OperationLogService audit, GuideKnowledgeService guideKnowledge, Clock clock) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.guideKnowledge = guideKnowledge;
        this.clock = clock;
    }

    public ContentPage<ProductAdminView> products(int page, int size, String deleted, String status, String keyword, Boolean lowStock) {
        validatePage(page, size);
        if (!"all".equals(deleted) && !"true".equals(deleted) && !"false".equals(deleted)) {
            throw new IllegalArgumentException("deleted 参数不合法");
        }
        String normalizedStatus = null;
        if (status != null && !status.isBlank()) {
            normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!VALID_PRODUCT_STATUSES.contains(normalizedStatus)) {
                throw new IllegalArgumentException("商品状态不合法");
            }
        }
        List<String> clauses = new ArrayList<>();
        List<Object> filters = new ArrayList<>();
        if (!"all".equals(deleted)) {
            clauses.add("deleted_at is " + ("true".equals(deleted) ? "not null" : "null"));
        }
        if (Boolean.TRUE.equals(lowStock)) {
            clauses.add("deleted_at is null");
            clauses.add("(stock_quantity - locked_stock) <= 5");
        }
        if (normalizedStatus != null) {
            clauses.add("status=?");
            filters.add(normalizedStatus);
        }
        if (keyword != null && !keyword.isBlank()) {
            String escaped = CsvExportSupport.escapeLike(keyword.trim().toLowerCase(Locale.ROOT));
            String pattern = "%" + escaped + "%";
            clauses.add("(lower(sku) like ? escape '!'"
                    + " or lower(name) like ? escape '!'"
                    + " or lower(coalesce(name_en,'')) like ? escape '!'"
                    + " or lower(slug) like ? escape '!'"
                    + " or lower(coalesce(summary,'')) like ? escape '!')");
            for (int i = 0; i < 5; i++) {
                filters.add(pattern);
            }
        }

        String where = clauses.isEmpty() ? "" : " where " + String.join(" and ", clauses);
        long total = jdbc.queryForObject("select count(*) from products" + where, Long.class, filters.toArray());
        List<Object> args = new ArrayList<>(filters);
        args.add(size);
        args.add((page - 1) * size);
        List<ProductAdminView> items = jdbc.query(
                "select id,sku,name,slug,summary,description,price,stock_quantity,locked_stock,cover_image_url,status,deleted_at,"
                        + "name_en,summary_en,description_en,category_code,inspiration_artifact_slug "
                        + "from products" + where + " order by updated_at desc,id desc limit ? offset ?",
                (rs, n) -> view(rs), args.toArray());
        return ContentPage.of(items, page, size, total);
    }

    @Transactional
    public ProductAdminView create(long actorId, ProductInput body) {
        if (count("select count(*) from products where sku=? or slug=?", body.sku(), body.slug()) > 0) {
            throw new ConflictException("SKU 或 URL 标识已存在");
        }
        jdbc.update("insert into products(sku,name,slug,summary,description,price,stock_quantity,cover_image_url,status,created_by,updated_by) "
                        + "values(?,?,?,?,?,?,?,?, 'DRAFT',?,?)", body.sku(), body.name(), body.slug(), blank(body.summary()),
                blank(body.description()), body.price(), body.stockQuantity(), blank(body.coverImageUrl()), actorId, actorId);
        long id = jdbc.queryForObject("select id from products where sku=?", Long.class, body.sku());
        updateProductMetadata(id, body);
        audit.record(actorId, "STORE", "PRODUCT_CREATE", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView update(long actorId, long id, ProductInput body) {
        ProductAdminView old = product(id);
        if (old.deleted()) throw new ConflictException("已删除商品必须先恢复");
        if (count("select count(*) from products where (sku=? or slug=?) and id<>?", body.sku(), body.slug(), id) > 0) {
            throw new ConflictException("SKU 或 URL 标识已存在");
        }
        int changed = jdbc.update("update products set sku=?,name=?,slug=?,summary=?,description=?,price=?,stock_quantity=?,cover_image_url=?,updated_by=? "
                        + "where id=? and deleted_at is null and locked_stock<=?", body.sku(), body.name(), body.slug(), blank(body.summary()),
                blank(body.description()), body.price(), body.stockQuantity(), blank(body.coverImageUrl()), actorId, id, body.stockQuantity());
        if (changed == 0) throw new ConflictException("库存不能小于已锁定库存");
        updateProductMetadata(id, body);
        audit.record(actorId, "STORE", "PRODUCT_UPDATE", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView updateStock(long actorId, long id, StockInput body) {
        ProductAdminView old = product(id);
        if (old.deleted()) throw new ConflictException("已删除商品必须先恢复");
        int changed = jdbc.update("update products set stock_quantity=?,updated_by=? where id=? and deleted_at is null and locked_stock<=?",
                body.stockQuantity(), actorId, id, body.stockQuantity());
        if (changed == 0) throw new ConflictException("库存不能小于已锁定库存");
        audit.record(actorId, "STORE", "PRODUCT_STOCK_UPDATE", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView onShelf(long actorId, long id) {
        ProductAdminView product = product(id);
        if (product.deleted()) throw new ConflictException("已删除商品不能上架");
        jdbc.update("update products set status='PUBLISHED',published_at=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, id);
        audit.record(actorId, "STORE", "PRODUCT_ON_SHELF", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView offShelf(long actorId, long id) {
        ProductAdminView product = product(id);
        if (product.deleted()) throw new ConflictException("已删除商品不能下架");
        jdbc.update("update products set status='WITHDRAWN',updated_by=? where id=?", actorId, id);
        audit.record(actorId, "STORE", "PRODUCT_OFF_SHELF", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView delete(long actorId, long id) {
        ProductAdminView product = product(id);
        if (product.deleted()) throw new ConflictException("商品已在回收站");
        jdbc.update("update products set deleted_at=?,deleted_by=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, actorId, id);
        audit.record(actorId, "STORE", "PRODUCT_DELETE", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    @Transactional
    public ProductAdminView restore(long actorId, long id) {
        ProductAdminView product = product(id);
        if (!product.deleted()) throw new ConflictException("商品不在回收站");
        jdbc.update("update products set deleted_at=null,deleted_by=null,status='WITHDRAWN',updated_by=? where id=?", actorId, id);
        audit.record(actorId, "STORE", "PRODUCT_RESTORE", "PRODUCT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return product(id);
    }

    public ContentPage<OrderAdminView> orders(int page, int size, String status, String keyword, LocalDate dateFrom, LocalDate dateTo) {
        validatePage(page, size);
        OrderFilter filter = buildOrderFilter(status, keyword, dateFrom, dateTo);
        long total = jdbc.queryForObject(
                "select count(*) from orders o left join users u on u.id=o.user_id" + filter.whereClause(),
                Long.class, filter.params().toArray());
        List<Object> args = new ArrayList<>(filter.params());
        args.add(size);
        args.add((page - 1) * size);
        List<OrderAdminView> items = jdbc.query(
                "select o.id,o.order_no,o.user_id,o.status,o.payable_amount,o.notification_email,o.created_at "
                        + "from orders o left join users u on u.id=o.user_id" + filter.whereClause()
                        + " order by o.created_at desc,o.id desc limit ? offset ?",
                (rs, n) -> orderView(rs), args.toArray());
        return ContentPage.of(items, page, size, total);
    }

    public OrderDetailView orderDetail(long id) {
        List<OrderDetailView> rows = jdbc.query(
                "select o.id,o.order_no,o.user_id,u.username,u.nickname,o.status,o.payable_amount,o.notification_email,"
                        + "o.cancel_reason,o.created_at,o.expires_at,o.paid_at,o.completed_at,o.cancelled_at "
                        + "from orders o left join users u on u.id=o.user_id where o.id=?",
                (rs, rowNum) -> {
                    long orderId = rs.getLong("id");
                    return new OrderDetailView(
                            orderId,
                            rs.getString("order_no"),
                            rs.getLong("user_id"),
                            empty(rs.getString("username")),
                            empty(rs.getString("nickname")),
                            rs.getString("status"),
                            rs.getBigDecimal("payable_amount").toPlainString(),
                            empty(rs.getString("notification_email")),
                            empty(rs.getString("cancel_reason")),
                            findPaymentNo(orderId),
                            isoOrEmpty(rs.getTimestamp("created_at")),
                            isoOrEmpty(rs.getTimestamp("expires_at")),
                            isoOrEmpty(rs.getTimestamp("paid_at")),
                            isoOrEmpty(rs.getTimestamp("completed_at")),
                            isoOrEmpty(rs.getTimestamp("cancelled_at")),
                            orderItems(orderId));
                }, id);
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("订单不存在");
        }
        return rows.get(0);
    }

    public ResponseEntity<byte[]> exportOrdersCsv(long actorId, String status, String keyword, LocalDate dateFrom, LocalDate dateTo) {
        OrderFilter filter = buildOrderFilter(status, keyword, dateFrom, dateTo);
        List<Object> args = new ArrayList<>(filter.params());
        args.add(5000);

        List<OrderExportRow> orders = jdbc.query(
                "select o.id,o.order_no,o.created_at,o.status,o.payable_amount,u.username,u.nickname,"
                        + "o.notification_email,o.paid_at,o.completed_at,o.cancel_reason "
                        + "from orders o left join users u on u.id=o.user_id" + filter.whereClause()
                        + " order by o.created_at desc,o.id desc limit ?",
                (rs, rowNum) -> new OrderExportRow(
                        rs.getLong("id"),
                        rs.getString("order_no"),
                        isoOrEmpty(rs.getTimestamp("created_at")),
                        rs.getString("status"),
                        rs.getBigDecimal("payable_amount").toPlainString(),
                        formatUserLabel(rs.getString("nickname"), rs.getString("username")),
                        empty(rs.getString("notification_email")),
                        isoOrEmpty(rs.getTimestamp("paid_at")),
                        isoOrEmpty(rs.getTimestamp("completed_at")),
                        empty(rs.getString("cancel_reason"))),
                args.toArray());

        Map<Long, String> itemSummaries = fetchItemSummaries(orders.stream().map(OrderExportRow::id).toList());

        StringBuilder csv = CsvExportSupport.newBomCsv();
        csv.append("订单编号,下单时间,状态,应付金额,下单用户,通知邮箱,商品汇总,支付时间,完成时间,取消原因\r\n");
        for (OrderExportRow row : orders) {
            csv.append(CsvExportSupport.csvCell(row.orderNo())).append(',')
                    .append(CsvExportSupport.csvCell(row.createdAt())).append(',')
                    .append(CsvExportSupport.csvCell(orderStatusLabel(row.status()))).append(',')
                    .append(CsvExportSupport.csvCell(row.payableAmount())).append(',')
                    .append(CsvExportSupport.csvCell(row.userLabel())).append(',')
                    .append(CsvExportSupport.csvCell(row.notificationEmail())).append(',')
                    .append(CsvExportSupport.csvCell(itemSummaries.getOrDefault(row.id(), ""))).append(',')
                    .append(CsvExportSupport.csvCell(row.paidAt())).append(',')
                    .append(CsvExportSupport.csvCell(row.completedAt())).append(',')
                    .append(CsvExportSupport.csvCell(row.cancelReason())).append("\r\n");
        }

        String suffix = (dateFrom != null && dateTo != null) ? (dateFrom + "_to_" + dateTo) : "all";
        String filename = "heluo-orders-" + suffix + ".csv";
        audit.record(actorId, "STORE", "ORDER_EXPORT_CSV", "ORDER", suffix + ":" + orders.size());
        return CsvExportSupport.csvResponse(filename, csv);
    }

    @Transactional
    public OrderAdminView complete(long actorId, long id) {
        OrderAdminView order = order(id);
        if (!"PAID".equals(order.status())) throw new ConflictException("只有已支付订单可以完成");
        jdbc.update("update orders set status='COMPLETED',completed_at=?,status_updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, id);
        audit.record(actorId, "STORE", "ORDER_COMPLETE", "ORDER", String.valueOf(id));
        return order(id);
    }

    private OrderFilter buildOrderFilter(String status, String keyword, LocalDate dateFrom, LocalDate dateTo) {
        if (dateFrom != null && dateTo != null && dateTo.isBefore(dateFrom)) {
            throw new IllegalArgumentException("结束日期不能早于开始日期");
        }
        StringBuilder where = new StringBuilder(" where 1=1");
        List<Object> params = new ArrayList<>();
        if (status != null && !status.isBlank()) {
            String normalizedStatus = status.trim().toUpperCase(Locale.ROOT);
            if (!VALID_ORDER_STATUSES.contains(normalizedStatus)) {
                throw new IllegalArgumentException("订单状态不合法");
            }
            where.append(" and o.status=?");
            params.add(normalizedStatus);
        }
        if (dateFrom != null) {
            where.append(" and o.created_at>=?");
            params.add(Timestamp.from(dateFrom.atStartOfDay(SHANGHAI_ZONE).toInstant()));
        }
        if (dateTo != null) {
            where.append(" and o.created_at<?");
            params.add(Timestamp.from(dateTo.plusDays(1).atStartOfDay(SHANGHAI_ZONE).toInstant()));
        }
        if (keyword != null && !keyword.isBlank()) {
            String escaped = CsvExportSupport.escapeLike(keyword.trim().toLowerCase(Locale.ROOT));
            String pattern = "%" + escaped + "%";
            where.append(" and (lower(o.order_no) like ? escape '!'"
                    + " or lower(coalesce(o.notification_email,'')) like ? escape '!'"
                    + " or lower(coalesce(u.username,'')) like ? escape '!'"
                    + " or lower(coalesce(u.nickname,'')) like ? escape '!')");
            for (int i = 0; i < 4; i++) {
                params.add(pattern);
            }
        }
        return new OrderFilter(where.toString(), params);
    }

    private String findPaymentNo(long orderId) {
        List<String> list = jdbc.query(
                "select payment_no from payment_transactions where order_id=? and status='SUCCEEDED' order by id desc limit 1",
                (rs, rowNum) -> rs.getString(1), orderId);
        return list.isEmpty() ? "" : empty(list.get(0));
    }

    private List<OrderItemDetail> orderItems(long orderId) {
        return jdbc.query(
                "select product_id,product_sku_snapshot,product_name_snapshot,product_cover_url_snapshot,"
                        + "unit_price,quantity,subtotal_amount from order_items where order_id=? order by id",
                (rs, rowNum) -> new OrderItemDetail(
                        rs.getLong("product_id"),
                        rs.getString("product_sku_snapshot"),
                        rs.getString("product_name_snapshot"),
                        empty(rs.getString("product_cover_url_snapshot")),
                        rs.getBigDecimal("unit_price").toPlainString(),
                        rs.getInt("quantity"),
                        rs.getBigDecimal("subtotal_amount").toPlainString()),
                orderId);
    }

    private Map<Long, String> fetchItemSummaries(List<Long> orderIds) {
        if (orderIds.isEmpty()) return Map.of();
        String marks = String.join(",", Collections.nCopies(orderIds.size(), "?"));
        Map<Long, List<String>> grouped = new HashMap<>();
        jdbc.query(
                "select order_id,product_name_snapshot,quantity from order_items where order_id in (" + marks + ") order by id",
                rs -> {
                    long oid = rs.getLong("order_id");
                    String entry = rs.getString("product_name_snapshot") + " × " + rs.getInt("quantity");
                    grouped.computeIfAbsent(oid, k -> new ArrayList<>()).add(entry);
                },
                orderIds.toArray());
        Map<Long, String> summaries = new HashMap<>();
        for (Map.Entry<Long, List<String>> e : grouped.entrySet()) {
            summaries.put(e.getKey(), String.join("；", e.getValue()));
        }
        return summaries;
    }

    private long count(String sql, Object... args) { return jdbc.queryForObject(sql, Long.class, args); }

    private ProductAdminView product(long id) {
        List<ProductAdminView> rows = jdbc.query("select id,sku,name,slug,summary,description,price,stock_quantity,locked_stock,cover_image_url,status,deleted_at,"
                        + "name_en,summary_en,description_en,category_code,inspiration_artifact_slug from products where id=?",
                (rs, n) -> view(rs), id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("商品不存在");
        return rows.get(0);
    }

    private ProductAdminView view(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new ProductAdminView(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5),
                rs.getString(6), rs.getBigDecimal(7).toPlainString(), rs.getInt(8), rs.getInt(9), rs.getString(10),
                rs.getString(11), rs.getTimestamp(12) != null, rs.getString(13), rs.getString(14), rs.getString(15),
                rs.getString(16), rs.getString(17));
    }

    private void updateProductMetadata(long id, ProductInput body) {
        if (body.inspirationArtifactSlug() != null && !body.inspirationArtifactSlug().isEmpty()
                && count("select count(*) from artifacts where slug=? and deleted_at is null", body.inspirationArtifactSlug()) == 0) {
            throw new ResourceNotFoundException("关联文物不存在");
        }
        jdbc.update("update products set name_en=coalesce(?,name_en),summary_en=coalesce(?,summary_en),"
                        + "description_en=coalesce(?,description_en),category_code=coalesce(?,category_code),"
                        + "inspiration_artifact_slug=coalesce(?,inspiration_artifact_slug) where id=?",
                body.nameEn(), body.summaryEn(), body.descriptionEn(), body.categoryCode(), body.inspirationArtifactSlug(), id);
    }

    private OrderAdminView order(long id) {
        List<OrderAdminView> rows = jdbc.query("select id,order_no,user_id,status,payable_amount,notification_email,created_at from orders where id=?",
                (rs, n) -> orderView(rs), id);
        if (rows.isEmpty()) throw new ResourceNotFoundException("订单不存在");
        return rows.get(0);
    }

    private static OrderAdminView orderView(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new OrderAdminView(rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4), rs.getBigDecimal(5).toPlainString(),
                rs.getString(6), rs.getTimestamp(7).toInstant().toString());
    }

    private static String orderStatusLabel(String status) {
        return switch (status) {
            case "PENDING_PAYMENT" -> "待支付";
            case "PAID" -> "已支付";
            case "COMPLETED" -> "已完成";
            case "CANCELLED" -> "已取消";
            default -> status;
        };
    }

    private static String formatUserLabel(String nickname, String username) {
        String nick = empty(nickname);
        String user = empty(username);
        if (nick.isEmpty()) return user;
        if (user.isEmpty()) return nick;
        return nick + " (@" + user + ")";
    }

    private static String isoOrEmpty(Timestamp ts) {
        return ts == null ? "" : ts.toInstant().toString();
    }

    private static String empty(String value) {
        return value == null ? "" : value;
    }

    private static void validatePage(int page, int size) {
        if (page < 1 || size < 1 || size > 100) throw new IllegalArgumentException("page 必须大于 0，size 必须在 1 到 100 之间");
    }

    private static String blank(String value) { return value == null || value.isBlank() ? null : value.trim(); }

    private record OrderFilter(String whereClause, List<Object> params) {}
    private record OrderExportRow(long id, String orderNo, String createdAt, String status, String payableAmount,
                                  String userLabel, String notificationEmail, String paidAt, String completedAt,
                                  String cancelReason) {}
}
