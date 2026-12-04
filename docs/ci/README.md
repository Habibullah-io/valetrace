# GitHub Actions workflows

These files belong in `.github/workflows/`. Copies live here so they can be reviewed in the repo even if a GitHub token without the `workflow` scope cannot push to `.github/workflows/`.

- `quality.yml` — on pull requests and on pushes to `master` or `main`, run `npm ci`, `npm test`, and `npm run build`. It does not deploy and does not run D1 migrations.
- `deploy.yml` — on pushes to `master` (and on manual run), build the site and upload `dist` to the Cloudflare Pages project `verishipped` on the production branch `main`. Account ID is `cf364cc8e68270621613e16a4c17cc0f` (hu.habib.ullah). It does not run D1 migrations.

To enable auto-deploy, add both files under `.github/workflows/` and add the `CLOUDFLARE_API_TOKEN` repository secret. See the steps in the latest commit notes or ask the bot report for the token permissions.
