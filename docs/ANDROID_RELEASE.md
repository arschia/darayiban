# Darayiban Android release

The Android package is app.darayiban.mobile. Preserve this ID, the signing key and the SMS plugin's private data. A clean release runner must never sign with a generated debug key.

## Migration from the old installer

The published android-v1.1.1 APK has versionCode 3. Its SHA-256 is 27b4ddd96e07a361feb5d699c8e4f7caf2ee1536d4846c66c975078b6035da69. Android build-tools 35.0.0 apksigner verified a v2 signature with CN=Android Debug. The signing certificate SHA-256 is de818e21684041df663059b743a413b2ea2774566563f5aabef0a8028e59f058.

Android normally rejects updates signed by a different key. Wait until pending uploads reach zero, review failures and verify transactions on the website before uninstalling. Uninstalling clears the app's unsent SMS queue, local sign-in and activation token. It does not erase synced server data or the phone's SMS inbox. Sign in again, activate automatic SMS capture and grant RECEIVE_SMS. Do not expect old messages to replay. Keep the same release signing key for every later update.

## One-time setup before merging the Android change

Use PowerShell, JDK 21 and GitHub CLI. Create the key outside the checkout. Replace E: with a mounted encrypted offline drive. Do not repeat key generation if a release key already exists. Save the passwords separately in a password manager. Use strong ASCII passwords and enter the store and key passwords at keytool prompts. Do not put passwords in a command, source file or chat.

```powershell
$ErrorActionPreference = "Stop"
$repo = "arschia/darayiban"
$alias = "darayiban-release"
$dir = Join-Path $HOME ".darayiban-signing"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$key = Join-Path $dir "darayiban-release.jks"
if (Test-Path $key) { throw "Existing keystore. Do not overwrite." }
keytool -genkeypair -keystore $key -storetype JKS -alias $alias -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 12000
if ($LASTEXITCODE) { throw "Key generation failed" }
$backup = "E:\Darayiban\darayiban-release.jks"
New-Item -ItemType Directory -Force -Path (Split-Path $backup) | Out-Null
if (Test-Path $backup) { throw "Backup already exists" }
Copy-Item -LiteralPath $key -Destination $backup
if ((Get-FileHash $key).Hash -ne (Get-FileHash $backup).Hash) { throw "Backup mismatch" }
keytool -list -keystore $backup -alias $alias
if ($LASTEXITCODE) { throw "Backup verification failed" }
$cert = Join-Path $dir "release.cer"
keytool -exportcert -keystore $key -alias $alias -file $cert
if ($LASTEXITCODE) { throw "Certificate export failed" }
$fingerprint = (Get-FileHash $cert -Algorithm SHA256).Hash.ToLowerInvariant()
gh auth login
[Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | gh secret set ANDROID_KEYSTORE_BASE64 --repo $repo
if ($LASTEXITCODE) { throw "Keystore upload failed" }
$alias | gh secret set ANDROID_KEY_ALIAS --repo $repo
gh secret set ANDROID_STORE_PASSWORD --repo $repo
gh secret set ANDROID_KEY_PASSWORD --repo $repo
gh variable set ANDROID_CERT_SHA256 --body $fingerprint --repo $repo
gh secret list --repo $repo
gh variable get ANDROID_CERT_SHA256 --repo $repo
```

The two password commands prompt locally. If you used the same password for both prompts, enter it twice. Confirm the public certificate fingerprint matches. Disconnect the backup drive. Review changes to the workflow and signing code before allowing them onto main.

## Release order

