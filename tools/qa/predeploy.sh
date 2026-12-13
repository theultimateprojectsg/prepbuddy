#!/bin/sh
# Run before every deploy. Any failure stops the deploy.
# 1) the plan rules on their own  2) every test type × stage × status against the doc's rules  3) every screen opens with no errors
set -e
cd "$(dirname "$0")"
mkdir -p shots
node plan.test.mjs
python3 matrix.py
python3 sweep.py | tee /tmp/sweep.out
grep -q "ALL ERRORS \[\]" /tmp/sweep.out
echo "PREDEPLOY OK"
