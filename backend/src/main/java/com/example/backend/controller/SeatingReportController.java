package com.example.backend.controller;

import com.example.backend.model.SeatingReportRequest;
import com.example.backend.service.SeatingReportService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SeatingReportController {
    private final SeatingReportService seatingReportService;

    public SeatingReportController(SeatingReportService seatingReportService) {
        this.seatingReportService = seatingReportService;
    }

    @PostMapping("/seating-report")
    public ResponseEntity<String> report(@RequestBody SeatingReportRequest request) {
        var report = seatingReportService.generate(request);
        var response = ResponseEntity.ok().contentType(MediaType.TEXT_PLAIN);
        if (report.completionId() != null) {
            response.header("X-Sarvam-Completion-Id", report.completionId());
        }
        return response.body(report.text());
    }
}
