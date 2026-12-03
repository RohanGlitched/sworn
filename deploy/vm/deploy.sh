#!/usr/bin/env bash
# Deploy Sworn's worker to the VM. Runs on the laptop (Git Bash). Never pipes into ssh stdin:
# files go up with gcloud compute scp, then one ssh --command runs remote-setup.sh.
#   bash deploy/vm/deploy.sh            # deploys the committed, pushed HEAD
set -euo pipefail
APP="$(cd "$(dirname "$0")/../.." && pwd)"
VM=longtail-workers; ZONE=us-central1-a; PROJECT=project-5523359e-5941-4df4-998
G=(--zone "$ZONE" --project "$PROJECT" --strict-host-key-checking=no)
SHA="$(git -C "$APP" rev-parse HEAD)"
git -C "$APP" fetch --quiet origin
git -C "$APP" branch -r --contains "$SHA" | grep -q . || { echo "HEAD $SHA is not pushed; push first"; exit 1; }
DROP="$(mktemp -d)"
trap 'find "$DROP" -type f -delete; rmdir "$DROP"' EXIT
# env for the VM: names this worker needs, values from the app's .env.local, plus VM settings
KEYS='^(COINGECKO_API_KEY|COINGECKO_BASE|COINGECKO_PLAN|SOLANA_RPC_URL|NOTARY_CLUSTER|NOTARY_RPC_URL|NOTARY_ENABLED|VERTEX_LOCATION|GEMINI_MODEL|GCP_PROJECT_ID|GCS_BUCKET|SITE_URL|CG_MONTHLY_SHARE)='
grep -E "$KEYS" "$APP/.env.local" > "$DROP/env" || true
{
  echo "STORE_DRIVER=gcs"
  echo "NOTARY_ENABLED=1"
  echo "CG_CACHE_MIN_TTL_MS=${CG_CACHE_MIN_TTL_MS:-43200000}"
  echo "SWORN_HOST_LABEL=$VM"
  grep -q '^SITE_URL=' "$DROP/env" || echo "SITE_URL=https://sworn-three.vercel.app"
  grep -q '^GCS_BUCKET=' "$DROP/env" || echo "GCS_BUCKET=sworn-register-1948"
} >> "$DROP/env"
# devnet-only keys (notary + demonstration wallets); never mainnet
tar -czf "$DROP/keys.tgz" -C "$HOME/.long-tail/sworn" notary-devnet.json demo
[ -f "$APP/data/state/cache/coingecko.json" ] && tar -czf "$DROP/cache.tgz" -C "$APP/data/state" cache
cp "$APP/data/public/demo/token.json" "$DROP/token.json"
sed 's/$//' "$APP/deploy/vm/remote-setup.sh" > "$DROP/remote-setup.sh"
gcloud compute ssh "$VM" "${G[@]}" --command "mkdir -p /tmp/sworn-drop && chmod 700 /tmp/sworn-drop"
gcloud compute scp "${G[@]}" "$DROP/env" "$DROP/keys.tgz" "$DROP/token.json" "$DROP/remote-setup.sh" $( [ -f "$DROP/cache.tgz" ] && echo "$DROP/cache.tgz" ) "$VM:/tmp/sworn-drop/"
gcloud compute ssh "$VM" "${G[@]}" --command "bash /tmp/sworn-drop/remote-setup.sh $SHA"
echo "deployed $SHA to $VM"
