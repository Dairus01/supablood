#!/bin/sh
# Installs the latest Supablood release for this machine into the current folder.
set -eu
REPO="Dairus01/supablood"
os=$(uname -s)
arch=$(uname -m)
case "$os-$arch" in
  Linux-x86_64)  asset="supablood-linux-x86_64" ;;
  Linux-aarch64|Linux-arm64) asset="supablood-linux-arm64" ;;
  Darwin-arm64)  asset="supablood-macos-arm64" ;;
  *) echo "Sorry, no Supablood build for $os $arch yet." >&2; exit 1 ;;
esac
url="https://github.com/$REPO/releases/latest/download/$asset"
echo "Downloading $url"
curl -fsSL "$url" -o supablood
chmod +x supablood
echo "Done. Run ./supablood"
