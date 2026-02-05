# Fixes Required - Secure Link Vault

This document provides a prioritized list of fixes needed to bring the application into compliance with specifications in `.kiro/` folder.

---

## 🔴 CRITICAL - Fix Immediately (Security)

### 1. Add URL Validation (SECURITY VULNERABILITY)

**File:** `src/app.js`  
**Lines:** 14-19  
**Issue:** Accepts ANY string as targetUrl, including malicious URLs

**Current Code:**
```javascript
if (!targetUrl || typeof targetUrl !== 'string') {
  return res.status(400).json({ 
    error: 'targetUrl is required and must be a string' 
  });
}
```

**Required Fix:**
```javascript
// Add URL validation function
function isValidHttpUrl(string) {
  let url;
  try {
    url = new URL(string);
  } catch (_) {
    return false;
  }
  return url.protocol === "http:" || url.protocol === "https:";
}

// In POST /links handler:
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
```

**Specification:** `security-standards.md` - "Avoid open redirects: validate/normalize target URLs before redirecting"

---

## 🔴 HIGH PRIORITY - API Contract Violations

### 2. Fix Error Model Format

**File:** `src/app.js`  
**Lines:** All error responses (17-19, 23-25, 54-56, 62-64, 73)  
**Issue:** Error responses don't follow specification format

**Specification:** `error-model.spec.md`

**Required Format:**
```javascript
{
  "error": "<ERROR_CODE>",
  "message": "<human readable message>"
}
```

**Error Codes to Use:**
- `INVALID_INPUT` → 400
- `LINK_NOT_FOUND` → 404
- `LINK_EXPIRED` → 410
- `INTERNAL_ERROR` → 500

**Changes Required:**

```javascript
// Line 17-19: Change from
return res.status(400).json({ 
  error: 'targetUrl is required and must be a string' 
});

// To:
return res.status(400).json({ 
  error: 'INVALID_INPUT',
  message: 'targetUrl is required and must be a string'
});

// Line 54-56: Change from
return res.status(404).json({ 
  error: 'Link not found' 
});

// To:
return res.status(404).json({ 
  error: 'LINK_NOT_FOUND',
  message: 'The requested link does not exist'
});

// Line 62-64: Change from
return res.status(410).json({ 
  error: 'Link has expired' 
});

// To:
return res.status(410).json({ 
  error: 'LINK_EXPIRED',
  message: 'This link has expired and is no longer available'
});

// Line 73: Change from
res.status(500).json({ error: 'Internal server error' });

// To:
res.status(500).json({ 
  error: 'INTERNAL_ERROR',
  message: 'An unexpected error occurred. Please try again later.'
});
```

---

### 3. Add expiresInMinutes Range Validation

**File:** `src/app.js`  
**Lines:** 21-25  
**Issue:** Only checks if positive, doesn't validate range 1-10080

**Specification:** `api-contract.spec.md` - "expiresInMinutes: integer (required, must be >= 1 and <= 10080)"

**Current Code:**
```javascript
if (!expiresInMinutes || typeof expiresInMinutes !== 'number' || expiresInMinutes <= 0) {
  return res.status(400).json({ 
    error: 'expiresInMinutes is required and must be a positive number' 
  });
}
```

**Required Fix:**
```javascript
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
```

---

## 🟡 MEDIUM PRIORITY - Missing Feature

### 4. Implement One-Time-Use Links

**Specification:** `one-time-use-links.spec.md`

This is a multi-step fix requiring database migration and application logic changes.

#### Step 4.1: Database Migration

**File:** `src/database.js`  
**Lines:** 18-26 (CREATE TABLE statement)

**Current Schema:**
```sql
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  hits INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s', 'now'))
)
```

**Required Schema:**
```sql
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  hits INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s', 'now')),
  one_time_use INTEGER NOT NULL DEFAULT 0,
  accessed_at INTEGER NULL
)
```

**Note:** SQLite uses INTEGER for boolean (0 = false, 1 = true)

#### Step 4.2: Update createLink Method

**File:** `src/database.js`  
**Lines:** 32-45

**Current:**
```javascript
async createLink(id, targetUrl, expiresAt) {
  return new Promise((resolve, reject) => {
    this.db.run(
      'INSERT INTO links (id, target_url, expires_at) VALUES (?, ?, ?)',
      [id, targetUrl, expiresAt],
      // ...
    );
  });
}
```

**Required:**
```javascript
async createLink(id, targetUrl, expiresAt, oneTimeUse = false) {
  return new Promise((resolve, reject) => {
    this.db.run(
      'INSERT INTO links (id, target_url, expires_at, one_time_use) VALUES (?, ?, ?, ?)',
      [id, targetUrl, expiresAt, oneTimeUse ? 1 : 0],
      function(err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id, targetUrl, expiresAt, oneTimeUse });
        }
      }
    );
  });
}
```

