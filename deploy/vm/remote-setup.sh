#!/usr/bin/env bash
# Runs ON the VM (copied there by deploy/vm/deploy.sh). Usage: bash remote-setup.sh <git-sha>
set -euo pipefail
SHA="${1:?git sha}"
DIR="$HOME/sworn"
REPO="https://github.com/RohanGlitched/sworn.git"
if [ ! -d "$DIR/.git" ]; then git clone --quiet "$REPO" "$DIR"; fi
cd "$DIR"
# The VM has 2 GB and no swap, and runs two daemons: npm ci beside a running worker has hung it
# (3 Dec 2026). A 2 GB swap file keeps a memory spike from freezing the machine, and the worker is
# stopped while its dependencies install.
if ! swapon --show 2>/dev/null | grep -q .; then
  if [ ! -f /swapfile ]; then sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null; fi
  sudo swapon /swapfile 2>/dev/null || true
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
sudo systemctl stop sworn-worker 2>/dev/null || true
git fetch --quiet origin
git checkout --quiet --force "$SHA"
npm ci --no-audit --no-fund --loglevel=error
# secrets and devnet keys arrive in /tmp/sworn-drop (scp), move them into place
DROP=/tmp/sworn-drop
if [ -f "$DROP/env" ]; then install -m 600 "$DROP/env" "$DIR/.env.local"; fi
if [ -f "$DROP/keys.tgz" ]; then mkdir -p "$HOME/.long-tail/sworn" && chmod 700 "$HOME/.long-tail" "$HOME/.long-tail/sworn" && tar -xzf "$DROP/keys.tgz" -C "$HOME/.long-tail/sworn" && chmod -R go-rwx "$HOME/.long-tail"; fi
if [ -f "$DROP/cache.tgz" ] && [ ! -f "$DIR/data/state/cache/coingecko.json" ]; then mkdir -p "$DIR/data/state" && tar -xzf "$DROP/cache.tgz" -C "$DIR/data/state"; fi
if [ -f "$DROP/token.json" ]; then mkdir -p "$DIR/data/public/demo" && install -m 644 "$DROP/token.json" "$DIR/data/public/demo/token.json"; fi
find "$DROP" -type f -delete 2>/dev/null || true
sed -e "s#__USER__#$(whoami)#g" -e "s#__DIR__#$DIR#g" "$DIR/deploy/vm/sworn-worker.service" | sudo tee /etc/systemd/system/sworn-worker.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --quiet sworn-worker
sudo systemctl restart sworn-worker
sleep 8
systemctl --no-pager --lines=0 status sworn-worker | head -5
journalctl -u sworn-worker --no-pager -n 15 -o cat
