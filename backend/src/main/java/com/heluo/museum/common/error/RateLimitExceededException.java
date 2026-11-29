package com.heluo.museum.common.error;

public class RateLimitExceededException extends RuntimeException {
    private final String code;

    public RateLimitExceededException(String message) {
        this("RATE_LIMITED", message);
    }

    public RateLimitExceededException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
