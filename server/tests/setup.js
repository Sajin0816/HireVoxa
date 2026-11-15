// Test runs are isolated and explicitly use the in-memory demonstration adapter.
process.env.NODE_ENV = 'test';
process.env.ALLOW_IN_MEMORY_DEMO = 'true';
process.env.REQUIRE_DB = 'false';

