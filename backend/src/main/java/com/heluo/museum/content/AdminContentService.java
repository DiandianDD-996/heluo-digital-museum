package com.heluo.museum.content;

import com.fasterxml.jackson.databind.JsonNode;
import com.heluo.museum.common.audit.OperationLogService;
import com.heluo.museum.common.error.ConflictException;
import com.heluo.museum.common.error.ContentPage;
import com.heluo.museum.common.error.ResourceNotFoundException;
import com.heluo.museum.content.AdminContentController.ArticleAdminView;
import com.heluo.museum.content.AdminContentController.ArticleInput;
import com.heluo.museum.content.AdminContentController.ArtifactAdminView;
import com.heluo.museum.content.AdminContentController.ArtifactInput;
import com.heluo.museum.content.AdminContentController.CategoryAdminView;
import com.heluo.museum.content.AdminContentController.CategoryInput;
import com.heluo.museum.guide.GuideKnowledgeService;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Curatorial management service for categories, artifacts, and articles.
 * Preserves full operation audit logging and guide knowledge cache invalidation.
 */
@Service
public class AdminContentService {
    private final JdbcTemplate jdbc;
    private final OperationLogService audit;
    private final GuideKnowledgeService guideKnowledge;
    private final Clock clock;

    AdminContentService(JdbcTemplate jdbc, OperationLogService audit, GuideKnowledgeService guideKnowledge, Clock clock) {
        this.jdbc = jdbc;
        this.audit = audit;
        this.guideKnowledge = guideKnowledge;
        this.clock = clock;
    }

    public List<CategoryAdminView> categories() {
        return jdbc.query(
                "select id,code,name,description,sort_order,enabled,name_en,description_zh,description_en from categories order by sort_order,id",
                (rs, rowNum) -> new CategoryAdminView(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                        empty(rs.getString("description")), rs.getInt("sort_order"), rs.getBoolean("enabled"),
                        rs.getString("name_en"), rs.getString("description_zh"), rs.getString("description_en")));
    }

