/**
 * Adds the account tables to a SQLite file that already holds data. `cds deploy`
 * would rebuild every table and lose it. The definitions are those CAP generates
 * from db/schema/accounts.cds; a test compares the two.
 */

import cds from '@sap/cds';

export const ACCOUNT_TABLES = [
    `CREATE TABLE cnma_accounts_Users (
  ID NVARCHAR(36) NOT NULL,
  email NVARCHAR(254) NOT NULL,
  displayName NVARCHAR(60) NOT NULL,
  passwordHash NVARCHAR(200),
  googleSub NVARCHAR(64),
  roles NVARCHAR(80) NOT NULL,
  active BOOLEAN NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  lastLoginAt TIMESTAMP_TEXT,
  PRIMARY KEY(ID),
  CONSTRAINT cnma_accounts_Users_email UNIQUE (email)
)`,
    `CREATE TABLE cnma_accounts_Sessions (
  tokenHash NVARCHAR(64) NOT NULL,
  userID NVARCHAR(36) NOT NULL,
  proven BOOLEAN NOT NULL,
  expiresAt TIMESTAMP_TEXT NOT NULL,
  PRIMARY KEY(tokenHash)
)`,
    `CREATE TABLE cnma_accounts_ApiKeys (
  ID NVARCHAR(36) NOT NULL,
  userID NVARCHAR(36) NOT NULL,
  provider NVARCHAR(20) NOT NULL,
  model NVARCHAR(120) NOT NULL,
  baseUrl NVARCHAR(300),
  secret NVARCHAR(1000) NOT NULL,
  last4 NVARCHAR(4) NOT NULL,
  active BOOLEAN NOT NULL,
  createdAt TIMESTAMP_TEXT NOT NULL,
  PRIMARY KEY(ID)
)`,
];

export async function ensureAccountTables(): Promise<void> {
    if (cds.env.requires?.db?.kind !== 'sqlite') return;
    const db: any = await cds.connect.to('db');
    for (const ddl of ACCOUNT_TABLES) await db.run(ddl.replace('CREATE TABLE', 'CREATE TABLE IF NOT EXISTS'));
}
