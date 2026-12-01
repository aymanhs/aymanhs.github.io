#!/bin/bash
# Symlink this extension into VS Code (Remote/WSL aware), then reload the window.
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT="$HOME/.vscode/extensions"
[ -d "$HOME/.vscode-server/extensions" ] && EXT="$HOME/.vscode-server/extensions"
rm -rf "$EXT/gridlang-0.1.0"
ln -s "$DIR" "$EXT/gridlang-0.1.0"
echo "linked $EXT/gridlang-0.1.0 -> $DIR (Developer: Reload Window)"
