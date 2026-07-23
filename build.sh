#!/usr/bin/env bash

PRODUCTION_CONFIG=$(cat <<'EOF'
const endPointConfig = {
  applicationId: "11c59c7d-8dec-4bf0-8ead-0788124d5798",
  graphicsServiceOrigin: "https://api.invicara.com",
  itemServiceOrigin: "https://api.invicara.com",
  passportServiceOrigin: "https://api.invicara.com",
  fileServiceOrigin: "https://api.invicara.com",
  datasourceServiceOrigin: "https://api.invicara.com",
  aisvcServiceOrigin: "https://api.invicara.com",
  baseRoot: `${window.location.protocol}//${window.location.host}${window.location.pathname}`
};
EOF
)
SANDBOX_CONFIG=$(cat <<'EOF'
const endPointConfig = {
  applicationId: "11c59c7d-8dec-4bf0-8ead-0788124d5798",
  graphicsServiceOrigin: "https://sandbox-api.invicara.com",
  itemServiceOrigin: "https://sandbox-api.invicara.com",
  passportServiceOrigin: "https://sandbox-api.invicara.com",
  fileServiceOrigin: "https://sandbox-api.invicara.com",
  datasourceServiceOrigin: "https://sandbox-api.invicara.com",
  aisvcServiceOrigin: "https://sandbox-api.invicara.com",
  baseRoot: `${window.location.protocol}//${window.location.host}${window.location.pathname}`
};
EOF
)
LOCAL_CONFIG=$(cat <<'EOF'
const endPointConfig = {
  applicationId: "11c59c7d-8dec-4bf0-8ead-0788124d5798",
  graphicsServiceOrigin: "https://sandbox-api.invicara.com",
  itemServiceOrigin: "https://sandbox-api.invicara.com",
  passportServiceOrigin: "https://sandbox-api.invicara.com",
  fileServiceOrigin: "https://sandbox-api.invicara.com",
  datasourceServiceOrigin: "https://sandbox-api.invicara.com",
  aisvcServiceOrigin: "https://sandbox-api.invicara.com",
  baseRoot: "http://localhost:8084/"
};
EOF
)

npm run build
rm ./build/config.js
rm ./build/version.js

echo "Writing version.js"
CURRENT_VERSION=$(node -p "require('./package.json').version")
VERSION_CONTENT='const version={version:"'$CURRENT_VERSION'",branch:"'$CF_PAGES_BRANCH'",git:"'$CF_PAGES_COMMIT_SHA'"};'
printf '%s\n' "$VERSION_CONTENT"
printf '%s\n' "$VERSION_CONTENT" > ./build/version.js

echo "Writing config.js for $CF_PAGES_BRANCH"

if [ "$CF_PAGES_BRANCH" == "PRODUCTION" ]; then
  # Write production config file
   printf '%s\n' "$PRODUCTION_CONFIG"
   printf '%s\n' "$PRODUCTION_CONFIG" > ./build/config.js

elif [ "$CF_PAGES_BRANCH" == "STAGING" ]; then
  # Write next release config file
   printf '%s\n' "$SANDBOX_CONFIG"
   printf '%s\n' "$SANDBOX_CONFIG" > ./build/config.js

elif [ "$CF_PAGES_BRANCH" == "NEXT-RELEASE" ]; then
  # Write next release config file
   printf '%s\n' "$SANDBOX_CONFIG"
   printf '%s\n' "$SANDBOX_CONFIG" > ./build/config.js

else
  # test
  printf '%s\n' "$LOCAL_CONFIG"
  printf '%s\n' "$LOCAL_CONFIG" > ./build/config.js
fi