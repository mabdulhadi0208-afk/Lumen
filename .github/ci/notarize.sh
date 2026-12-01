#!/bin/bash
# CI helper: notarize one file with Apple and fail loudly unless Apple accepts it.
# usage: notarize.sh FILE   (a .zip of the app, or a signed .dmg)
# needs APPLE_ID, APPLE_APP_PASSWORD (an app-specific password) and APPLE_TEAM_ID in the environment.
# Apple usually answers in a few minutes but can take much longer: notarytool waits up to 40 minutes, and if the
# submission is still in progress then, it waits 30 more. A submission that never reached Apple (network) is retried
# once. Anything but "Accepted" prints Apple's log and exits 1, so nothing un-notarized is published as notarized.
# Not run under limit.sh: the step's own timeout-minutes is the outer limit.
F=$1
[ -f "$F" ] || { echo "notarize.sh: no file $F"; exit 1; }
[ -n "$APPLE_ID" ] && [ -n "$APPLE_APP_PASSWORD" ] && [ -n "$APPLE_TEAM_ID" ] || { echo "notarize.sh: APPLE_ID, APPLE_APP_PASSWORD and APPLE_TEAM_ID are required"; exit 1; }
AUTH=(--apple-id "$APPLE_ID" --password "$APPLE_APP_PASSWORD" --team-id "$APPLE_TEAM_ID")
OUT=$(mktemp)
field() { sed -nE "s/.*\"$1\" *: *\"([^\"]+)\".*/\1/p" "$OUT" | head -1; }
ID=""
for attempt in 1 2; do
  echo "notarizing $F (attempt $attempt)"
  xcrun notarytool submit "$F" "${AUTH[@]}" --wait --timeout 40m --output-format json > "$OUT"; RC=$?
  cat "$OUT"; echo
  ID=$(field id)
  [ -n "$ID" ] && break
  echo "::warning::the submission of $F did not reach Apple (exit $RC)"; sleep 20
done
[ -n "$ID" ] || { echo "::error::could not submit $F for notarization"; exit 1; }
if [ "$(field status)" = "In Progress" ] || [ -z "$(field status)" ]; then
  echo "still in progress, waiting longer for $ID"
  xcrun notarytool wait "$ID" "${AUTH[@]}" --timeout 30m --output-format json > "$OUT"; cat "$OUT"; echo
fi
if [ "$(field status)" != "Accepted" ]; then
  xcrun notarytool log "$ID" "${AUTH[@]}" || true
  echo "::error::Apple did not accept $F (status: $(field status), submission $ID)"
  exit 1
fi
echo "Apple accepted $F (submission $ID)"
rm -f "$OUT"
