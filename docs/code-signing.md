# Code signing (Windows)

Unsigned installers trigger Microsoft SmartScreen. For open-source projects the cleanest free route is the **SignPath Foundation** programme (https://signpath.org/foundation).

## What you need to do (cannot be automated for you)
1. Apply at SignPath Foundation with the repository URL (MIT licence, public, builds from CI).
2. Once accepted, create the project and a *signing policy* in SignPath, then add to the GitHub repository secrets: `SIGNPATH_API_TOKEN`, and variables `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`.

## Planned pipeline
SignPath signs artifacts uploaded by GitHub Actions, so the Windows job of `release.yml` must change:
1. `electron-builder --win --publish never` (build only).
2. Upload `release/*.exe` with `actions/upload-artifact`, then call `signpath/github-action-submit-signing-request@v1` and download the signed file.
3. Re-generate `latest.yml` (its `sha512` and `size` must match the **signed** file, otherwise auto-update refuses the download) and attach both to the GitHub release.

Until step 3 is in place, keep the current unsigned publishing so auto-update keeps working. Reputation with SmartScreen also builds up with downloads, even after signing.
