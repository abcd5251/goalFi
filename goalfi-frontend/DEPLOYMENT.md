# Production and test hostnames

Pushes to `main` deploy the Vite frontend to `app.goalfi.io` through
`.github/workflows/deploy.yml`. The same release is also served from
`test.app.goalfi.io`.

`nginx.conf` in this repo is **not** the file that serves production. It is baked into the
container image by `Dockerfile:20` only. The live EC2 host runs a hand-written vhost under
`/etc/nginx/` that is not in version control — proven by the fact that a live response returns
two conflicting `Cache-Control` headers for `/assets/*`, while `nginx.conf` emits a single
combined value. Anything you change in `nginx.conf` therefore has **zero** effect on
`app.goalfi.io` until an operator copies it onto the box by hand.

## Compression on the live vhost — APPLIED 2026-08-28

Done. Recorded here because the vhost is not in version control, so a host rebuild loses it.

Before: the main JS chunk went out **completely uncompressed** at 1,678,538 B. After: 485,950 B
(gzip), CSS 133,655 B -> 22,680 B, `vendor-crypto` 657,663 B -> 167,819 B — roughly **1.8 MB less
on first load**. `gzip on` was already set in `/etc/nginx/nginx.conf`, but `gzip_types` was
commented out there, so nginx fell back to its default of `text/html` alone and skipped every
`.js` and `.css`.

The block below now sits in the `server { … }` that owns
`server_name app.goalfi.io test.app.goalfi.io;`:

```nginx
gzip on;
gzip_vary on;
gzip_comp_level 6;
gzip_min_length 1024;
gzip_proxied any;
gzip_types
  application/javascript
  text/javascript
  text/css
  application/json
  application/manifest+json
  image/svg+xml
  text/plain;

# Serve the level-9 .gz files the Vite build already emits instead of
# compressing on every request.
gzip_static on;
```

### Three things that bite here

- **Edit `sites-enabled/app.goalfi.io`, not `sites-available/`.** On this host
  `sites-enabled/app.goalfi.io` is a *regular file*, not the usual symlink, and the two copies
  have already diverged (only the enabled one has `include snippets/goalfi-monitoring.conf`).
  Editing `sites-available` passes `nginx -t` and reloads cleanly while changing nothing — the
  failure mode is completely silent.
- **Never write a backup into `sites-enabled/`.** nginx globs that directory, so
  `app.goalfi.io.bak-…` is loaded as a second server block and the reload dies with
  `duplicate listen options for [::]:443`. Keep backups in `/etc/nginx/backups/`.
- nginx's default `gzip_types` is `text/html` **alone**. `gzip on;` by itself silently skips
  every `.js` and `.css` asset. The explicit `gzip_types` list above is what makes it work.

### Still available: brotli (~120 KB more)

Stock nginx does not ship `ngx_brotli`, so `brotli_static on;` without it makes nginx refuse to
start. The build already emits `.br` files (quality 11) next to the `.gz` ones — for the main
chunk that is 364,404 B vs gzip's 485,950 B. To serve them:

```bash
sudo apt-get install -y libnginx-mod-brotli   # provides ngx_http_brotli_static_module
# then add `brotli_static on;` beside `gzip_static on;`
sudo nginx -t && sudo systemctl reload nginx
```

Verify from a workstation — the response MUST carry `content-encoding`:

```bash
curl -sI -H 'Accept-Encoding: br, gzip' https://test.app.goalfi.io/assets/index-<hash>.js \
  | grep -i -e content-encoding -e content-length
```

No `content-encoding` line means the directives did not land in the vhost that actually
matched. While you are in that file, also reconcile the duplicate `Cache-Control` headers on
`/assets/*` against `nginx.conf`.

> Until the live vhost is brought into version control, treat `nginx.conf` as a reference
> copy: every change to it needs a matching hand edit on the box.

## GitHub organization repository setup

Create these Actions repository secrets:

- `EC2_SSH_PRIVATE_KEY`: the complete contents of `~/.ssh/goalfi_new.pem`,
  including the BEGIN and END lines.
- `VITE_RPC_URL`: the `goalfi-frontend` Alchemy app URL. The deploy fails
  without it — see below for why it has to live here.

### Why the RPC URL is a build-time secret, not a VPS setting

It cannot be configured on the box. Vite inlines `import.meta.env.VITE_*` into
the JavaScript at build time, so the endpoint ends up as a literal string in
`dist/assets/*.js`; nginx only serves those files and there is no process on
the VPS reading an environment at request time. Setting `VITE_RPC_URL` in a
shell profile or systemd unit on `3.72.72.2` has no effect whatsoever. It must
be set wherever the build runs — Actions for a deploy, `.env` for local dev.

A consequence worth stating plainly: the value is public. Anyone can read it
out of the shipped bundle with devtools. It is a secret only to keep it out of
git. What actually limits abuse is the Alchemy app's **Domain allowlist**
(`app.goalfi.io`, `test.app.goalfi.io`), so that must stay populated, and the
key must stay frontend-only — the services on the VPS hold their own Alchemy
keys, and sharing one would put their quota behind a publicly readable URL.
Allowlist edits take several minutes to propagate and flap between Alchemy's
edges while they do, which is why the deploy's probe retries rather than
failing on the first refusal.

The workflow refuses to ship a release that cannot reach a dedicated node: it
requires the secret, rejects a public endpoint as the primary, probes the
endpoint with `eth_call` (not `eth_chainId` — a provider with a dead state
backend keeps answering the cheap methods off a cache layer while every
contract read fails), and asserts the host actually landed in `dist/assets`.
If the secret is missing the deploy stops before uploading, so production
keeps serving the previous release rather than silently dropping onto the
rate-limited public nodes that `src/config/rpc.ts` keeps only as a fallback.

The workflow connects to `ubuntu@3.72.72.2`. Its SSH host key is pinned in the
workflow, and releases are atomically activated under `/var/www/goalfi`.

If the organization restricts Actions, allow these official actions:

- `actions/checkout@v4`
- `oven-sh/setup-bun@v2`

## DNS and HTTPS

At the DNS provider, replace the existing `app.goalfi.io` Vercel record with:

```text
Type: A
Name: app
Value: 3.72.72.2
```

Add the test hostname as well:

```text
Type: A
Name: test.app
Value: 3.72.72.2
```

Remove any conflicting CNAME, A, or AAAA records for either hostname. After
both names resolve to the EC2 address, configure the Nginx virtual host with
`server_name app.goalfi.io test.app.goalfi.io;` (this is the hand-maintained file described
above — apply the compression block there) and issue one certificate that covers both names:

```bash
sudo certbot --nginx --cert-name app.goalfi.io \
  -d app.goalfi.io \
  -d test.app.goalfi.io \
  --redirect
```

Certbot's system timer handles subsequent renewal.
