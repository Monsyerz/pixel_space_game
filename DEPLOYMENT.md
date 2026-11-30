# Public deployment roadmap

This roadmap is for a future public deployment. The project is complete for
local v1.0.0. See the [local release handoff](LOCAL_RELEASE.md) for startup and
recovery. Public certificates, hosting, off-host backups, and external
monitoring are future deployment considerations.

## Readiness review

| Area | Current controls | Before public launch |
| --- | --- | --- |
| Authentication | Passwords are hashed with Werkzeug scrypt. Login failures return a generic message. PostgreSQL stores per-source registration and login counters. | Set up edge abuse controls and alerts for distributed attempts. Decide how support will handle account recovery before inviting players. |
| Sessions | Random opaque session tokens are hashed in the database. Sessions expire after 14 days. Login rotates the current session and logout revokes it. Cookies are host-only, HttpOnly and SameSite=Lax. | Set `COOKIE_SECURE=1` and an HTTPS `PUBLIC_ORIGIN`. Confirm cookie flags and logout from a real browser over HTTPS. |
| CSRF and browser isolation | Cookie-authenticated writes accept same-origin JSON with a custom header. Requests with a mismatched Origin or cross-site Fetch Metadata are rejected. The game document has a restrictive content security policy and cannot be embedded in a frame. | Keep the browser and API on one HTTPS origin. Preserve the Origin and Fetch Metadata headers at the proxy and leave CORS disabled for these routes. |
| Database transactions | PostgreSQL row locks serialize account changes. Hangar writes use a revision check and reward claims are idempotent. Alembic manages schema changes. | Use separate migration and runtime database roles. The runtime role needs only the connection and table permissions required by the API and the auth-state cleanup job. |
| API validation | The server checks body size, field types, ownership, prices, balances, and plausible run totals. | Treat run and imported-save claims as personal progression. Browser combat can be fabricated within plausibility limits. Require independently verifiable results before offering rankings with rewards or transferable value. |
| Rate limiting | Registration allows 10 well-formed attempts per source in 10 minutes. Format validation runs after bounded same-origin JSON request checks and before quota consumption, hashing, or database writes. Login allows 16 per source per minute. IPv6 sources are grouped by /64. Counters are atomic and shared across app replicas. | Restrict app ingress to a trusted reverse proxy and configure Waitress to trust forwarded client IPs from that proxy only. Layer edge limits on login, registration and other API writes. |
| Secrets | Credentials are supplied through deployment configuration. The app supports a database URL or a mounted PostgreSQL password file. CI creates isolated test credentials. | Store production credentials in the deployment secret store. Use different staging and production identities, TLS for database connections, and restricted database networking. |
| Deployment | The image runs as a non-root user with bounded request sizes. Docker Compose and hosted CI exercise migrations, health checks, gameplay, and restart persistence. | Run behind an HTTPS reverse proxy, keep PostgreSQL private, and test migrations and restores on staging before the first public release. |

Same-origin request design and rate limiting references are available in the
[OWASP CSRF prevention guide](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
and [OWASP authentication guide](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

## Client attribution and ingress limits

A local Docker Desktop probe showed that requests to published ports via
localhost and 127.0.0.1 reached Waitress through the same bridge peer.
Those requests share a source-based quota. The probe also confirmed that
Waitress discarded an untrusted forwarded address. Before public launch,
verify source attribution from distinct clients through the real HTTPS proxy.
Trust forwarding information only from explicitly configured proxies, and
keep edge rate limiting in place.

Malformed registrations are rejected before hashing and quota writes.
The existing same-origin JSON rules and request size limits still apply,
but they do not cap the volume of small malformed requests. Before public
launch, apply request-rate and connection limits at ingress and verify they
cover malformed traffic as well as well-formed signup attempts. The optional
HTTPS staging stack already exercises these controls locally. Rehearse
HTTPS staging and database backup restoration before publishing.

## 1. Provision staging

- Choose a public service name and a staging subdomain after approving the
  infrastructure and recurring costs. Use the application image built from an
  exact green commit and a separate PostgreSQL instance for staging.
- Put the app on loopback or a private network behind the HTTPS proxy. Proxy
  both the game and `/api/` under one origin. Set `PUBLIC_ORIGIN` to the exact
  HTTPS origin without a path and set `COOKIE_SECURE=1`.
- In a controlled network with a fixed proxy address, start Waitress with
  `--trusted-proxy=<proxy-address>` and
  `--trusted-proxy-headers="x-forwarded-for x-forwarded-proto"`. The proxy
  must overwrite forwarded headers and the app must be reachable only through
  that proxy. For managed ingress with variable proxy addresses, use its
  documented trust boundary and enforce rate limits at the edge. Confirm that
  requests are attributed to the actual client or a deliberately chosen
  shared ingress budget.
  [Waitress proxy settings](https://docs.pylonsproject.org/projects/waitress/en/stable/arguments.html)
- Run `python -m alembic upgrade head` as the migration role before opening
  traffic, then verify `python -m alembic current --check-heads` and the
  application health endpoint. Retain the request header and body limits from
  the Dockerfile if overriding the container command.

## 2. Rehearse release and recovery

- Test registration, login, logout, cookie flags, throttling, import, purchases,
  run credit retries, and browser reloads over the staging HTTPS origin. Restart
  the app and database, then confirm an account and its progress still load.
- Enable automated PostgreSQL backups and point-in-time recovery where
  available. Choose acceptable data-loss and recovery windows, restore a backup
  into a separate staging database, and verify a real account and purchase in
  that restore before launch.
  [PostgreSQL backup and point-in-time recovery](https://www.postgresql.org/docs/current/continuous-archiving.html)
- Configure health and uptime monitoring, auth-throttle and API-error metrics,
  and alerts for database capacity and failed backups. Exclude cookies,
  passwords, connection strings, and submitted save bodies from logs.
- Schedule `python -m flask --app backend.app:create_app prune-auth-state`
  daily to remove expired sessions and rate counters. Review a run-record
  retention policy independently from player progression.

## 3. Launch and operate

- Approve the hosting plan, DNS change, and exact release commit. Provision an
  independent production database with private access, managed backups,
  and isolated credentials. Apply migrations and verify health before routing
  public traffic to the app.
- Start with a small group. Monitor signup and login failures, 429s, HTTP 5xx,
  and database saturation before sharing the public URL more widely.
- Keep the last known-good image. Roll back the app image when the database
  migration remains compatible. If it does not, prefer a forward fix or restore
  to a separate database and validate it before switching traffic. Preserve the
  original database until the recovery is verified.
