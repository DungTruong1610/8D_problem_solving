/**
 * Who is calling, and which AI they may use. CAP loads this through
 * `cds.requires.auth.impl`; every service then checks the roles set here.
 *
 *   Authorization: Bearer <session token>    a registered or Google account
 *   Authorization: Basic  <role>:demo        a shared trial account, always on the mock
 *
 * Anything else is anonymous, which only AuthService accepts.
 */

import cds from '@sap/cds';
import type { NextFunction, Request, Response } from 'express';
import { mockAiAccess, runWithAiAccess } from './src/core/ai/access';
import { accountForToken, aiAccessFor, publicId, rolesFor, type Account } from './src/domain/accounts/accountStore';

const TRIAL_ROLES: Record<string, string[]> = {
    reporter: ['Reporter'],
    engineer: ['Engineer'],
    quality: ['Quality'],
    manager: ['Manager'],
    // For the test scripts on a throwaway database; never on a public server.
    admin: ['admin', 'Admin', 'Reporter', 'Engineer', 'Quality', 'Manager'],
};

/** Trial accounts of this server. DEMO_ACCOUNTS=false closes them; the admin one needs DEMO_ADMIN=true. */
export function trialAccounts(): string[] {
    if (process.env.DEMO_ACCOUNTS === 'false') return [];
    return Object.keys(TRIAL_ROLES).filter((id) => id !== 'admin' || process.env.DEMO_ADMIN === 'true');
}

/** What handlers find on `req.user`, next to CAP's own fields. */
export interface SignedIn {
    account?: Account;
    token?: string;
    trial?: boolean;
}

function signIn(user: { id: string; roles: string[] } & SignedIn): void {
    const { id, roles, ...rest } = user;
    cds.context!.user = Object.assign(new cds.User({ id, roles } as never), rest);
}

export default async function auth(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const [, scheme, value] = /^(Bearer|Basic)\s+(\S+)$/i.exec(String(req.headers.authorization ?? '')) ?? [];
    try {
        if (scheme?.toLowerCase() === 'bearer') {
            const account = await accountForToken(value);
            if (account) {
                signIn({ id: publicId(account), roles: rolesFor(account), account, token: value });
                return runWithAiAccess(() => aiAccessFor(account), next);
            }
        } else if (scheme) {
            const [id, password] = Buffer.from(value, 'base64').toString('utf8').split(':');
            if (password === 'demo' && trialAccounts().includes(id)) signIn({ id, roles: TRIAL_ROLES[id], trial: true });
        }
    } catch (error) {
        return next(error);
    }
    return runWithAiAccess(async () => mockAiAccess(), next);
}
