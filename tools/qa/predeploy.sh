#!/bin/sh
# Run before every deploy. Any failure stops the deploy.
# 1) the plan rules on their own  2) every test type × stage × status against the doc's rules
# 3) every screen opens with no errors  4) four real children working night after night (about 10 min)
set -e
cd "$(dirname "$0")"
mkdir -p shots
node plan.test.mjs
python3 matrix.py
python3 sweep.py | tee /tmp/sweep.out
grep -q "ALL ERRORS \[\]" /tmp/sweep.out
[ "$QUICK" = 1 ] && { echo "PREDEPLOY OK (quick: real children not run)"; exit 0; }
python3 realchild.py diligent average notest > /tmp/rc1.out 2>&1 & P1=$!
python3 realchild.py half skipper > /tmp/rc2.out 2>&1 & P2=$!
wait $P1 || { cat /tmp/rc1.out; exit 1; }
wait $P2 || { cat /tmp/rc2.out; exit 1; }
echo "PREDEPLOY OK"
