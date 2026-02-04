# Secure Link Vault API

A Node.js microservice for creating and managing temporary shareable links with expiration and hit tracking.

## Features

- Create secure temporary links with custom expiration times
- Automatic link expiration handling
- Hit counter tracking
- SQLite file-based storage
- RESTful API design
- Comprehensive test coverage

## API Endpoints

### POST /links
Create a new secure link.

**Request Body:**
```json
{
  "targetUrl": "https://example.com",
  "expiresInMinutes": 60
}
```

**Response (201):**
```json
{
  "linkId": "550e8400-e29b-41d4-a716-446655440000",
  "shareUrl": "/l/550e8400-e29b-41d4-a716-446655440000",
  "expiresAt": "2024-01-01T13:00:00.000Z"
}
```

### GET /l/:linkId
Access a secure link (redirects to target URL).

**Responses:**
- `302` - Redirect to target URL (if valid and not expired)
- `404` - Link not found
- `410` - Link has expired

## Setup

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd secure-link-vault-api
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Initialize the database:**
   The SQLite database will be automatically created when the server starts.

## Running the Application

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

The server will start on port 3000 by default. You can override this by setting the `PORT` environment variable:

```bash
PORT=8080 npm start
```

## Testing

Run the test suite:
```bash
npm test
```

Run tests in watch mode during development:
```bash
npm run test:watch
```

## Project Structure

```
secure-link-vault-api/
├── src/
│   ├── app.js          # Express application setup
│   ├── database.js     # SQLite database operations
│   └── server.js       # Server startup and configuration
├── tests/
│   └── app.test.js     # API endpoint tests
├── .github/
│   └── workflows/
│       └── ci.yml      # GitHub Actions CI workflow
├── package.json
└── README.md
```

## Database Schema

The application uses SQLite with the following table structure:

```sql
CREATE TABLE links (
  id TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  hits INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s', 'now'))
);
```

## Environment Variables

- `PORT` - Server port (default: 3000)

## Error Handling

The API returns appropriate HTTP status codes and JSON error messages:

- `400` - Bad Request (invalid input)
- `404` - Not Found (link doesn't exist)
- `410` - Gone (link has expired)
- `500` - Internal Server Error

## Contributing

1. Create a feature branch
2. Make your changes
3. Add tests for new functionality
4. Ensure all tests pass: `npm test`
5. Submit a pull request

## License

MIT