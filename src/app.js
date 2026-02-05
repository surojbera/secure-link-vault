const express = require('express');
const { v4: uuidv4 } = require('uuid');
const Database = require('./database');

// Utility function to validate HTTP/HTTPS URLs
function isValidHttpUrl(string) {
  let url;
  try {
    url = new URL(string);
  } catch (_) {
    return false;
  }
  return url.protocol === "http:" || url.protocol === "https:";
}

function createApp(database) {
  const app = express();
  
  app.use(express.json());

  // POST /links - Create a new secure link
  app.post('/links', async (req, res) => {
    try {
      const { targetUrl, expiresInMinutes, oneTimeUse } = req.body;

      // Validate targetUrl
      if (!targetUrl || typeof targetUrl !== 'string') {
        return res.status(400).json({ 
          error: 'INVALID_INPUT',
          message: 'targetUrl is required and must be a string'
        });
      }

      if (!isValidHttpUrl(targetUrl)) {
        return res.status(400).json({
          error: 'INVALID_INPUT',
          message: 'targetUrl must be a valid http or https URL'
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
  app.get('/l/:linkId', async (req, res) => {
    try {
      const { linkId } = req.params;
      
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