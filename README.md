# LeafOakRecipe

Angular 22 recipe SPA — browse, create, and edit home-cook recipes. Built with standalone components, signals, OIDC authentication, and an HTTP API layer backed by AWS serverless (API Gateway + Lambda + DynamoDB).

## Quick start

```bash
pnpm install
pnpm start        # http://localhost:4200
pnpm test         # Vitest
pnpm build        # Production build to dist/
```

## AWS frontend deployment

The frontend infrastructure is defined in `infra/` by the CDK stack
`LeafOakRecipeFrontendStack`. The workflow below builds the Angular SPA locally and
creates or updates that stack before publishing the Angular SPA to its S3 bucket.

### Prerequisites and AWS context

Install Node.js, pnpm, the AWS CLI, and the CDK CLI. Use an authenticated AWS
profile with permission to synthesize and, when explicitly approved, deploy the
stack. Keep the Angular and CDK dependency roots isolated:

```bash
pnpm install --frozen-lockfile
pnpm --dir infra install --frozen-lockfile
aws configure --profile oakrecipe
export AWS_PROFILE=oakrecipe
export AWS_REGION=us-east-1
aws sts get-caller-identity
aws configure get region
pnpm cdk synth
```

`us-east-1` is an example region. Set `AWS_REGION` to the intended deployment
region; the CDK app does not hardcode one. CloudFront is global, while the S3
bucket is created in the selected stack region. Confirm the account and region
before any AWS-resource-creating command.

### Bootstrap and deployment gates

Bootstrap is required only if the selected account and region have not already
been bootstrapped. It creates AWS resources and requires the same explicit account
and region confirmation as deployment:

```bash
pnpm cdk bootstrap
```

`cdk synth` is non-deploying. For the first deployment, bootstrap the selected
account and region if necessary, then run:

```bash
pnpm cdk deploy LeafOakRecipeFrontendStack
```

Before running deploy, manually confirm the AWS account, region, estimated costs,
and that the frontend bucket is retained. `pnpm deploy:frontend` performs the same
idempotent create/update before it reads outputs, so it also works when the stack
does not exist yet.

### Production build and artifact checks

Build from the repository root and verify the expected browser artifact:

```bash
set -euo pipefail
pnpm exec ng build --configuration production
test -f dist/LeafOakRecipe/browser/index.html
if grep -RniE 'localhost|127\.0\.0\.1|:3000|:4200|gtea5va9ug\.execute-api\.us-east-1\.amazonaws\.com/dev' dist/LeafOakRecipe/browser; then
  echo 'Production artifact contains a local or development backend reference' >&2
  exit 1
elif [[ $? -ne 1 ]]; then
  echo 'Unable to scan the production artifact for local or development backend references' >&2
  exit 1
fi
if ! grep -RniE 'ube95u6qe6\.execute-api\.us-east-1\.amazonaws\.com/prod' dist/LeafOakRecipe/browser; then
  echo 'Production API URL is missing from the artifact' >&2
  exit 1
fi
```

Angular replaces the production environment only for the `development`
configuration. Production uses `src/environments/environment.ts`, including
`https://ube95u6qe6.execute-api.us-east-1.amazonaws.com/prod` as `apiUrl`.
The checks above fail closed if the browser artifact is missing, contains a
local/development backend URL, or omits the production API URL.

Do not replace the production URL with a development URL when this check fails;
investigate the build configuration. For reproducible release evidence, create a
checksum manifest outside the repository before upload:

```bash
find dist/LeafOakRecipe/browser -type f -print0 | sort -z | xargs -0 sha256sum > /tmp/leaf-oak-recipe-browser.sha256
```

The manifest is evidence only and is not uploaded as an application asset unless
that is intentionally part of the product.

### Deployment, Output Lookup, And Upload

The complete build, infrastructure deployment, output lookup, upload, and targeted
CloudFront invalidation flow can be run with:

```bash
pnpm deploy:frontend
```

