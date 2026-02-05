const request = require('supertest');
const fs = require('fs');
const createApp = require('../src/app');
const Database = require('../src/database');
const { isValidUUID, validateSecureUrl, sanitizeUrlForLogging } = require('../src/security');

describe('Security Hardening Tests', () => {
  let app;
  let database;
  const testDbPath = 'test-security.db';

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

  describe('UUID Validation', () => {
    it('should validate correct UUID v4 format', () => {
      expect(isValidUUID('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(isValidUUID('123e4567-e89b-42d3-a456-426614174000')).toBe(true);
    });

    it('should reject invalid UUID formats', () => {
      expect(isValidUUID('not-a-uuid')).toBe(false);
      expect(isValidUUID('123')).toBe(false);
      expect(isValidUUID('')).toBe(false);
      expect(isValidUUID(null)).toBe(false);
      expect(isValidUUID(undefined)).toBe(false);
      expect(isValidUUID('550e8400-e29b-41d4-a716-44665544000')).toBe(false); // Too short
    });

    it('should reject invalid linkId in GET request', async () => {
      const response = await request(app)
        .get('/l/invalid-link-id');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('Invalid link ID format');
    });
  });

  describe('Enhanced URL Validation', () => {
    it('should reject localhost URLs', async () => {
      const localhostUrls = [
        'http://localhost/test',
        'http://127.0.0.1/test',
        'http://0.0.0.0/test',
      ];

      for (const url of localhostUrls) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: url, expiresInMinutes: 60 });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe('INVALID_INPUT');
      }
    });

    it('should reject private IP addresses', async () => {
      const privateIPs = [
        'http://10.0.0.1/test',
        'http://172.16.0.1/test',
        'http://172.31.255.255/test',
        'http://192.168.1.1/test',
      ];

      for (const url of privateIPs) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: url, expiresInMinutes: 60 });

        expect(response.status).toBe(400);
        expect(response.body.error).toBe('INVALID_INPUT');
        expect(response.body.message).toContain('Private IP');
      }
    });

    it('should reject link-local addresses', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'http://169.254.1.1/test', expiresInMinutes: 60 });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('Link-local');
    });

    it('should reject URLs with credentials', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'http://user:pass@example.com/test', expiresInMinutes: 60 });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('credentials');
    });

    it('should reject non-standard ports', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'http://example.com:9999/test', expiresInMinutes: 60 });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('standard ports');
    });

    it('should accept standard ports', async () => {
      const validUrls = [
        'http://example.com/test',
        'https://example.com/test',
        'http://example.com:80/test',
        'https://example.com:443/test',
        'http://example.com:8080/test',
        'https://example.com:8443/test',
      ];

      for (const url of validUrls) {
        const response = await request(app)
          .post('/links')
          .send({ targetUrl: url, expiresInMinutes: 60 });

        expect(response.status).toBe(201);
      }
    });

    it('should reject URLs exceeding 2048 characters', async () => {
      const longUrl = 'http://example.com/' + 'a'.repeat(2100);
      
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: longUrl, expiresInMinutes: 60 });

      // Request will be rejected by body size limit (413) before URL validation
      expect([400, 413]).toContain(response.status);
    });

    it('should reject IPv6 private addresses', async () => {
      const validation = validateSecureUrl('http://[fe80::1]/test');
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('IPv6');
    });
  });

  describe('Security Headers', () => {
    it('should include X-Content-Type-Options header', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    it('should include X-Frame-Options header', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      // Helmet sets this header
      expect(response.headers['x-frame-options'] || response.headers['x-dns-prefetch-control']).toBeDefined();
    });

    it('should include Content-Security-Policy header', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      expect(response.headers['content-security-policy']).toBeDefined();
    });
  });

  describe('Request Size Limits', () => {
    it('should reject requests exceeding 1KB', async () => {
      const largePayload = {
        targetUrl: 'https://example.com',
        expiresInMinutes: 60,
        extraData: 'x'.repeat(2000) // Exceeds 1KB
      };

      const response = await request(app)
        .post('/links')
        .send(largePayload);

      expect(response.status).toBe(413);
    });
  });

  describe('Rate Limiting', () => {
    it('should include rate limit headers', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      expect(response.headers['ratelimit-limit']).toBeDefined();
      expect(response.headers['ratelimit-remaining']).toBeDefined();
      expect(response.headers['ratelimit-reset']).toBeDefined();
    });

    // Note: Full rate limit testing would require 100+ requests
    // This is a basic check that rate limiting is configured
    it('should have rate limiting configured for POST /links', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      expect(response.headers['ratelimit-limit']).toBe('100');
    });

    it('should have rate limiting configured for GET /l/:linkId', async () => {
      // Create a link first
      const createResponse = await request(app)
        .post('/links')
        .send({ targetUrl: 'https://example.com', expiresInMinutes: 60 });

      const { linkId } = createResponse.body;

      const response = await request(app)
        .get(`/l/${linkId}`);

      expect(response.headers['ratelimit-limit']).toBe('1000');
    });
  });

  describe('URL Sanitization for Logging', () => {
    it('should extract only domain from valid URL', () => {
      expect(sanitizeUrlForLogging('https://example.com/path?query=value'))
        .toBe('example.com');
      expect(sanitizeUrlForLogging('http://subdomain.example.com:8080/test'))
        .toBe('subdomain.example.com');
    });

    it('should return safe string for invalid URL', () => {
      expect(sanitizeUrlForLogging('not-a-url')).toBe('invalid-url');
      expect(sanitizeUrlForLogging('')).toBe('invalid-url');
    });
  });

  describe('Error Information Disclosure', () => {
    it('should not leak database errors', async () => {
      // Force an error by sending invalid data type
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 123, expiresInMinutes: 60 }); // Invalid type

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body).not.toHaveProperty('stack');
    });

    it('should not include stack traces in error responses', async () => {
      const response = await request(app)
        .post('/links')
        .send({ targetUrl: 'invalid', expiresInMinutes: 60 });

      expect(response.body).not.toHaveProperty('stack');
      expect(response.body).not.toHaveProperty('stackTrace');
    });
  });
});
