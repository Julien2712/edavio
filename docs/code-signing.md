# Code signing (Windows)

Unsigned installers trigger Microsoft SmartScreen. For open-source projects the cleanest free route is the **SignPath Foundation** programme (https://signpath.org/foundation).

## What you need to do (cannot be automated for you)
1. Apply at SignPath Foundation with the repository URL (MIT licence, public, builds from CI).
2. Once accepted, create the project and a *signing policy* in SignPath, then add to the GitHub repository secrets: `SIGNPATH_API_TOKEN`, and variables `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`.

## Pipeline (already in `.github/workflows/release.yml`)
The workflow stays **unsigned and unchanged** until the repository variable `SIGNPATH_ORGANIZATION_ID` exists. Once it is set (with the token secret and the two slug variables above), the Windows job:
1. builds the installer with `--publish never`;
2. uploads it, then calls `signpath/github-action-submit-signing-request@v1` and waits for the signed file;
3. runs `scripts/finalize-signed.mjs`, which rewrites `latest.yml` with the **signed** file's `sha512` and size (otherwise auto-update would reject the download) and drops the block-map reference (full download instead of differential);
4. uploads the signed installer and `latest.yml` to the (draft) GitHub release created by the other platforms.

This path could not be exercised without a SignPath account: on the first tagged release after enabling it, check the Actions log and the release assets. SmartScreen reputation also builds up with downloads, even after signing.