#### Step 4.3: Add markAsAccessed Method

**File:** `src/database.js`  
**Add new method after incrementHits:**

```javascript
async markAsAccessed(id) {
  return new Promise((resolve, reject) => {
    const now = Math.floor(Date.now() / 1000);
    this.db.run(
      'UPDATE links SET accessed_at = ? WHERE id = ?',
      [now, id],
      function(err) {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      }
    );
  });
}
```

#### Step 4.4: Update POST /links Handler

**File:** `src/app.js`  
**Lines:** 13-40

**Add validation for oneTimeUse:**
```javascript
const { targetUrl, expiresInMinutes, oneTimeUse } = req.body;

// After existing validations, add:
if (oneTimeUse !== undefined && typeof oneTimeUse !== 'boolean') {
  return res.status(400).json({
    error: 'INVALID_INPUT',
    message: 'oneTimeUse must be a boolean value'
  });
}

// Update createLink call:
await database.createLink(linkId, targetUrl, expiresAt, oneTimeUse || false);
```

#### Step 4.5: Update GET /l/:linkId Handler

**File:** `src/app.js`  
**Lines:** 43-75

**Add one-time-use logic:**
```javascript
// After checking expiration, add:

// Check if one-time-use link has already been accessed
if (link.one_time_use && link.accessed_at) {
  return res.status(410).json({
    error: 'LINK_EXPIRED',
    message: 'This link has already been used and is no longer available'
  });
}

// Before redirect, mark one-time-use links as accessed:
if (link.one_time_use) {
  await database.markAsAccessed(linkId);
}

// Increment hit counter (existing code)
await database.incrementHits(linkId);

// Redirect (existing code)
res.redirect(302, link.target_url);
```

---

## 🟢 LOW PRIORITY - Code Quality

### 5. Implement Structured Logging

**Specification:** `logging-standards.md`

**File:** `src/app.js`  
**Lines:** 38, 72

**Current:**
```javascript
console.error('Error creating link:', error);
console.error('Error accessing link:', error);
```

**Required:**
```javascript
// Create logger utility (new file: src/logger.js)
const logger = {
  info: (message, meta = {}) => {
    console.log(JSON.stringify({ level: 'INFO', message, ...meta, timestamp: new Date().toISOString() }));
  },
  warn: (message, meta = {}) => {
    console.warn(JSON.stringify({ level: 'WARN', message, ...meta, timestamp: new Date().toISOString() }));
  },
  error: (message, meta = {}) => {
    // Never log targetUrl or sensitive data
    const safeMeta = { ...meta };
    delete safeMeta.targetUrl;
    console.error(JSON.stringify({ level: 'ERROR', message, ...safeMeta, timestamp: new Date().toISOString() }));
  }
};

// In app.js:
logger.info('Link created', { linkId, expiresInMinutes });
logger.warn('Link not found', { linkId });
logger.warn('Link expired', { linkId });
logger.error('Failed to create link', { error: error.message });
```

---

## Testing After Fixes

After implementing fixes, run:

```bash
# Run all tests
npm test

# Run compliance tests specifically
npm test -- tests/compliance.test.js

# Expected results after fixes:
# - Basic tests: 8/8 PASS
# - Compliance tests: 19/19 PASS
```

---

## Checklist

Use this checklist to track progress:

- [ ] 1. Add URL validation (CRITICAL)
- [ ] 2. Fix error model format (HIGH)
- [ ] 3. Add expiresInMinutes range validation (HIGH)
- [ ] 4.1. Update database schema (MEDIUM)
- [ ] 4.2. Update createLink method (MEDIUM)
- [ ] 4.3. Add markAsAccessed method (MEDIUM)
- [ ] 4.4. Update POST /links handler (MEDIUM)
- [ ] 4.5. Update GET /l/:linkId handler (MEDIUM)
- [ ] 5. Implement structured logging (LOW)
- [ ] Run all tests and verify 100% pass
- [ ] Update README.md with new features
- [ ] Security audit
- [ ] Deploy to staging

---

## Estimated Time

- Critical fixes (1-2): 2-3 hours
- High priority fixes (3): 1 hour
- Medium priority fixes (4): 3-4 hours
- Low priority fixes (5): 1-2 hours
- Testing and verification: 1-2 hours

**Total: 8-12 hours**

---

## Questions?

Refer to specifications in `.kiro/` folder:
- `specs/api-contract.spec.md`
- `specs/error-model.spec.md`
- `specs/one-time-use-links.spec.md`
- `specs/data-model.spec.md`
- `standards/security-standards.md`
- `standards/logging-standards.md`