    @Transactional
    public CategoryAdminView createCategory(long actorId, CategoryInput input) {
        if (count("select count(*) from categories where code=? or name=?", input.code(), input.name()) > 0) {
            throw new ConflictException("分类编码或名称已存在");
        }
        jdbc.update("insert into categories(code,name,description,sort_order,enabled,name_en,description_zh,description_en) values(?,?,?,?,?,?,?,?)",
                input.code(), input.name(), blank(input.description()), input.sortOrder(), input.enabled(),
                blank(input.nameEn()), blank(input.descriptionZh()), blank(input.descriptionEn()));
        long id = jdbc.queryForObject("select id from categories where code=?", Long.class, input.code());
        audit.record(actorId, "CONTENT", "CATEGORY_CREATE", "CATEGORY", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return categoryById(id);
    }

    @Transactional
    public CategoryAdminView updateCategory(long actorId, long id, CategoryInput input) {
        requireCategory(id);
        if (count("select count(*) from categories where (code=? or name=?) and id<>?", input.code(), input.name(), id) > 0) {
            throw new ConflictException("分类编码或名称已存在");
        }
        jdbc.update("update categories set code=?,name=?,description=?,sort_order=?,enabled=?,"
                        + "name_en=coalesce(?,name_en),description_zh=coalesce(?,description_zh),description_en=coalesce(?,description_en) where id=?",
                input.code(), input.name(), blank(input.description()), input.sortOrder(), input.enabled(),
                input.nameEn(), input.descriptionZh(), input.descriptionEn(), id);
        audit.record(actorId, "CONTENT", "CATEGORY_UPDATE", "CATEGORY", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return categoryById(id);
    }

    public ContentPage<ArtifactAdminView> artifacts(int page, int size, boolean deleted, String keyword, String status) {
        ArtifactController.PageRequest normalized = ArtifactController.PageRequest.of(page, size);
        List<Object> arguments = new ArrayList<>();
        StringBuilder where = new StringBuilder(deleted ? " where a.deleted_at is not null" : " where a.deleted_at is null");
        appendContentFilters(where, arguments, keyword, status, "a", false);
        long total = jdbc.queryForObject("select count(*) from artifacts a" + where, Long.class, arguments.toArray());
        List<Object> listArguments = new ArrayList<>(arguments);
        listArguments.add(normalized.size());
        listArguments.add(normalized.offset());
        List<ArtifactAdminView> items = jdbc.query(
                "select a.title_en,a.summary_en,a.content_en,a.period_en,a.material_en,a.id,a.category_id,a.accession_no,a.title,a.slug,a.period,a.material,a.dimensions,"
                        + "a.collection_location,a.cover_image_url,a.cover_asset_ref,a.summary,a.content,a.status,a.deleted_at,a.updated_at,"
                        + "c.code category_code,c.name category_name from artifacts a join categories c on c.id=a.category_id"
                        + where + " order by a.updated_at desc,a.id desc limit ? offset ?",
                (rs, rowNum) -> artifactView(rs), listArguments.toArray());
        return ContentPage.of(items, normalized.page(), normalized.size(), total);
    }

    public ArtifactAdminView findArtifact(long id) {
        List<ArtifactAdminView> result = jdbc.query(
                "select a.title_en,a.summary_en,a.content_en,a.period_en,a.material_en,a.id,a.category_id,a.accession_no,a.title,a.slug,a.period,a.material,a.dimensions,"
                        + "a.collection_location,a.cover_image_url,a.cover_asset_ref,a.summary,a.content,a.status,a.deleted_at,a.updated_at,"
                        + "c.code category_code,c.name category_name from artifacts a join categories c on c.id=a.category_id where a.id=?",
                (rs, rowNum) -> artifactView(rs), id);
        if (result.isEmpty()) {
            throw new ResourceNotFoundException("文物不存在");
        }
        return result.get(0);
    }

    @Transactional
    public ArtifactAdminView createArtifact(long actorId, ArtifactInput input) {
        requireEnabledCategory(input.categoryId());
        if (count("select count(*) from artifacts where slug=?", input.slug()) > 0) {
            throw new ConflictException("文物 URL 标识已存在");
        }
        jdbc.update("insert into artifacts(category_id,accession_no,title,slug,period,material,dimensions,collection_location,"
                        + "cover_image_url,cover_asset_ref,summary,content,created_by,updated_by,title_en,summary_en,content_en,period_en,material_en) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                input.categoryId(), blank(input.accessionNo()), input.title(), input.slug(), blank(input.period()),
                blank(input.material()), blank(input.dimensions()), blank(input.collectionLocation()),
                blank(input.coverImageUrl()), blank(input.coverAssetRef()), blank(input.summary()), input.content(), actorId, actorId,
                blank(input.titleEn()), blank(input.summaryEn()), blank(input.contentEn()), blank(input.periodEn()), blank(input.materialEn()));
        long id = jdbc.queryForObject("select id from artifacts where slug=?", Long.class, input.slug());
        audit.record(actorId, "CONTENT", "ARTIFACT_CREATE", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    @Transactional
    public ArtifactAdminView updateArtifact(long actorId, long id, JsonNode input) {
        ArtifactAdminView existing = findArtifact(id);
        ensureNotDeleted(existing.deleted());
        updateArtifactFields(id, actorId, input);
        audit.record(actorId, "CONTENT", "ARTIFACT_UPDATE", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    @Transactional
    public ArtifactAdminView publishArtifact(long actorId, long id) {
        ArtifactAdminView existing = findArtifact(id);
        ensureNotDeleted(existing.deleted());
        jdbc.update("update artifacts set status='PUBLISHED',published_at=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, id);
        audit.record(actorId, "CONTENT", "ARTIFACT_PUBLISH", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    @Transactional
    public ArtifactAdminView withdrawArtifact(long actorId, long id) {
        ArtifactAdminView existing = findArtifact(id);
        ensureNotDeleted(existing.deleted());
        if (!"PUBLISHED".equals(existing.status())) {
            throw new ConflictException("只有已发布文物可以撤回");
        }
        jdbc.update("update artifacts set status='WITHDRAWN',updated_by=? where id=?", actorId, id);
        audit.record(actorId, "CONTENT", "ARTIFACT_WITHDRAW", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    @Transactional
    public ArtifactAdminView deleteArtifact(long actorId, long id) {
        ArtifactAdminView existing = findArtifact(id);
        ensureNotDeleted(existing.deleted());
        jdbc.update("update artifacts set deleted_at=?,deleted_by=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, actorId, id);
        audit.record(actorId, "CONTENT", "ARTIFACT_DELETE", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    @Transactional
    public ArtifactAdminView restoreArtifact(long actorId, long id) {
        ArtifactAdminView existing = findArtifact(id);
        if (!existing.deleted()) {
            throw new ConflictException("该文物不在回收站中");
        }
        jdbc.update("update artifacts set deleted_at=null,deleted_by=null,status='WITHDRAWN',updated_by=? where id=?",
                actorId, id);
        audit.record(actorId, "CONTENT", "ARTIFACT_RESTORE", "ARTIFACT", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArtifact(id);
    }

    public ContentPage<ArticleAdminView> articles(int page, int size, boolean deleted, String keyword, String status) {
        ArtifactController.PageRequest normalized = ArtifactController.PageRequest.of(page, size);
        List<Object> arguments = new ArrayList<>();
        StringBuilder where = new StringBuilder(deleted ? " where a.deleted_at is not null" : " where a.deleted_at is null");
        appendContentFilters(where, arguments, keyword, status, "a", true);
        long total = jdbc.queryForObject("select count(*) from articles a" + where, Long.class, arguments.toArray());
        List<Object> listArguments = new ArrayList<>(arguments);
        listArguments.add(normalized.size());
        listArguments.add(normalized.offset());
        List<ArticleAdminView> items = jdbc.query(
                "select a.title_en,a.summary_en,a.content_en,a.id,a.category_id,a.title,a.slug,a.cover_image_url,a.cover_asset_ref,a.summary,a.content,"
                        + "a.author_display,a.status,a.deleted_at,a.updated_at,c.code category_code,c.name category_name "
                        + "from articles a join categories c on c.id=a.category_id" + where
                        + " order by a.updated_at desc,a.id desc limit ? offset ?",
                (rs, rowNum) -> articleView(rs), listArguments.toArray());
        return ContentPage.of(items, normalized.page(), normalized.size(), total);
    }

    public ArticleAdminView findArticle(long id) {
        List<ArticleAdminView> result = jdbc.query(
                "select a.title_en,a.summary_en,a.content_en,a.id,a.category_id,a.title,a.slug,a.cover_image_url,a.cover_asset_ref,a.summary,a.content,"
                        + "a.author_display,a.status,a.deleted_at,a.updated_at,c.code category_code,c.name category_name "
                        + "from articles a join categories c on c.id=a.category_id where a.id=?",
                (rs, rowNum) -> articleView(rs), id);
        if (result.isEmpty()) {
            throw new ResourceNotFoundException("文章不存在");
        }
        return result.get(0);
    }

    @Transactional
    public ArticleAdminView createArticle(long actorId, ArticleInput input) {
        requireEnabledCategory(input.categoryId());
        if (count("select count(*) from articles where slug=?", input.slug()) > 0) {
            throw new ConflictException("文章 URL 标识已存在");
        }
        jdbc.update("insert into articles(category_id,title,slug,cover_image_url,cover_asset_ref,summary,content,author_display,"
                        + "created_by,updated_by,title_en,summary_en,content_en) values(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                input.categoryId(), input.title(), input.slug(), blank(input.coverImageUrl()), blank(input.coverAssetRef()),
                input.summary(), input.content(), blank(input.authorDisplay()), actorId, actorId, blank(input.titleEn()), blank(input.summaryEn()), blank(input.contentEn()));
        long id = jdbc.queryForObject("select id from articles where slug=?", Long.class, input.slug());
        audit.record(actorId, "CONTENT", "ARTICLE_CREATE", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    @Transactional
    public ArticleAdminView updateArticle(long actorId, long id, JsonNode input) {
        ArticleAdminView existing = findArticle(id);
        ensureNotDeleted(existing.deleted());
        updateArticleFields(id, actorId, input);
        audit.record(actorId, "CONTENT", "ARTICLE_UPDATE", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    @Transactional
    public ArticleAdminView publishArticle(long actorId, long id) {
        ArticleAdminView existing = findArticle(id);
        ensureNotDeleted(existing.deleted());
        jdbc.update("update articles set status='PUBLISHED',published_at=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, id);
        audit.record(actorId, "CONTENT", "ARTICLE_PUBLISH", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    @Transactional
    public ArticleAdminView withdrawArticle(long actorId, long id) {
        ArticleAdminView existing = findArticle(id);
        ensureNotDeleted(existing.deleted());
        if (!"PUBLISHED".equals(existing.status())) {
            throw new ConflictException("只有已发布文章可以撤回");
        }
        jdbc.update("update articles set status='WITHDRAWN',updated_by=? where id=?", actorId, id);
        audit.record(actorId, "CONTENT", "ARTICLE_WITHDRAW", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    @Transactional
    public ArticleAdminView deleteArticle(long actorId, long id) {
        ArticleAdminView existing = findArticle(id);
        ensureNotDeleted(existing.deleted());
        jdbc.update("update articles set deleted_at=?,deleted_by=?,updated_by=? where id=?",
                Timestamp.from(clock.instant()), actorId, actorId, id);
        audit.record(actorId, "CONTENT", "ARTICLE_DELETE", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    @Transactional
    public ArticleAdminView restoreArticle(long actorId, long id) {
        ArticleAdminView existing = findArticle(id);
        if (!existing.deleted()) {
            throw new ConflictException("该文章不在回收站中");
        }
        jdbc.update("update articles set deleted_at=null,deleted_by=null,status='WITHDRAWN',updated_by=? where id=?",
                actorId, id);
        audit.record(actorId, "CONTENT", "ARTICLE_RESTORE", "ARTICLE", String.valueOf(id));
        guideKnowledge.invalidateAfterCommit();
        return findArticle(id);
    }

    /** PATCH only touches keys present in the JSON object; omitted metadata is never rewritten as blank. */
    private void updateArtifactFields(long id, long actorId, JsonNode input) {
        requireObject(input);
        List<String> sets = new ArrayList<>();
        List<Object> values = new ArrayList<>();
        if (input.has("categoryId")) {
            long categoryId = requiredLong(input, "categoryId");
            requireEnabledCategory(categoryId);
            sets.add("category_id=?"); values.add(categoryId);
        }
        addPatchText(input, sets, values, "accessionNo", "accession_no", 64, false, null);
        addPatchText(input, sets, values, "title", "title", 150, true, null);
        addPatchText(input, sets, values, "slug", "slug", 180, true, "[a-z0-9-]{3,180}");
        addPatchText(input, sets, values, "period", "period", 100, false, null);
        addPatchText(input, sets, values, "material", "material", 100, false, null);
        addPatchText(input, sets, values, "dimensions", "dimensions", 150, false, null);
        addPatchText(input, sets, values, "collectionLocation", "collection_location", 150, false, null);
        addPatchText(input, sets, values, "coverImageUrl", "cover_image_url", 500, false, null);
        addPatchText(input, sets, values, "coverAssetRef", "cover_asset_ref", 128, false, null);
        addPatchText(input, sets, values, "summary", "summary", 500, false, null);
        addPatchText(input, sets, values, "titleEn", "title_en", 300, false, null);
        addPatchText(input, sets, values, "summaryEn", "summary_en", 1000, false, null);
        addPatchText(input, sets, values, "content", "content", Integer.MAX_VALUE, true, null);
        addPatchText(input, sets, values, "contentEn", "content_en", 16000, false, null);
        addPatchText(input, sets, values, "periodEn", "period_en", 100, false, null);
        addPatchText(input, sets, values, "materialEn", "material_en", 100, false, null);
        finishPatch("artifacts", id, actorId, sets, values, textValue(input, "slug"));
    }

    private void updateArticleFields(long id, long actorId, JsonNode input) {
        requireObject(input);
        List<String> sets = new ArrayList<>();
        List<Object> values = new ArrayList<>();
        if (input.has("categoryId")) {
            long categoryId = requiredLong(input, "categoryId");
            requireEnabledCategory(categoryId);
            sets.add("category_id=?"); values.add(categoryId);
        }
        addPatchText(input, sets, values, "title", "title", 200, true, null);
        addPatchText(input, sets, values, "slug", "slug", 220, true, "[a-z0-9-]{3,220}");
        addPatchText(input, sets, values, "coverImageUrl", "cover_image_url", 500, false, null);
        addPatchText(input, sets, values, "coverAssetRef", "cover_asset_ref", 128, false, null);
        addPatchText(input, sets, values, "summary", "summary", 500, true, null);
        addPatchText(input, sets, values, "titleEn", "title_en", 300, false, null);
        addPatchText(input, sets, values, "summaryEn", "summary_en", 1000, false, null);
        addPatchText(input, sets, values, "content", "content", Integer.MAX_VALUE, true, null);
        addPatchText(input, sets, values, "contentEn", "content_en", 16000, false, null);
        addPatchText(input, sets, values, "authorDisplay", "author_display", 100, false, null);
        finishPatch("articles", id, actorId, sets, values, textValue(input, "slug"));
    }

    private void finishPatch(String entity, long id, long actorId, List<String> sets, List<Object> values, String slug) {
        if (sets.isEmpty()) throw new IllegalArgumentException("PATCH 至少需要一个可更新字段");
        if (slug != null) {
            String table = "artifacts".equals(entity) ? "artifacts" : "articles";
            if (count("select count(*) from " + table + " where slug=? and id<>?", slug, id) > 0) {
                throw new ConflictException("artifacts".equals(entity) ? "文物 URL 标识已存在" : "文章 URL 标识已存在");
            }
        }
        values.add(actorId);
        values.add(id);
        jdbc.update("update " + entity + " set " + String.join(",", sets) + ",updated_by=? where id=?", values.toArray());
    }

    private static void addPatchText(JsonNode input, List<String> sets, List<Object> values, String jsonName,
                                     String column, int maxLength, boolean required, String pattern) {
        if (!input.has(jsonName)) return;
        JsonNode value = input.get(jsonName);
        if (value == null || value.isNull()) {
            if (required) throw new IllegalArgumentException(jsonName + " 不能为空");
            sets.add(column + "=?"); values.add(null); return;
        }
        if (!value.isTextual()) throw new IllegalArgumentException(jsonName + " 必须是文本");
        String text = value.asText().trim();
        if (required && text.isBlank()) throw new IllegalArgumentException(jsonName + " 不能为空");
        if (text.length() > maxLength) throw new IllegalArgumentException(jsonName + " 超出长度限制");
        if (pattern != null && !text.matches(pattern)) throw new IllegalArgumentException(jsonName + " 格式不合法");
        sets.add(column + "=?"); values.add(required ? text : blank(text));
    }

    private static long requiredLong(JsonNode input, String field) {
        JsonNode value = input.get(field);
        if (value == null || !value.canConvertToLong()) throw new IllegalArgumentException(field + " 不合法");
        return value.longValue();
    }

    private static String textValue(JsonNode input, String field) {
        JsonNode value = input.get(field);
        return value != null && value.isTextual() ? value.asText().trim() : null;
    }

    private static void requireObject(JsonNode input) {
        if (input == null || !input.isObject()) throw new IllegalArgumentException("请求体必须是 JSON 对象");
    }

    private static void appendContentFilters(StringBuilder where, List<Object> arguments, String keyword,
                                             String status, String alias, boolean article) {
        if (keyword != null && !keyword.isBlank()) {
            String query = "%" + keyword.trim() + "%";
            where.append(article
                    ? " and (" + alias + ".title like ? or " + alias + ".slug like ? or " + alias + ".author_display like ?)"
                    : " and (" + alias + ".title like ? or " + alias + ".slug like ? or " + alias + ".accession_no like ?)");
            arguments.add(query);
            arguments.add(query);
            arguments.add(query);
        }
        if (status != null && !status.isBlank()) {
            if (!Set.of("DRAFT", "PUBLISHED", "WITHDRAWN").contains(status.trim())) {
                throw new IllegalArgumentException("status 不合法");
            }
            where.append(" and ").append(alias).append(".status=?");
            arguments.add(status.trim());
        }
    }

    private CategoryAdminView categoryById(long id) {
        List<CategoryAdminView> result = jdbc.query(
                "select id,code,name,description,sort_order,enabled,name_en,description_zh,description_en from categories where id=?",
                (rs, rowNum) -> new CategoryAdminView(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                        empty(rs.getString("description")), rs.getInt("sort_order"), rs.getBoolean("enabled"),
                        rs.getString("name_en"), rs.getString("description_zh"), rs.getString("description_en")), id);
        if (result.isEmpty()) {
            throw new ResourceNotFoundException("分类不存在");
        }
        return result.get(0);
    }

    private ArtifactAdminView artifactView(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new ArtifactAdminView(rs.getLong("id"), rs.getLong("category_id"), rs.getString("category_code"),
                rs.getString("category_name"), empty(rs.getString("accession_no")), rs.getString("title"), rs.getString("slug"),
                empty(rs.getString("period")), empty(rs.getString("material")), empty(rs.getString("dimensions")),
                empty(rs.getString("collection_location")), empty(rs.getString("cover_image_url")),
                empty(rs.getString("cover_asset_ref")), empty(rs.getString("summary")), rs.getString("content"),
                rs.getString("status"), rs.getTimestamp("deleted_at") != null, rs.getTimestamp("updated_at").toInstant().toString(),
                rs.getString("title_en"), rs.getString("summary_en"), rs.getString("content_en"), rs.getString("period_en"), rs.getString("material_en"));
    }

    private ArticleAdminView articleView(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new ArticleAdminView(rs.getLong("id"), rs.getLong("category_id"), rs.getString("category_code"),
                rs.getString("category_name"), rs.getString("title"), rs.getString("slug"),
                empty(rs.getString("cover_image_url")), empty(rs.getString("cover_asset_ref")), rs.getString("summary"),
                rs.getString("content"), empty(rs.getString("author_display")), rs.getString("status"),
                rs.getTimestamp("deleted_at") != null, rs.getTimestamp("updated_at").toInstant().toString(),
                rs.getString("title_en"), rs.getString("summary_en"), rs.getString("content_en"));
    }

    private void requireCategory(long id) {
        if (count("select count(*) from categories where id=?", id) != 1) {
            throw new ResourceNotFoundException("分类不存在");
        }
    }

    private void requireEnabledCategory(long id) {
        if (count("select count(*) from categories where id=? and enabled=1", id) != 1) {
            throw new ResourceNotFoundException("可用分类不存在");
        }
    }

    private long count(String sql, Object... values) {
        return jdbc.queryForObject(sql, Long.class, values);
    }

    private static void ensureNotDeleted(boolean deleted) {
        if (deleted) {
            throw new ConflictException("已删除内容只能先恢复");
        }
    }

    private static String blank(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String empty(String value) {
        return value == null ? "" : value;
    }
}
