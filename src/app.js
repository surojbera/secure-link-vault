const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const Database = require('./database');
const { isValidUUID, validateSecureUrl, sanitizeUrlForLogging } = require('./security');

// Rate limiters
const createLinkLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100, // 100 requests per hour per IP
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many link creation requests. Please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const accessLinkLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 1000, // 1000 requests per hour per IP
  message: {
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many link access requests. Please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

function createApp(database) {
  const app = express();
  
  // Security headers
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true
    }
  }));
  
  // Request body size limit (1KB)
  app.use(express.json({ limit: '1kb' }));

  // POST /links - Create a new secure link
  app.post('/links', createLinkLimiter, async (req, res) => {
    try {
      const { targetUrl, expiresInMinutes, oneTimeUse } = req.body;

      // Validate targetUrl
      if (!targetUrl || typeof targetUrl !== 'string') {
        return res.status(400).json({ 
          error: 'INVALID_INPUT',
          message: 'targetUrl is required and must be a string'
        });
      }

      const urlValidation = validateSecureUrl(targetUrl);
      if (!urlValidation.valid) {
        return res.status(400).json({
          error: 'INVALID_INPUT',
          message: urlValidation.error
        });
      }

      // Validate expiresInMinutes
      if (!expiresInMinutes || typeof expiresInMinutes !== 'number') {
        return res.status(400).json({ 
          error: 'INVALID_INPUT',
          message: 'expiresInMinutes is required and must be a number'
        });
      }

      if (expiresInMinutes < 1 || expiresInMinutes > 10080) {
        return res.status(400).json({ 
          error: 'INVALID_INPUT',
          message: 'expiresInMinutes must be between 1 and 10080 (7 days)'
        });
      }

      // Validate oneTimeUse
      if (oneTimeUse !== undefined && typeof oneTimeUse !== 'boolean') {
        return res.status(400).json({
          error: 'INVALID_INPUT',
          message: 'oneTimeUse must be a boolean value'
        });
      }

      // Generate link ID and calculate expiration
      const linkId = uuidv4();
      const expiresAt = Math.floor(Date.now() / 1000) + (expiresInMinutes * 60);
      
      // Store in database
      await database.createLink(linkId, targetUrl, expiresAt, oneTimeUse || false);

      // Return response
      res.status(201).json({
        linkId,
        shareUrl: `/l/${linkId}`,
        expiresAt: new Date(expiresAt * 1000).toISOString()
      });

    } catch (error) {
      res.status(500).json({ 
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred. Please try again later.'
      });
    }
  });

  // GET /l/:linkId - Redirect to target URL
  app.get('/l/:linkId', accessLinkLimiter, async (req, res) => {
    try {
      const { linkId } = req.params;
      
      // Validate linkId format
      if (!isValidUUID(linkId)) {
        return res.status(400).json({
          error: 'INVALID_INPUT',
          message: 'Invalid link ID format'
        });
      }
      
      // Get link from database
      const link = await database.getLink(linkId);
      
      if (!link) {
        return res.status(404).json({ 
          error: 'LINK_NOT_FOUND',
          message: 'The requested link does not exist'
        });
      }

      // Check if link has expired
      const now = Math.floor(Date.now() / 1000);
      if (now > link.expires_at) {
        return res.status(410).json({ 
          error: 'LINK_EXPIRED',
          message: 'This link has expired and is no longer available'
        });
      }

      // Check if one-time-use link has already been accessed
      if (link.one_time_use && link.accessed_at) {
        return res.status(410).json({
          error: 'LINK_EXPIRED',
          message: 'This link has already been used and is no longer available'
        });
      }

      // Mark one-time-use links as accessed
      if (link.one_time_use) {
        await database.markAsAccessed(linkId);
      }

      // Increment hit counter
      await database.incrementHits(linkId);

      // Redirect to target URL
      res.redirect(302, link.target_url);

    } catch (error) {
      res.status(500).json({ 
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred. Please try again later.'
      });
    }
  });

  return app;
}

module.exports = createApp;