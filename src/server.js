const createApp = require('./app');
const Database = require('./database');

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // Initialize database
    const database = new Database();
    await database.init();
    console.log('Database initialized');

    // Create and start Express app
    const app = createApp(database);
    
    const server = app.listen(PORT, () => {
      console.log(`Secure Link Vault API running on port ${PORT}`);
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
      console.log('SIGTERM received, shutting down gracefully');
      server.close(() => {
        database.close();
        process.exit(0);
      });
    });

    process.on('SIGINT', () => {
      console.log('SIGINT received, shutting down gracefully');
      server.close(() => {
        database.close();
        process.exit(0);
      });
    });

  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();