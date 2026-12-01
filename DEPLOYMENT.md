# ZELVO deployment layout and prerequisites

## Source of truth

Deploy the ordinary application files at the repository root: `package.json`,
`package-lock.json`, `next.config.ts`, `src/`, and `supabase/`. No ZIP extraction
or nested application directory is required. The original ZIP has been removed
from the working tree; the copy in Git history is outdated and lacks hardening.

Select Node.js 22 (also declared in `.nvmrc` and `package.json`). Install with
`npm ci`, not an unlocked `npm install`. The root lockfile belongs to the app;
`tests/database/package-lock.json` belongs to the isolated database test project.

## Vercel project settings

These are instructions only; no project is created or deployed automatically.

1. Import `ujjwalmaurya890-ops/Zelvo`, using the branch/revision containing the
   unpacked source and security migrations.
2. Use the **repository root** as Root Directory, not `zelvo/` or an archive.
3. Choose the Next.js framework preset, Node.js **22.x**, install command
   `npm ci`, and build command `npm run build`. Keep the framework's default
   output settings. `vercel.json` declares Next.js and the `bom1` region.
4. Configure the variables from `.env.example` for the features you enable.
   Keep Preview and Production credentials separate. Browser `NEXT_PUBLIC_*`
   values are embedded at build time; rebuild when they change. Never put a
   service-role key or any other secret in a `NEXT_PUBLIC_*` variable.
5. Apply all ten SQL migrations in filename order and seed a **fresh** PostGIS
   Supabase database. For existing databases, apply only pending migrations;
   follow the [hardening rollout and staging checks](tests/database/README.md).
   Apply 0010 (after 0009) before switching to capture-aware payment routes and
   retire old route instances; see the [payment cutover and capture checks](tests/payments/README.md).
   The Next.js build does **not** migrate or seed a database.
6. Configure Supabase auth redirect URLs for the deployed domain and
   `/auth/callback`. Use only intended preview origins, not unrestricted URLs.
7. Configure the Razorpay webhook at
   `https://<your-domain>/api/payments/webhook` with its signing secret. Test
   payment, failure and refund handling in staging before using live credentials.
8. Restrict the Google Maps browser key to intended HTTP referrers and the server
   key to the required APIs. Evaluate server-IP restrictions against the hosting
   plan's actual egress configuration rather than assuming a stable server IP.
9. Configure distributed rate limiting using Upstash REST or `REDIS_URL`.
   In-memory fallback is not a reliable distributed limit on serverless hosts.

## Verification and known blockers

Before deployment, run from the root:

```sh
npm run test:repository
npm ci --prefix tests/database
npm test --prefix tests/database
```

These validate checkout structure, lockfile consistency and database security
behavior; they do not prove production readiness. The application lint/unit/E2E
configuration still needs repair (review issue 14), and the remaining payment,
inventory and privacy findings are not resolved by a source-layout cleanup.
Treat the [production checklist](PRODUCTION_CHECKLIST.md) as required work, not
as a record of completed verification. Validate `npm run build` and complete
staging purchase flows before a production deployment.

## Other hosts

There is **no** `netlify.toml` or tested Netlify adapter configuration in this
repository. Do not assume Netlify deployment support from the original archive's
documentation. Any additional host needs its own Next.js compatibility,
environment, routing, serverless and staging verification.
