package com.example.backend.service;

import com.example.backend.model.Table;
import com.example.backend.repository.InMemoryRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class TableService {
    private final InMemoryRepository repository;

    public TableService(InMemoryRepository repository) {
        this.repository = repository;
    }

    public List<Table> getTables() {
        return repository.getTables();
    }

    public Table addTable(Table table) {
        return repository.addTable(table);
    }
}
