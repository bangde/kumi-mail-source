#!/usr/bin/env bash
# Makes Google's server sign-in for Janet. Run it in Google Cloud Shell, signed in as an owner of the project:
#   bash google-sign-in.sh <project id>
# It makes one service account that may only ask Google's AI models, and downloads its key file.
# Choose that file in Kumi Mail: Admin > AI providers > Gemini on Google Cloud, then delete it from the computer.
set -euo pipefail
PROJECT="${1:?Usage: bash google-sign-in.sh <project id>}"
MODEL="${2:-gemini-3.8-flash}"
NAME=janet-mail
ACCOUNT="$NAME@$PROJECT.iam.gserviceaccount.com"
KEY="$HOME/janet-key.json"

gcloud services enable aiplatform.googleapis.com iam.googleapis.com --project="$PROJECT"
gcloud iam service-accounts describe "$ACCOUNT" --project="$PROJECT" >/dev/null 2>&1 \
  || gcloud iam service-accounts create "$NAME" --project="$PROJECT" --display-name="Janet in Kumi Mail"
gcloud iam roles describe janetAsk --project="$PROJECT" >/dev/null 2>&1 \
  || gcloud iam roles create janetAsk --project="$PROJECT" --title="Janet: ask the AI" --permissions=aiplatform.endpoints.predict --stage=GA
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$ACCOUNT" --role="projects/$PROJECT/roles/janetAsk" --condition=None >/dev/null

echo
echo "Where Google offers $MODEL to this project (200 = yes):"
for LOCATION in eu global; do
  HOST=aiplatform.googleapis.com
  [ "$LOCATION" = global ] || HOST="aiplatform.$LOCATION.rep.googleapis.com"
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "https://$HOST/v1/projects/$PROJECT/locations/$LOCATION/publishers/google/models/$MODEL:generateContent" \
    -H "Authorization: Bearer $(gcloud auth print-access-token)" -H 'Content-Type: application/json' \
    -d '{"contents":[{"role":"user","parts":[{"text":"Say hello."}]}]}')
  echo "  $LOCATION: $CODE"
done

echo "Kumi Mail needs eu: only there does Google promise where it works on the emails."

# By default Google keeps requests for up to 24 hours to answer faster, for some models on disk.
echo
CACHE="https://us-central1-aiplatform.googleapis.com/v1/projects/$PROJECT/cacheConfig"
curl -s -o /dev/null -X PATCH "$CACHE" -H "Authorization: Bearer $(gcloud auth print-access-token)" -H 'Content-Type: application/json' \
  -d "{\"name\":\"projects/$PROJECT/cacheConfig\",\"disableCache\":true}"
sleep 5
if curl -s "$CACHE" -H "Authorization: Bearer $(gcloud auth print-access-token)" | grep -q '"disableCache": *true'; then
  echo "Google's 24-hour cache is off for this project."
else
  echo "Google's 24-hour cache could NOT be turned off. Turn it off before clients get Janet."
fi

echo
if ! gcloud iam service-accounts keys create "$KEY" --iam-account="$ACCOUNT" --project="$PROJECT"; then
  echo
  echo "Google did not make the key file. The usual reason is your organisation's rule against such keys"
  echo "(iam.disableServiceAccountKeyCreation or iam.managed.disableServiceAccountKeyCreation)."
  echo "Nothing was changed about that rule. Read the message above before you change it."
  exit 1
fi
cloudshell download "$KEY"
echo "Done. Save the file that your browser offers. Then remove it here with: rm $KEY"
