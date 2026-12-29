#!/usr/bin/env bash
# new_lab.sh — scaffold a demolab experiment directory.
# Usage: new_lab.sh <lab-name> [target-dir]
set -euo pipefail

NAME="${1:?usage: new_lab.sh <lab-name> [target-dir]}"
DEST="${2:-$NAME}"

if [ -e "$DEST" ]; then
  echo "refusing: $DEST already exists" >&2
  exit 2
fi

# Resolve the skill directory from this script's location.
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

mkdir -p "$DEST"
cp "$SKILL_DIR/TEMPLATE.md" "$DEST/REPORT.md"
cat > "$DEST/run.sh" <<EOF
#!/usr/bin/env bash
# Minimal repro for the hypothesis in REPORT.md. Keep it runnable in one command.
set -euo pipefail
echo "lab $NAME: replace this with the experiment"
EOF
chmod +x "$DEST/run.sh"
cat > "$DEST/hypothesis.txt" <<EOF
<X will behave Y because mechanism>
falsification threshold: <number>
EOF

echo "scaffolded $DEST/"
echo "  REPORT.md      — fill after measuring"
echo "  hypothesis.txt — state it before building"
echo "  run.sh         — the minimal repro"
