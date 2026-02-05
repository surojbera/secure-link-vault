// Security validation utilities

/**
 * Validates if a string is a valid UUID v4 format
 * @param {string} str - String to validate
 * @returns {boolean} - True if valid UUID
 */
function isValidUUID(str) {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

/**
 * Validates HTTP/HTTPS URLs with enhanced security checks
 * @param {string} urlString - URL to validate
 * @returns {object} - { valid: boolean, error: string|null }
 */
function validateSecureUrl(urlString) {
  // Basic type and length checks
  if (typeof urlString !== 'string') {
    return { valid: false, error: 'URL must be a string' };
  }

  if (urlString.length > 2048) {
    return { valid: false, error: 'URL exceeds maximum length of 2048 characters' };
  }

  // Parse URL
  let url;
  try {
    url = new URL(urlString);
  } catch (error) {
    return { valid: false, error: 'Invalid URL format' };
  }

  // Protocol validation
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { valid: false, error: 'Only http and https protocols are allowed' };
  }

  // Reject URLs with credentials
  if (url.username || url.password) {
    return { valid: false, error: 'URLs with credentials are not allowed' };
  }

  // Port validation (only standard and common alternative ports)
  const allowedPorts = ['', '80', '443', '8080', '8443'];
  if (!allowedPorts.includes(url.port)) {
    return { valid: false, error: 'Only standard ports (80, 443, 8080, 8443) are allowed' };
  }

  // Hostname validation - reject localhost and private IPs
  const hostname = url.hostname.toLowerCase();

  // Reject localhost variations
  const localhostPatterns = [
    'localhost',
    '127.0.0.1',
    '0.0.0.0'
  ];
  
  if (localhostPatterns.includes(hostname)) {
    return { valid: false, error: 'Localhost URLs are not allowed' };
  }

  // Reject IPv6 localhost
  if (hostname === '[::1]' || hostname === '::1' || hostname.includes('::ffff:127.')) {
    return { valid: false, error: 'Localhost URLs are not allowed' };
  }

  // Reject private IP ranges (IPv4)
  if (isPrivateIPv4(hostname)) {
    return { valid: false, error: 'Private IP addresses are not allowed' };
  }

  // Reject link-local addresses
  if (isLinkLocalIPv4(hostname)) {
    return { valid: false, error: 'Link-local addresses are not allowed' };
  }

  // Reject IPv6 private/local addresses
  if (isPrivateIPv6(hostname)) {
    return { valid: false, error: 'Private IPv6 addresses are not allowed' };
  }

  return { valid: true, error: null };
}

/**
 * Checks if hostname is a private IPv4 address
 * @param {string} hostname - Hostname to check
 * @returns {boolean} - True if private IP
 */
function isPrivateIPv4(hostname) {
  const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const match = hostname.match(ipv4Regex);
  
  if (!match) return false;

  const octets = match.slice(1).map(Number);
  
  // Validate octets are in range 0-255
  if (octets.some(octet => octet > 255)) return false;

  const [a, b] = octets;

  // 10.0.0.0/8
  if (a === 10) return true;

  // 172.16.0.0/12
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16
  if (a === 192 && b === 168) return true;

  return false;
}

/**
 * Checks if hostname is a link-local IPv4 address
 * @param {string} hostname - Hostname to check
 * @returns {boolean} - True if link-local IP
 */
function isLinkLocalIPv4(hostname) {
  const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const match = hostname.match(ipv4Regex);
  
  if (!match) return false;

  const octets = match.slice(1).map(Number);
  const [a, b] = octets;

  // 169.254.0.0/16
  return a === 169 && b === 254;
}

/**
 * Checks if hostname is a private IPv6 address
 * @param {string} hostname - Hostname to check
 * @returns {boolean} - True if private IPv6
 */
function isPrivateIPv6(hostname) {
  // Check for IPv6 patterns (must contain colons and be in brackets or raw)
  if (!hostname.includes(':')) return false;

  // Remove brackets if present
  const cleanHostname = hostname.replace(/^\[|\]$/g, '').toLowerCase();

  // Loopback
  if (cleanHostname === '::1') return true;

  // IPv4-mapped IPv6 loopback
  if (cleanHostname.includes('::ffff:127.')) return true;

  // Link-local (fe80::/10)
  if (cleanHostname.startsWith('fe80:')) return true;

  // Unique local addresses (fc00::/7)
  if (cleanHostname.startsWith('fc') || cleanHostname.startsWith('fd')) return true;

  return false;
}

/**
 * Sanitizes a URL for logging (returns only domain)
 * @param {string} urlString - URL to sanitize
 * @returns {string} - Domain only or 'invalid-url'
 */
function sanitizeUrlForLogging(urlString) {
  try {
    const url = new URL(urlString);
    return url.hostname;
  } catch (error) {
    return 'invalid-url';
  }
}

module.exports = {
  isValidUUID,
  validateSecureUrl,
  sanitizeUrlForLogging
};
