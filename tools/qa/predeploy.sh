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
python3 parentcards.py
python3 aftertest.py
python3 settings.py
python3 simplemode.py
python3 simpletoday.py
[ "$QUICK" = 1 ] && { echo "PREDEPLOY OK (quick: real children not run)"; exit 0; }
# 14 Dec 2026: all five children side by side
for n in diligent average notest half skipper; do python3 realchild.py $n > /tmp/rc_$n.out 2>&1 & eval "P_$n=\$!"; done
for n in diligent average notest half skipper; do eval "wait \$P_$n" || { cat /tmp/rc_$n.out; exit 1; }; done
echo "PREDEPLOY OK"
