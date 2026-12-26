/**
 * Sign-in, own account and API keys, and the owner's user list.
 *
 * Every result is a JSON string, as in EightDService. Passwords and keys are only
 * ever parameters of actions: they travel in the request body, never in an address
 * that a log could keep.
 */
@path: '/api/cnma/AUTH_SRV'
@(requires: 'any')
service AuthService {

    /** What the sign-in page needs: Google client id, trial roles, AI providers. */
    function getAuthConfig() returns LargeString;

    /** These three return `{ token }`. */
    action   register(email : String, password : String, displayName : String) returns LargeString;
    action   login(email : String, password : String) returns LargeString;
    action   loginGoogle(credential : LargeString) returns LargeString;

    @(requires: 'authenticated-user')
    action   logout() returns LargeString;

    /** Who is signed in and which AI this account runs on. */
    @(requires: 'authenticated-user')
    function me() returns LargeString;

    @(requires: 'authenticated-user')
    action   changePassword(currentPassword : String, newPassword : String) returns LargeString;

    // ── API keys of the signed-in account. A stored key is never returned. ──
    @(requires: 'authenticated-user')
    function listApiKeys() returns LargeString;

    /** Asks the provider which models this key can use: a typed key, or a stored one by id. */
    @(requires: 'authenticated-user')
    action   listModels(id : String, provider : String, apiKey : String, baseUrl : String) returns LargeString;

    /** Makes one short real call; the key is stored and switched on only when that succeeds. */
    @(requires: 'authenticated-user')
    action   saveApiKey(id : String, provider : String, apiKey : String, model : String, baseUrl : String) returns LargeString;

    /** Empty id: use no key. */
    @(requires: 'authenticated-user')
    action   activateApiKey(id : String) returns LargeString;

    @(requires: 'authenticated-user')
    action   deleteApiKey(id : String) returns LargeString;

    // ── Owner only (ADMIN_EMAILS) ──
    @(requires: 'owner')
    function listUsers() returns LargeString;

    @(requires: 'owner')
    action   setUserRoles(userId : String, roles : String) returns LargeString;

    @(requires: 'owner')
    action   setUserActive(userId : String, active : Boolean) returns LargeString;

    /** Returns the new password once. */
    @(requires: 'owner')
    action   resetUserPassword(userId : String) returns LargeString;
}
