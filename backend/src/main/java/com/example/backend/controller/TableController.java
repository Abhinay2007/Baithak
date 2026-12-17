package com.example.backend.controller;

import com.example.backend.model.Table;
import com.example.backend.service.TableService;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/tables")
@CrossOrigin(origins = {"http://localhost:5173", "http://127.0.0.1:5173"})
public class TableController {
    private final TableService tableService;

    public TableController(TableService tableService) {
        this.tableService = tableService;
    }

    @GetMapping
    public List<Table> getTables() {
        return tableService.getTables();
    }

    @PostMapping
    public Table addTable(@RequestBody Table table) {
        return tableService.addTable(table);
    }
}
