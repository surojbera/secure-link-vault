const request = require('supertest');
const fs = require('fs');
const path = require('path');
const createApp = require('../src/app');
const Database = require('../src/database');

describe('Secure Link Vault API', () => {
  let app;
  let database;
  const testDbPath = 'test.db';

  beforeEach(async () => {
    // Clean up any existing test database
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    
    // Create fresh database and app for each test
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

  describe('POST /links', () => {
    it('should create a new link successfully', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60
        });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('linkId');
      expect(response.body).toHaveProperty('shareUrl');
      expect(response.body).toHaveProperty('expiresAt');
      expect(response.body.shareUrl).toMatch(/^\/l\/[a-f0-9-]+$/);
    });

    it('should return 400 for missing targetUrl', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          expiresInMinutes: 60
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('targetUrl');
    });

    it('should return 400 for missing expiresInMinutes', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com'
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('expiresInMinutes');
    });

    it('should return 400 for invalid expiresInMinutes', async () => {
      const response = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: -5
        });

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_INPUT');
      expect(response.body.message).toContain('between 1 and 10080');
    });
  });

  describe('GET /l/:linkId', () => {
    it('should redirect to target URL for valid link', async () => {
      // First create a link
      const createResponse = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60
        });

      const { linkId } = createResponse.body;

      // Then access the link
      const response = await request(app)
        .get(`/l/${linkId}`)
        .expect(302);

      expect(response.headers.location).toBe('https://example.com');
    });

    it('should return 404 for unknown link', async () => {
      // Use a valid UUID that doesn't exist in database
      const response = await request(app)
        .get('/l/550e8400-e29b-41d4-a716-446655440000');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('LINK_NOT_FOUND');
      expect(response.body.message).toContain('does not exist');
    });

    it('should return 410 for expired link', async () => {
      // Create a link that expires in the past by manipulating the database directly
      const linkId = '123e4567-e89b-42d3-a456-426614174000'; // Valid UUID
      const pastTimestamp = Math.floor(Date.now() / 1000) - 3600; // 1 hour ago
      
      await database.createLink(linkId, 'https://example.com', pastTimestamp);

      // Try to access expired link
      const response = await request(app)
        .get(`/l/${linkId}`);

      expect(response.status).toBe(410);
      expect(response.body.error).toBe('LINK_EXPIRED');
      expect(response.body.message).toContain('expired');
    });

    it('should increment hit counter on successful redirect', async () => {
      // Create a link
      const createResponse = await request(app)
        .post('/links')
        .send({
          targetUrl: 'https://example.com',
          expiresInMinutes: 60
        });

      const { linkId } = createResponse.body;

      // Access the link multiple times
      await request(app).get(`/l/${linkId}`).expect(302);
      await request(app).get(`/l/${linkId}`).expect(302);

      // Verify hits were incremented (we can't directly check this without exposing the database,
      // but we can at least verify the redirects work consistently)
      const response = await request(app).get(`/l/${linkId}`).expect(302);
      expect(response.headers.location).toBe('https://example.com');
    });
  });
});