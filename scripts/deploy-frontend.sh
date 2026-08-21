#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STACK_NAME="${STACK_NAME:-LeafOakRecipeFrontendStack}"
BUILD_DIR="$ROOT_DIR/dist/LeafOakRecipe/browser"

die() {
  printf 'Frontend deployment failed: %s\n' "$*" >&2
  exit 1
}

command -v aws >/dev/null 2>&1 || die 'AWS CLI is required.'
command -v pnpm >/dev/null 2>&1 || die 'pnpm is required.'
[[ -d "$ROOT_DIR/infra" ]] || die "CDK project not found at $ROOT_DIR/infra."

CALLER_ACCOUNT="$(aws sts get-caller-identity --query Account --output text 2>/dev/null)" || \
  die 'AWS credentials are missing, expired, or not authorized for sts:GetCallerIdentity.'
[[ "$CALLER_ACCOUNT" =~ ^[0-9]{12}$ ]] || \
  die 'AWS identity validation returned an invalid account ID.'

CONFIGURED_REGION="$(aws configure get region 2>/dev/null || true)"
DEPLOY_REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-$CONFIGURED_REGION}}"
[[ -n "$DEPLOY_REGION" && "$DEPLOY_REGION" != 'None' ]] || \
  die 'AWS region is missing. Set AWS_REGION or run aws configure set region <region>.'

export AWS_REGION="$DEPLOY_REGION"
export AWS_DEFAULT_REGION="$DEPLOY_REGION"
export CDK_DEFAULT_ACCOUNT="$CALLER_ACCOUNT"
export CDK_DEFAULT_REGION="$DEPLOY_REGION"

if ! pnpm --dir "$ROOT_DIR/infra" exec cdk --version >/dev/null 2>&1; then
  die 'AWS CDK is unavailable. Run pnpm --dir infra install --frozen-lockfile.'
fi

printf 'Building the production frontend...\n'
pnpm --dir "$ROOT_DIR" exec ng build --configuration production || \
  die 'Angular production build failed.'
[[ -d "$BUILD_DIR" ]] || die "Compiled frontend directory not found: $BUILD_DIR"
[[ -s "$BUILD_DIR/index.html" ]] || die "Compiled frontend entrypoint not found: $BUILD_DIR/index.html"

if grep -RniE 'localhost|127\.0\.0\.1|:3000|:4200|gtea5va9ug\.execute-api\.us-east-1\.amazonaws\.com/dev' "$BUILD_DIR" >/dev/null 2>&1; then
  printf 'The production artifact contains a local or development backend reference.\n' >&2
  exit 1
elif [[ $? -ne 1 ]]; then
  printf 'Unable to scan the production artifact for local or development backend references.\n' >&2
  exit 1
fi

if ! grep -Rni 'ube95u6qe6\.execute-api\.us-east-1\.amazonaws\.com/prod' "$BUILD_DIR" >/dev/null 2>&1; then
  printf 'The production backend URL is missing from the artifact.\n' >&2
  exit 1
fi

printf 'Synthesizing %s...\n' "$STACK_NAME"
pnpm --dir "$ROOT_DIR" cdk synth "$STACK_NAME" || \
  die "CDK synthesis failed for $STACK_NAME. Check the CDK bootstrap and AWS context."

printf 'Creating or updating %s...\n' "$STACK_NAME"
pnpm --dir "$ROOT_DIR" cdk deploy "$STACK_NAME" --require-approval never || \
  die "CDK deployment failed for $STACK_NAME. If the account/region is not bootstrapped, run: pnpm cdk bootstrap"

get_stack_output() {
  local output_key="$1"
  local output_value

  output_value="$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$output_key'].OutputValue | [0]" \
    --output text 2>/dev/null)" || \
    die "Unable to read CloudFormation stack $STACK_NAME or its outputs."

  [[ -n "$output_value" && "$output_value" != 'None' ]] || \
    die "CloudFormation output $output_key is missing from $STACK_NAME."
  printf '%s' "$output_value"
}

BUCKET_NAME="$(get_stack_output BucketName)"
DISTRIBUTION_ID="$(get_stack_output DistributionId)"
CLOUDFRONT_URL="$(get_stack_output CloudFrontUrl)"
STACK_REGION="$(get_stack_output Region)"
[[ "$STACK_REGION" == "$DEPLOY_REGION" ]] || \
  die "Stack region output ($STACK_REGION) does not match the active AWS region ($DEPLOY_REGION)."

if [[ "${CONFIRM_BUCKET:-}" != 'yes' ]]; then
  read -r -p "Confirm ${BUCKET_NAME} is the dedicated frontend bucket (type 'yes'): " confirmation
  if [[ "$confirmation" != 'yes' ]]; then
    printf 'Bucket confirmation was not affirmative; refusing to upload.\n' >&2
    exit 1
  fi
fi

printf 'Uploading production assets to s3://%s...\n' "$BUCKET_NAME"
# Publish assets before index.html so an existing shell does not lose its chunks.
aws s3 sync "$BUILD_DIR" "s3://$BUCKET_NAME" \
  --exclude 'index.html' \
  --cache-control 'public,max-age=3600' || \
  die "Unable to upload compiled frontend assets to s3://$BUCKET_NAME."
aws s3 cp "$BUILD_DIR" "s3://$BUCKET_NAME" \
  --recursive \
  --exclude '*' \
  --include '*.js' \
  --include '*.css' \
  --exclude 'assets/*' \
  --cache-control 'public,max-age=31536000,immutable' || \
  die "Unable to apply cache metadata to JavaScript and CSS assets in s3://$BUCKET_NAME."
aws s3 cp "$BUILD_DIR/index.html" "s3://$BUCKET_NAME/index.html" \
  --cache-control 'no-cache,max-age=0,must-revalidate' \
  --content-type 'text/html' || \
  die "Unable to publish $BUILD_DIR/index.html to s3://$BUCKET_NAME."

# Reconcile after the new shell is available so obsolete files are removed without
# leaving a newly published shell pointing at assets that were never uploaded.
aws s3 sync "$BUILD_DIR" "s3://$BUCKET_NAME" \
  --delete \
  --exclude 'index.html' \
  --cache-control 'public,max-age=3600' || \
  die "Unable to remove obsolete frontend files from s3://$BUCKET_NAME."

printf 'Invalidating CloudFront distribution %s...\n' "$DISTRIBUTION_ID"
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths '/' '/index.html' '/assets/*' '/favicon.ico' || \
  die "Unable to invalidate CloudFront distribution $DISTRIBUTION_ID."

printf 'Frontend published at %s\n' "$CLOUDFRONT_URL"
