# SNEP Kenya media implementation and deployment

## What changed

The clean local checkout was fast-forwarded to main at bb67115. This Next.js App Router project contained static content, a chat API and an external Staff Login link. There was no local database, authentication provider or dashboard to extend. Staff Login still points to the separate staff site. The new /admin page uses one shared administrator username and password and a four-hour signed HttpOnly session. Give the credentials only to trusted publishers. All users of this account have the same permissions. Rotate the password and redeploy to invalidate all sessions. There is no individual audit trail or staff single sign-on.

Use /admin to create, edit, search, filter, preview, publish, unpublish and delete records. Upload up to ten photos at once for gallery, news and event entries. Each gets a numbered title and can be edited individually. Enter descriptive titles as these are used for image alternative text. Dates use Nairobi time. The latest eligible banner appears above the home hero, staff appear on About and community activities appear on Projects. /media lists gallery, news, activities and videos. Published changes appear on the next fresh page request.

Upload videos manually to the organization's YouTube channel and enable embedding. Choose Video, enter the URL and details, select a thumbnail, preview and save. A play button loads a privacy-enhanced embed only on activation. YouTube controls playback, branding and ads. Removing the record leaves YouTube untouched. URL validation checks the host, path and ID syntax. It cannot determine video availability or embedding permissions.

## Files and dependencies

Modified files

- .gitignore allows the empty example environment file.
- package.json and package-lock.json add postgres 3.4.9, the only new project dependency.
- app/page.js, app/about/page.js and app/projects/page.js render published records.
- app/components/Navbar.js and app/components/Navbar.module.css add Media and adjust the mobile breakpoint.

New files

- .env.example and vercel.json contain configuration placeholders and the cleanup schedule.
- migrations/001_media.sql adds the tables and indexes.
- lib/media/common.mjs, lib/media/cloud.js and lib/media/store.js implement validation, Cloudinary operations, reference tracking and PostgreSQL transactions.
- app/api/media/route.js and app/api/media/cleanup/route.js enforce admin and cron authentication.
- app/admin/page.js and app/admin/upload.js implement the editor and direct upload flow.
- app/media/page.js, app/media/Published.js, app/media/MediaCard.js and app/media/media.module.css implement public views, responsive photos and the player.
- tests/media.test.mjs contains automated tests. MEDIA.md is this report.

## Before deployment

1. Use an authorized PostgreSQL database, preferably an existing one with a pooled TLS connection. If none exists, provision one through your preferred provider. Keep production and preview data separate. Use a private schema on the connection search path or a database without anonymous table access. Do not expose the media tables through a public data API.
2. Run migrations/001_media.sql once in the database SQL editor or use the following command with the migration connection configured in your shell. The migration adds snep_assets for reservations, verified metadata and cleanup, snep_media for content and references, and snep_limits for rate counters. It does not drop or overwrite existing tables. The runtime database role needs SELECT, INSERT, UPDATE and DELETE on these three tables.

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/001_media.sql
```

3. In Cloudinary choose a product environment with [dynamic folders](https://cloudinary.com/documentation/folder_modes) and standard res.cloudinary.com delivery. Use a dedicated API key with signed image upload, resource read and destroy access. No unsigned preset is required. Allow automatic delivery transformations. The app uses snep/gallery, snep/events, snep/news, snep/staff, snep/banner and snep/video. Keep this namespace exclusive to the app. The database tracks references inside this website only.
4. In Vercel project settings add the following environment variables. Use separate values for previews. For local development copy .env.example to .env.local and fill it in privately. Keep existing gptchat settings for the chat API.

| Variable | Value |
| --- | --- |
| NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME | Cloudinary cloud name |
| CLOUDINARY_API_KEY | Cloudinary API key, configured on the server and sent with authorized uploads |
| CLOUDINARY_API_SECRET | Matching secret, server only |
| DATABASE_URL | PostgreSQL connection string |
| ADMIN_USERNAME | Username for /admin |
| ADMIN_PASSWORD | Unique random password of at least 16 characters |
| CRON_SECRET | A different random secret used by Vercel |

Generate each random value separately with `openssl rand -hex 32`. Use at least 32 characters for CRON_SECRET. Never add public prefixes to secrets or commit .env.local. No YouTube key is needed.

5. Deploy the reviewed local changes to Vercel after setting the variables. Keep the Next.js defaults. Verify the daily job for /api/media/cleanup scheduled at 03:00 UTC in vercel.json and check its logs. [Vercel cron authentication](https://vercel.com/docs/cron-jobs/manage-cron-jobs) uses CRON_SECRET. The dashboard can also run cleanup. If a custom content security policy exists, allow api.cloudinary.com for connections, res.cloudinary.com and blob URLs for images, and www.youtube-nocookie.com for frames.
6. Before publishing real content, test a public-safe draft photo, replace it, publish it and delete it. Check the Cloudinary console and delivery URLs. Verify an embeddable channel video with a custom thumbnail on a phone and desktop, including pause, seeking, volume and fullscreen. Confirm deletion leaves the YouTube original intact. Check the browser network panel for no YouTube iframe before activation.

## Limits and operations

Only upload images cleared for public distribution. Drafts hide website records but Cloudinary URLs remain public. The browser re-encodes photos to remove metadata, caps the long edge at 2400 pixels and hashes the result for reuse. The app accepts JPEG, PNG and WebP up to 8 MiB each. A direct upload bypasses Vercel, so the browser checks original size and the server verifies stored size and format using the Cloudinary Admin API before the database save. A modified client could send a larger original to Cloudinary. Monitor usage and Admin API quotas. There is no guarantee of zero charges.

Limits per ten-minute window are 10 login attempts per Vercel client IP, 40 upload authorizations and 300 management requests across administrators. Matching encoded files share storage. The last reference triggers a signed deletion with CDN invalidation. Cleanup retains a temporary record through the [upload signature lifetime](https://cloudinary.com/documentation/authentication_signatures) to catch late uploads. Abandoned reservations become eligible after 70 minutes. A cleanup run handles up to 20 eligible assets. Repeat manual cleanup for large backlogs. CDN invalidation may take time. Library results currently load in one query, so consider pagination for a large archive.

## Verification

- npm run build and npm run lint passed. The repository had no existing test script. Run node --test tests/media.test.mjs for the four new tests covering supported URL shapes, invalid sources, signature scope and invalid file requests.
- A disposable PostgreSQL 18 database passed migration, draft visibility, shared-reference, replacement, deletion and cleanup checks. Simulated expiry cleared eight cleanup records with zero remaining.
- Local Chromium checks passed for anonymous management and cron rejection, cross-origin rejection, login, session restoration, draft creation, publishing, search, batch uploads, interrupted upload and retry, duplicate reuse, replacement and deletion. Media fit at 375 and 1366 pixels. Keyboard activation requested the expected inline [privacy-enhanced player](https://support.google.com/youtube/answer/171780) without changing the page URL.
- Playwright and Prettier ran from a temporary tools directory. External upload, metadata, delivery, deletion and player responses were simulated. Live Cloudinary acceptance, actual YouTube streaming and Vercel deployment remain unverified. No production data was changed.
