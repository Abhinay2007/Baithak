package com.example.backend.controller;

import com.example.backend.model.Assignment;
import com.example.backend.model.ResolveRequest;
import com.example.backend.model.ResolveResponse;
import com.example.backend.model.SolveRequest;
import com.example.backend.service.SeatingSolverService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@CrossOrigin(origins = {"http://localhost:5173", "http://127.0.0.1:5173"})
public class SolverController {
    private final SeatingSolverService seatingSolverService;

    public SolverController(SeatingSolverService seatingSolverService) {
        this.seatingSolverService = seatingSolverService;
    }

    @PostMapping("/solve")
    public List<Assignment> solve(@RequestBody SolveRequest request) {
        return seatingSolverService.solve(request);
    }

    @PostMapping("/resolve")
    public ResolveResponse resolve(@RequestBody ResolveRequest request) {
        return seatingSolverService.resolve(request);
    }
}