1. Update both fields in android-version.json, add the matching English release notes in docs/ANDROID_<versionName>.md and reset android-download.json to the JSON literal null. The workflow derives the tag, filename and notes path. PRs compare both fields with the base and build unsigned Release plus Debug without signing secrets. A main push compares with the previous main commit. Avoid combining this with a pin change.
2. After review and setup, merging the app changes into main starts the signing and release workflow. Until the release is pinned, both website buttons show an explicit pending state. No old installer is copied. A duplicate release fails. If a signing step fails before publication, fix the secret and rerun that failed workflow for the same commit.
3. After publication, run the following in a clean up-to-date main checkout. Inspect the tag and target commit, verify the APK certificate and checksum, and confirm the manifest matches. Set ANDROID_HOME to your SDK location or adjust the build-tools directory. The public certificate fingerprint must match the independent offline record.

```powershell
$ErrorActionPreference = "Stop"
$repo = "arschia/darayiban"
$v = Get-Content -Raw android-version.json | ConvertFrom-Json
$tag = "android-v$($v.versionName)"
$apk = "darayiban-android-$($v.versionName).apk"
$tmp = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
gh release view $tag --repo $repo
gh release download $tag --repo $repo --dir $tmp.FullName --pattern $apk --pattern android-download.json
if ($LASTEXITCODE) { throw "Release download failed" }
$file = Join-Path $tmp.FullName $apk
$pin = Get-Content -Raw (Join-Path $tmp.FullName "android-download.json") | ConvertFrom-Json
if ($pin.asset -cne $apk -or $pin.size -ne (Get-Item $file).Length -or $pin.sha256 -ne (Get-FileHash $file).Hash) { throw "Release mismatch" }
$tools = Join-Path $env:ANDROID_HOME "build-tools\35.0.0"
$expected = (Get-FileHash (Join-Path $HOME ".darayiban-signing\release.cer")).Hash.ToLowerInvariant()
$signers = & "$tools\apksigner.bat" verify --verbose --print-certs $file
if ($LASTEXITCODE -or $signers -notcontains "Number of signers: 1" -or $signers -notcontains "Signer #1 certificate SHA-256 digest: $expected") { throw "Signature mismatch" }
$manifest = & "$tools\aapt.exe" dump badging $file
if ($LASTEXITCODE -or !$manifest[0].StartsWith("package: name='app.darayiban.mobile' versionCode='$($v.versionCode)' versionName='$($v.versionName)'")) { throw "Unexpected package or version" }
git switch -c "release/pin-$tag"
if ($LASTEXITCODE) { throw "Could not create pin branch" }
Copy-Item (Join-Path $tmp.FullName "android-download.json") .\android-download.json
npm ci
if ($LASTEXITCODE) { throw "Dependency installation failed" }
npm run build:vercel
if ($LASTEXITCODE) { throw "Web verification failed" }
git add -- android-download.json
git commit -m "Pin verified $tag web installer"
git push -u origin HEAD
gh pr create --base main --title "Pin verified $tag web installer" --body "Checks the release size and SHA-256 on every production build."
```

4. Review and merge only the pin file. This file is excluded from Android workflow triggers. Web builds fetch the versioned release asset and fail on missing, invalid or mismatched downloads. Check both web download links after the production build. A failed deployment leaves the previous live deployment unchanged.

## Local checks and phone acceptance

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run android:sync
Push-Location android
.\gradlew.bat testDebugUnitTest lintDebug assembleRelease
Pop-Location
```

Without signing environment variables the local Release artifact is unsigned. Use the verified production-signed artifact for acceptance.

- Fresh install, then email login, logout and Google login with the app running and terminated. Allow app.darayiban.mobile://auth/callback in Supabase Auth redirect URLs. Check cancellation and retry.
- Activate SMS, grant permission, receive a supported message, confirm one transaction, test offline queue and reconnect.
- Check dashboard, assistant, transactions, calendar, debts, live asset prices, budgets, SMS, alert preferences and history, agent connections, install screen and trash in both themes. Check status bar, keyboard, bottom bar and Back. Confirm synced bank rows appear without a phone bank-login panel.
- Immediate web push requires a supported browser. This APK does not add native push. Agent connections require the separate MCP backend and schema to be live.
- Install the next higher signed build over this one without uninstalling. Confirm data, login, SMS activation and queued work survive.
