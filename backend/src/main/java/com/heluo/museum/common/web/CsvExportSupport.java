package com.heluo.museum.common.web;

import java.nio.charset.StandardCharsets;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * Shared helpers for safe CSV exports (UTF-8 BOM + spreadsheet formula neutralization)
 * and SQL LIKE wildcard escaping.
 */
public final class CsvExportSupport {
    public static final MediaType TEXT_CSV_UTF8 = MediaType.parseMediaType("text/csv; charset=UTF-8");

    private CsvExportSupport() {}

    public static StringBuilder newBomCsv() {
        return new StringBuilder("\uFEFF");
    }

    public static String csvCell(String raw) {
        String value = raw == null ? "" : raw;
        String trimmed = value.stripLeading();
        if (!trimmed.isEmpty()) {
            char first = trimmed.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
                value = "'" + value;
            }
        }
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    public static ResponseEntity<byte[]> csvResponse(String filename, CharSequence csvContent) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(TEXT_CSV_UTF8);
        headers.setContentDisposition(ContentDisposition.attachment().filename(filename, StandardCharsets.UTF_8).build());
        headers.setCacheControl(CacheControl.noStore());
        return ResponseEntity.ok().headers(headers).body(csvContent.toString().getBytes(StandardCharsets.UTF_8));
    }

    public static String escapeLike(String raw) {
        return raw.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }
}
