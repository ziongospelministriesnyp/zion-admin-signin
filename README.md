# Zion Admin sign-in helper

This repository is deliberately separate from the existing `zion-exams` project. It contains only the static Google sign-in helper page. It does not contain the admin dashboard, Apps Script source, database, or member data.

## Required configuration

1. Open `index.html`.
2. Replace `PASTE_SECONDARY_ZION_ADMIN_WEB_APP_URL_HERE` with the exact URL from the SECONDARY Zion Admin Apps Script deployment. It must look like `https://script.google.com/macros/s/DEPLOYMENT_ID/exec`.
3. Do not use the primary Zion Exams URL.
4. Do not add an OAuth Client Secret. The Google Client ID in the file is a public identifier.
5. Commit the change.

## GitHub Pages

The repository includes a GitHub Actions workflow in `.github/workflows/pages.yml`. It attempts to enable and deploy GitHub Pages on pushes to `main`. Check Actions after the first commit. Expected URL:

`https://ziongospelministriesnyp.github.io/zion-admin-signin/`

If the workflow says Pages is not enabled, open Settings → Pages and select **GitHub Actions** as the build source, then rerun the workflow.

## Google OAuth caveat

Expected JavaScript origin:

`https://ziongospelministriesnyp.github.io`

Google's current OAuth policy says origins and domains should be domains you own or are authorized to use, and shared hosting subdomains can require a custom domain. GitHub Pages uses a shared `github.io` domain, so Google may refuse it for production/domain verification. Do not repeatedly create OAuth clients if Google rejects this origin. For production, use a domain you control or a different authentication approach.

## Security

- This repository is PUBLIC because GitHub Pages on GitHub Free requires a public repository.
- Never upload `Code.gs`, the full private admin dashboard, spreadsheet data, access tokens, passwords, or OAuth Client Secrets.
- The page sends a short-lived Google ID token only to the fixed secondary Zion Admin Apps Script URL configured above.
- The Apps Script backend must verify token audience and enforce role/church permissions on every protected request.
