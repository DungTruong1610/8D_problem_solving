namespace cnma.accounts;

/**
 * Accounts of people who registered or signed in with Google. No service exposes
 * these tables; AuthService returns only what each person may see.
 *
 * A database that already holds data gets them at start-up
 * (srv/src/domain/accounts/schema.ts keeps the same definitions).
 */
@assert.unique: { email: [email] }
entity Users {
    key ID           : UUID;
        email        : String(254) not null;
        displayName  : String(60) not null;
        /** Empty for an account that only signs in with Google. */
        passwordHash : String(200);
        /** Google's permanent account number. Set = the address is verified. */
        googleSub    : String(64);
        /** Comma separated: Reporter, Engineer, Quality, Manager. The owner's role is not stored. */
        roles        : String(80) not null;
        active       : Boolean not null;
        createdAt    : Timestamp not null;
        lastLoginAt  : Timestamp;
}

entity Sessions {
        /** SHA-256 of the token; the token itself is only in the browser. */
    key tokenHash : String(64);
        userID    : UUID not null;
        /** Signed in through Google or ADMIN_PASSWORD, so an owner address may act as the owner. */
        proven    : Boolean not null;
        expiresAt : Timestamp not null;
}

entity ApiKeys {
    key ID        : UUID;
        userID    : UUID not null;
        provider  : String(20) not null;
        model     : String(120) not null;
        baseUrl   : String(300);
        /** AES-256-GCM; see srv/src/domain/accounts/secretBox.ts. */
        secret    : String(1000) not null;
        last4     : String(4) not null;
        active    : Boolean not null;
        createdAt : Timestamp not null;
}
