# Security Hardening Requirements

## Overview
This specification defines additional security hardening measures for the Secure Link Vault API to protect against common web vulnerabilities and ensure defense-in-depth.

## User Stories

### US-1: Rate Limiting Protection
**As a** system administrator  
**I want** rate limiting on link creation and access  
**So that** the service is protected from abuse and DoS attacks

**Acceptance Criteria:**
1.1. POST /links endpoint has rate limiting per IP address  
1.2. Rate limit: maximum 100 link creations per IP per hour  
1.3. Rate limit: maximum 1000 link accesses per IP per hour  
1.4. Exceeded rate limits return 429 Too Many Requests with proper error format  
1.5. Rate limit headers included in responses (X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset)

### US-2: Request Size Limits
**As a** system administrator  
**I want** request body size limits enforced  
**So that** the service is protected from large payload attacks

**Acceptance Criteria:**
2.1. Request body size limited to 1KB for POST /links  
2.2. Requests exceeding size limit return 413 Payload Too Large  
2.3. Error response follows error-model.spec.md format

### US-3: Input Sanitization
**As a** security engineer  
**I want** all user inputs sanitized and validated  
**So that** injection attacks are prevented

**Acceptance Criteria:**
3.1. linkId parameter validated as UUID format  
3.2. Invalid UUID format returns 400 INVALID_INPUT  
3.3. targetUrl length limited to 2048 characters  
3.4. targetUrl validated against URL length limits  
3.5. No SQL injection possible through any input

### US-4: Security Headers
**As a** security engineer  
**I want** security headers on all responses  
**So that** browser-based attacks are mitigated

**Acceptance Criteria:**
4.1. X-Content-Type-Options: nosniff header present  
4.2. X-Frame-Options: DENY header present  
4.3. X-XSS-Protection: 1; mode=block header present  
4.4. Strict-Transport-Security header present (HTTPS only)  
4.5. Content-Security-Policy header present

### US-5: Logging Security
**As a** security auditor  
**I want** security events logged without sensitive data  
**So that** security incidents can be investigated

**Acceptance Criteria:**
5.1. Failed validation attempts logged (without sensitive data)  
5.2. Rate limit violations logged with IP and timestamp  
5.3. targetUrl never logged in full (only domain logged)  
5.4. linkId logged for audit trail  
5.5. No stack traces in production logs

### US-6: URL Validation Enhancement
**As a** security engineer  
**I want** enhanced URL validation  
**So that** malicious URLs are blocked

**Acceptance Criteria:**
6.1. Localhost URLs rejected (127.0.0.1, localhost, 0.0.0.0)  
6.2. Private IP ranges rejected (10.x.x.x, 172.16-31.x.x, 192.168.x.x)  
6.3. Link-local addresses rejected (169.254.x.x)  
6.4. IPv6 localhost rejected (::1, ::ffff:127.0.0.1)  
6.5. URLs with credentials rejected (http://user:pass@example.com)  
6.6. Non-standard ports validated (only 80, 443, 8080, 8443 allowed)

### US-7: CORS Configuration
**As a** system administrator  
**I want** CORS properly configured  
**So that** only authorized origins can access the API

**Acceptance Criteria:**
7.1. CORS enabled with explicit origin whitelist  
7.2. Credentials not allowed in CORS  
7.3. Only GET and POST methods allowed  
7.4. Preflight requests handled correctly

### US-8: Error Information Disclosure
**As a** security engineer  
**I want** error messages to not leak implementation details  
**So that** attackers cannot gather system information

**Acceptance Criteria:**
8.1. Database errors return generic INTERNAL_ERROR  
8.2. No stack traces in error responses  
8.3. No version information in error responses  
8.4. No file paths in error responses  
8.5. Timing attacks mitigated (consistent response times)

## Non-Functional Requirements

### NFR-1: Performance
- Rate limiting checks must add < 5ms latency
- Security header addition must add < 1ms latency

### NFR-2: Backward Compatibility
- All changes must maintain API contract compatibility
- Existing valid requests must continue to work
- Only invalid/malicious requests should be blocked

### NFR-3: Monitoring
- Security events must be monitorable
- Rate limit metrics must be exposed
- Failed validation metrics must be tracked

## Security Threat Model

### Threats Addressed
1. **DoS/DDoS Attacks** - Mitigated by rate limiting
2. **SSRF (Server-Side Request Forgery)** - Mitigated by URL validation
3. **Injection Attacks** - Mitigated by input validation and parameterized queries
4. **Information Disclosure** - Mitigated by safe error messages and logging
5. **XSS/Clickjacking** - Mitigated by security headers
6. **Brute Force** - Mitigated by rate limiting

### Out of Scope
- Authentication/Authorization (not required per product spec)
- Encryption at rest (SQLite file-level encryption)
- Network-level DDoS protection (handled by infrastructure)

## Testing Requirements

### Security Tests Required
1. Rate limiting tests (verify limits enforced)
2. Input validation tests (malformed inputs rejected)
3. URL validation tests (malicious URLs blocked)
4. Security header tests (headers present)
5. Error message tests (no information leakage)
6. CORS tests (proper configuration)
7. Request size limit tests (large payloads rejected)

### Penetration Testing
- Manual testing with common attack vectors
- Automated security scanning recommended
- OWASP Top 10 coverage verification

## Implementation Priority

### Phase 1 (Critical - Must Have)
- US-3: Input Sanitization (UUID validation, length limits)
- US-6: URL Validation Enhancement (SSRF protection)
- US-8: Error Information Disclosure (safe error messages)

### Phase 2 (High Priority - Should Have)
- US-1: Rate Limiting Protection
- US-4: Security Headers
- US-5: Logging Security

### Phase 3 (Nice to Have)
- US-2: Request Size Limits
- US-7: CORS Configuration

## Dependencies
- express-rate-limit (for rate limiting)
- helmet (for security headers)
- validator (for enhanced URL validation)

## Breaking Changes
None - all security enhancements are additive and maintain backward compatibility with valid requests.

## Migration Notes
- Existing links in database are unaffected
- Existing valid API clients continue to work
- Only malicious or invalid requests are blocked
