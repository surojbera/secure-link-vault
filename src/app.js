const express = require('express');
const { v4: uuidv4 } = require('uuid');
const Database = require('./database');

function createApp(database) {
  const app = express();
  
  app.use(express.json());

  // POST /links - Create a new secure link
  app.post('/links', async (req, res) => {
    try {
      const { targetUrl, expiresInMinutes } = req.body;

      // Validation
      if (!targetUrl || typeof targetUrl !== 'string') {
        return res.status(400).json({ 
          error: 'targetUrl is required and must be a string' 
        });
      }

      if (!expiresInMinutes || typeof expiresInMinutes !== 'number' || expiresInMinutes <= 0) {
        return res.status(400).json({ 
          error: 'expiresInMinutes is required and must be a positive number' 
        });
      }

      // Generate link ID and calculate expiration
      const linkId = uuidv4();
      const expiresAt = Math.floor(Date.now() / 1000) + (expiresInMinutes * 60);
      
      // Store in database
      await database.createLink(linkId, targetUrl, expiresAt);

      // Return response
      res.status(201).json({
        linkId,
        shareUrl: `/l/${linkId}`,
        expiresAt: new Date(expiresAt * 1000).toISOString()
      });

    } catch (error) {
      console.error('Error creating link:', error);
      res.status(500).json({ error: 'Internal server error' });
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
          error: 'Link not found' 
        });
      }

      // Check if link has expired
      const now = Math.floor(Date.now() / 1000);
      if (now > link.expires_at) {
        return res.status(410).json({ 
          error: 'Link has expired' 
        });
      }

      // Increment hit counter
      await database.incrementHits(linkId);

      // Redirect to target URL
      res.redirect(302, link.target_url);

    } catch (error) {
      console.error('Error accessing link:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}

module.exports = createApp;