The command requires AWS CLI credentials and a configured region, validates the
production artifact, synthesizes and creates/updates `LeafOakRecipeFrontendStack`,
reads its CloudFormation outputs, asks you to confirm the dedicated bucket,
uploads assets before `index.html`, removes stale S3 files, and invalidates
CloudFront. Set `STACK_NAME` if the stack uses a different name. Use
`CONFIRM_BUCKET=yes` for a non-interactive release after verifying the bucket.

After an authorized deployment, retrieve generated resource names from
CloudFormation rather than hardcoding them:

```bash
STACK_NAME=LeafOakRecipeFrontendStack
BUCKET_NAME="$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text)"
DISTRIBUTION_ID="$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue" --output text)"
CLOUDFRONT_URL="$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='CloudFrontUrl'].OutputValue" --output text)"
STACK_REGION="$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --query "Stacks[0].Outputs[?OutputKey=='Region'].OutputValue" --output text)"
printf 'CloudFront URL: %s\n' "$CLOUDFRONT_URL"
printf 'S3 region: %s\n' "$STACK_REGION"
```

The stack also outputs `Region`. Deliberately verify that `BUCKET_NAME` is the
intended dedicated retained frontend bucket before running the upload. The
upload shell must fail fast and require an affirmative confirmation:

```bash
set -euo pipefail

if [[ -z "${BUCKET_NAME:-}" ]]; then
  echo 'BUCKET_NAME is empty; refusing to upload' >&2
  exit 1
fi
read -r -p "Confirm ${BUCKET_NAME} is the intended dedicated retained frontend bucket (type 'yes'): " BUCKET_CONFIRMATION
if [[ "$BUCKET_CONFIRMATION" != 'yes' ]]; then
  echo 'Bucket confirmation was not affirmative; refusing to upload' >&2
  exit 1
fi

aws s3 sync dist/LeafOakRecipe/browser "s3://${BUCKET_NAME}" \
  --exclude 'index.html' \
  --cache-control 'public,max-age=3600'
aws s3 cp dist/LeafOakRecipe/browser "s3://${BUCKET_NAME}" \
  --recursive \
  --exclude '*' \
  --include '*.js' \
  --include '*.css' \
  --exclude 'assets/*' \
  --cache-control 'public,max-age=31536000,immutable'
aws s3 cp dist/LeafOakRecipe/browser/index.html "s3://${BUCKET_NAME}/index.html" \
  --cache-control 'no-cache,max-age=0,must-revalidate' \
  --content-type 'text/html'
aws s3 sync dist/LeafOakRecipe/browser "s3://${BUCKET_NAME}" \
  --delete \
  --exclude 'index.html' \
  --cache-control 'public,max-age=3600'
```

Because `set -euo pipefail` is enabled before the upload commands, a failed
sync or copy stops the release sequence and prevents later upload commands from
running.

The release first publishes every non-index file before the shell changes, so clients
holding an older hashed shell do not lose their chunks during a release. It then
reconciles the bucket with `--delete` after publishing the new shell, removing files
that no longer exist in the local build. The second command gives generated
root-level JavaScript and CSS one-year immutable caching because production filenames are content-hashed;
it explicitly excludes `assets/*` so asset files cannot inherit that override.
Assets, fonts, images, JSON, and the favicon retain the one-hour default. The
final command publishes and revalidates `index.html`. AWS CLI infers content
types for the other file classes; after CloudFront propagation, verify that no
real asset is served as `text/html` or `application/octet-stream`.

The `--delete` operation is intentionally limited to this dedicated frontend
bucket. Do not point `STACK_NAME` or the upload commands at a bucket containing
unrelated objects.

### Invalidation, Cognito, and teardown

Use the retrieved distribution ID for the targeted invalidation:

```bash
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths '/' '/index.html' '/assets/*' '/favicon.ico'
```

The public URL is `CLOUDFRONT_URL`, the default `cloudfront.net` hostname. Initial
distribution deployment and DNS propagation can take time. The targeted purge
avoids purging hashed JS/CSS; use `--paths '/*'` only with deliberate full-purge
approval.

