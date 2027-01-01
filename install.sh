#!/bin/sh
# Installs the latest Supablood release for this machine into the current folder.
#   curl -fsSL https://raw.githubusercontent.com/Dairus01/supablood/main/install.sh | sh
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
base="https://github.com/$REPO/releases/latest/download"
echo "Downloading $base/$asset"
curl -fsSL "$base/$asset" -o supablood.download
curl -fsSL "$base/SHA256SUMS" -o supablood.sums
want=$(grep " $asset\$" supablood.sums | cut -d' ' -f1)
if command -v sha256sum >/dev/null 2>&1; then
  got=$(sha256sum supablood.download | cut -d' ' -f1)
else
  got=$(shasum -a 256 supablood.download | cut -d' ' -f1)
fi
rm -f supablood.sums
if [ -z "$want" ] || [ "$want" != "$got" ]; then
  rm -f supablood.download
  echo "The download does not match its checksum, so it was not installed." >&2
  exit 1
fi
mv supablood.download supablood
chmod +x supablood
echo "Done. Run ./supablood"
