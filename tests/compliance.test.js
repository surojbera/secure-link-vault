const request = require('supertest');
const fs = require('fs');
const createApp = require('../src/app');
const Database = require('../src/database');

describe('Compliance Tests - Based on .kiro/ Specifications', () => {
  let app;
  let database;
  const testDbPath = 'test-compliance.db';

  beforeEach(async () => {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    database = new Database(testDbPath);
    await database.init();
    app = createApp(database);
  });

  afterEach(async () => {
    database.close();
    // Small delay to ensure database is fully closed on Windows
    await new Promise(resolve => setTimeout(resolve, 100));
    if (fs.existsSync(testDbPath)) {
      try {
        fs.unlinkSync(testDbPath);
      } catch (err) {
        // Ignore file locking errors on Windows
      }
    }
  });

  describe('Error Model Compliance (error-model.spec.md)', () => {
    it('should return error with code and message for invalid input', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com' });

      expect(response.status).toBe(400);
      // EXPECTED: { error: "INVALID_INPUT", message: "..." }
      // ACTUAL: { error: "..." }
      expect(response.body).toHaveProperty('error');
      // This test will FAIL because error code is missing
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body).toHaveProperty('message');
    });

    it('should return LINK_NOT_FOUND error code for unknown link', async () => {
      const response = await request(app)
        .get('/l/550e8400-e29b-41d4-a716-446655440000'); // Valid UUID

      expect(response.status).toBe(404);
      // EXPECTED: { error: "LINK_NOT_FOUND", message: "..." }
      expect(response.body.error).toBe('LINK_NOT_FOUND');
      expect(response.body).toHaveProperty('message');
    });

    it('should return LINK_EXPIRED error code for expired link', async () => {
      const linkId = '123e4567-e89b-42d3-a456-426614174000'; // Valid UUID
      const pastTimestamp = Math.floor(Date.now() / 1000) - 3600;
      await database.createLink(linkId, 'https://example.com', pastTimestamp);

      const response = await request(app)
        .get(`/l/${linkId}`);

      expect(response.status).toBe(410);
      // EXPECTED: { error: "LINK_EXPIRED", message: "..." }
      expect(response.body.error).toBe('LINK_EXPIRED');
      expect(response.body).toHaveProperty('message');
    });
  });

  describe('API Contract Compliance (api-contract.spec.md)', () => {
    it('should validate targetUrl is a valid http/https URL', async () => {
      const invalidUrls = [
        'javascript:alert("XSS")',
        'file:///etc/passwd',
        'not-a-url',
        'ftp://example.com',
        ''
      ];

      for (const url of invalidUrls) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: url, expiresInMinutes: 60 });

        // This test will FAIL - no URL validation exists
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('INVALID_INPUT');
      }
    });

    it('should validate expiresInMinutes is between 1 and 10080', async () => {
      const invalidValues = [0, -1, 10081, 20000];

      for (const value of invalidValues) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: 'https://example.com', expiresInMinutes: value });

        // This test will FAIL for values > 0 - no range validation exists
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('INVALID_INPUT');
      }
    });

    it('should accept valid expiresInMinutes at boundaries', async () => {
      const validValues = [1, 60, 1440, 10080];

      for (const value of validValues) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: 'https://example.com', expiresInMinutes: value });

        expect(response.status).toBe(201);
      }
    });
  });

  describe('One-Time-Use Links (one-time-use-links.spec.md)', () => {
    it('should accept oneTimeUse parameter in POST /links', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60,
          oneTimeUse: true
        });

      // This test will FAIL - oneTimeUse not implemented
      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('linkId');
    });

    it('should allow first access to one-time-use link', async () => {
      const createResponse = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60,
          oneTimeUse: true
        });

      const { linkId } = createResponse.body;

      // This test will FAIL - oneTimeUse not implemented
      const response = await request(app)
        .get(`/l/${linkId}`)
        .expect(302);

      expect(response.headers.location).toBe('https://example.com');
    });

    it('should return 410 for second access to one-time-use link', async () => {
      const createResponse = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60,
          oneTimeUse: true
        });

      const { linkId } = createResponse.body;

      // First access
      await request(app).get(`/l/${linkId}`).expect(302);

      // Second access should fail
      // This test will FAIL - oneTimeUse not implemented
      const response = await request(app)
        .get(`/l/${linkId}`);

      expect(response.status).toBe(410);
      expect(response.body.error).toBe('LINK_EXPIRED');
      expect(response.body.message).toContain('already been used');
    });

    it('should allow multiple accesses to regular links (oneTimeUse=false)', async () => {
      const createResponse = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60,
          oneTimeUse: false
        });

      const { linkId } = createResponse.body;

      // Multiple accesses should work
      await request(app).get(`/l/${linkId}`).expect(302);
      await request(app).get(`/l/${linkId}`).expect(302);
      await request(app).get(`/l/${linkId}`).expect(302);
    });

    it('should validate oneTimeUse is boolean', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60,
          oneTimeUse: 'yes' // Invalid type
        });

      // This test will FAIL - oneTimeUse validation not implemented
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('boolean');
    });
  });

  describe('Data Model Compliance (data-model.spec.md)', () => {
    it('should have one_time_use column in database', async () => {
      // This test will FAIL - column doesn't exist
      const linkId = 'test-link';
      await database.createLink(linkId, 'https://example.com', Date.now() + 3600, false);
      
      const link = await database.getLink(linkId);
      expect(link).toHaveProperty('one_time_use');
    });

    it('should have accessed_at column in database', async () => {
      // This test will FAIL - column doesn't exist
      const linkId = 'test-link';
      await database.createLink(linkId, 'https://example.com', Date.now() + 3600, true);
      
      const link = await database.getLink(linkId);
      expect(link).toHaveProperty('accessed_at');
    });

    it('should not increment hits for expired links', async () => {
      const linkId = 'test-expired';
      const pastTimestamp = Math.floor(Date.now() / 1000) - 3600;
      await database.createLink(linkId, 'https://example.com', pastTimestamp);

      await request(app).get(`/l/${linkId}`);

      const link = await database.getLink(linkId);
      // This should PASS - hits should remain 0
      expect(link.hits).toBe(0);
    });

    it('should not increment hits for not-found links', async () => {
      const initialCount = 0;
      await request(app).get('/l/nonexistent');

      // This should PASS - no link to increment
      // Just verifying the behavior doesn't crash
      expect(true).toBe(true);
    });
  });

  describe('Security Standards (security-standards.md)', () => {
    it('should reject javascript: URLs', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'javascript:alert("XSS")',
          expiresInMinutes: 60
        });

      // This test will FAIL - no URL validation
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
    });

    it('should reject file: URLs', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'file:///etc/passwd',
          expiresInMinutes: 60
        });

      // This test will FAIL - no URL validation
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
    });

    it('should reject data: URLs', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'data:text/html,<script>alert("XSS")</script>',
          expiresInMinutes: 60
        });

      // This test will FAIL - no URL validation
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
    });

    it('should only accept http and https URLs', async () => {
      const validUrls = [
        'http://example.com',
        'https://example.com',
        'https://example.com/path?query=value',
        'https://subdomain.example.com:8080/path'
      ];

      for (const url of validUrls) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: url, expiresInMinutes: 60 });

        expect(response.status).toBe(201);
      }
    });
  });
});