Production `environment.ts` uses `window.location.origin`. Register the exact
no-trailing-slash value of `CLOUDFRONT_URL` as both the callback URI and sign-out
URI in the production Cognito app client. `authReturnPath` restores `/recipes`,
`/recipes/new`, `/recipes/<id>`, and `/signup` after the OIDC return to that one
origin. Do not add wildcard or per-route callback URLs, and do not put Cognito
changes in this frontend stack.

Safe teardown removes the distribution and its policy while the retained S3
bucket and its files remain:

```bash
pnpm --dir infra exec cdk destroy LeafOakRecipeFrontendStack
```

Require explicit confirmation. If the retained bucket and its files are truly no
longer needed, use a separate, reviewed manual bucket-deletion procedure. Never
add `autoDeleteObjects` or an automatic emptying custom resource.

### CI verification

CI must use the included `infra/pnpm-lock.yaml`, fail on any non-zero exit code,
and run only these offline verification commands:

```bash
pnpm install --frozen-lockfile
pnpm --dir infra install --frozen-lockfile
pnpm --dir infra exec tsc --noEmit
pnpm --dir infra test
pnpm --dir infra exec cdk synth
pnpm exec ng test --watch=false
pnpm exec ng build --configuration production
git diff --exit-code -- pnpm-lock.yaml infra/pnpm-lock.yaml
```

CI must never run `cdk bootstrap`, `cdk deploy`, `cdk destroy`, browser/watch
mode, or live AWS calls.

## Architecture

The frontend is an Angular 22 standalone SPA with an injectable API layer. Authentication uses **`angular-auth-oidc-client`** with Cognito Hosted UI (OIDC). The backend is a serverless REST API on AWS.

```
src/app/
├── core/                       Domain models + API ports + auth
│   ├── models/                 Recipe, Ingredient, User
│   ├── api/                    RecipeApi + UserApi tokens, HTTP implementations
│   └── auth/                   AuthService (OIDC wrapper), interceptors
├── layout/header/              App chrome (sticky nav with auth controls)
├── shared/ui/                  RecipeCard, AuthControls, SaveIndicator, UserBadge
├── features/recipes/           Lazy pages: list, detail, new recipe
├── features/auth/              Signup page
└── app.ts, app.config.ts, app.routes.ts
```

Key technical choices:

- **Signals + `resource()`** for most async state — the recipe list intentionally retains guarded imperative `loadPage()` cursor pagination; loading, error, empty, and success remain first-class states
- **`angular-auth-oidc-client`** — OIDC/OAuth2 with Cognito, token refresh, silent renew
- **`RECIPE_API` / `USER_API` injection tokens** — API layer wired through providers
- **Lazy `loadComponent`** routes — list, detail, new recipe, and signup are separate chunks
- **Tailwind v4 CSS-first** — design tokens in `styles.css`, utilities in templates, no per-component CSS
- **Vitest** via `@angular/build:unit-test`
- **AWS serverless backend** — API Gateway + Lambda (Node.js 22, ARM64) + DynamoDB (single-table)

## Documentation

| Document                                       | What                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------- |
| [`AGENTS.md`](AGENTS.md)                       | Commands, conventions, generation rules for developers and AI agents |
| [`doc/architecture.md`](doc/architecture.md)   | Component tree, data flow, dependency graph                          |
| [`doc/api-reference.md`](doc/api-reference.md) | Full API reference — endpoints, auth, CORS, error handling           |
| [`doc/features/`](doc/features/)               | Technical deep-dives per feature                                     |
| [`doc/changes/`](doc/changes/)                 | Session change logs (chronological)                                  |

## Stack

Angular 22 · TypeScript 6.0 · Tailwind CSS v4 · Vitest · pnpm · angular-auth-oidc-client

## Status

- ✅ OIDC authentication with Cognito Hosted UI
- ✅ Recipe CRUD (list, detail, create, edit with auto-save)
- ✅ User signup
- 🔄 User profile detection from Cognito — in progress
