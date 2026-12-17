package com.example.backend.exception;

public class NoFeasibleSeatingException extends RuntimeException {
    public NoFeasibleSeatingException(String message) {
        super(message);
    }
}
