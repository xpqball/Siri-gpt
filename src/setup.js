// This mode serves only a static generator. It has no access to the vault,
// does not request an account, and never sees the generated module value.
function setupPage() {
  if (method !== 'GET' || url !== HOME + '/') return local('', 404);
  return local(__SETUP_DOCUMENT__, 200, {
    'Content-Security-Policy': __SETUP_CSP__ + "; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  });
}
