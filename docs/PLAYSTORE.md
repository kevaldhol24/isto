# Publishing Ishto on Google Play

The steps only Keval can do (accounts, keys, the Console) in order, with what Claude already prepared. Tick them off here as you go so the next session knows where we are.

**Already done in the repo:** Android app (`app/`, Capacitor 9, target SDK 37), signed bundle CI (`.github/workflows/android.yml`), app icons, splash, store texts and graphics (`store/`), Data safety and content rating answers (`store/listing.md`). Privacy policy and terms: `privacy.html`, `terms.html` (stats/legal PR).

**App ID: `com.kditlabs.ishto`.** It is permanent once the first bundle is uploaded to Play. Change it before then if you want something else (in `app/capacitor.config.json`, `app/android/app/build.gradle` `namespace` + `applicationId`, the Java package folder, `strings.xml`, and the workflow's `packageName`).

## Status
- [ ] 1. Play Console developer account
- [ ] 2. Upload key created and saved in GitHub secrets
- [ ] 3. App created in Play Console
- [ ] 4. First signed bundle built and uploaded to Internal testing
- [ ] 5. App content forms filled
- [ ] 6. Store listing filled
- [ ] 7. Closed test: 12 testers for 14 days (personal accounts only)
- [ ] 8. Apply for production, then release
- [ ] 9. (Optional) automatic uploads from CI

## 1. Developer account (about 1–3 days)
1. Go to https://play.google.com/console/signup with the Google account you want to own the app.
2. Choose **Yourself** (personal) or **An organisation**.
   - **Personal:** one-time US$25, government ID check. New personal accounts must run a **closed test with at least 12 testers for 14 days in a row** before production (step 7). [Google's rule](https://support.google.com/googleplay/android-developer/answer/14151465)
   - **Organisation** (if KDIT Labs is a registered business): needs a D-U-N-S number and business verification, but **no 12-tester rule**.
3. Verify your identity and a contact phone. Your developer name (e.g. "KDIT Labs") shows on the store page.

## 2. Upload key (10 minutes, once)
Play App Signing (on by default) keeps the real app signing key at Google. You sign uploads with an **upload key**. If you ever lose it, Google can reset it, so it is not the end of the world, but keep it safe.

On your computer (needs Java; Android Studio includes `keytool`):
```bash
keytool -genkeypair -v -keystore ishto-upload.jks -alias upload \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Keval Dhol, O=KDIT Labs, C=IN"
# it asks for a password: use a long random one, same for key and store

base64 -w0 ishto-upload.jks > ishto-upload.b64      # macOS: base64 -i ishto-upload.jks -o ishto-upload.b64
```
Save `ishto-upload.jks` and the password in your password manager (never commit them; `.gitignore` blocks `*.jks`).

Then in GitHub: **repo › Settings › Secrets and variables › Actions › New repository secret**, add:
| Secret | Value |
|---|---|
| `ISHTO_KEYSTORE_BASE64` | contents of `ishto-upload.b64` |
| `ISHTO_KEYSTORE_PASSWORD` | the password |
| `ISHTO_KEY_ALIAS` | `upload` |
| `ISHTO_KEY_PASSWORD` | the password |

Delete `ishto-upload.b64` afterwards.

## 3. Create the app in Play Console
**Home › Create app**: name `Ishto: Cowrie Board Game`, default language English (United States) or English (India), **Game**, **Free**, tick the declarations. Free can never be changed to paid later (in-app purchases are still possible).

## 4. First bundle
1. GitHub: **Actions › Android app › Run workflow** (branch `main`, track `none` for this first one). Or push a tag that matches `app/package.json`'s version: `git tag v1.0.0 && git push origin v1.0.0`.
2. When it is green, open the run and download the **ishto-android-…** artifact. It has the signed `.aab` (for Play) and a debug `.apk` (install on your phone to try it).
3. Play Console › **Test and release › Testing › Internal testing › Create new release** › upload the `.aab`. Accept Play App Signing when asked. Release notes: `store/whatsnew/whatsnew-en-US`.
4. Add yourself as an internal tester (an email list), open the opt-in link on your phone and install from Play.

The first upload must be done by hand: Google's API can't create the first release of a new app.

## 5. App content (Policy › App content)
Copy the answers from `store/listing.md` › *App content answers*: privacy policy URL, ads (none), app access (no login), content rating questionnaire, target audience (13+), data safety, and the "no" declarations (news, government, financial, health).

**Data safety:** anonymous game stats are on by default, so the form says "collected, not shared, optional, analytics, deletable in the app". Exact answers in `store/listing.md`. Update the form before changing what stats send.

## 6. Store listing (Grow users › Store presence › Main store listing)
Paste the name, short and full description from `store/listing.md`; upload `store/icon-512.png`, `store/feature-graphic.png` and the screenshots in `store/screenshots/`.

## 7. Closed test (personal accounts)
1. **Testing › Closed testing › Create track** (or use "Alpha"), add a release with the same bundle (or promote from internal).
2. Testers: an email list or a Google Group. You need **12 or more opted in for 14 days straight**. Friends and family with Android phones: send them the opt-in link, ask them to install and keep it, and play a few games over the two weeks (Google asks what feedback you got).
3. Countries: pick India plus anywhere else you like.

## 8. Production
After 14 days, the Dashboard shows **Apply for production**. Answer the questions about the test (who tested, what you changed). Review usually takes a few days. Then **Production › Create release** (promote the tested bundle), roll out.

## 9. Automatic uploads (optional, after the first release)
1. Google Cloud console: create a project › enable **Google Play Android Developer API** › create a **service account** › create a JSON key.
2. Play Console › **Users and permissions › Invite new users** › the service account email › app permissions for Ishto: *Release to testing tracks* (and *Release to production* if you want).
3. GitHub secret `PLAY_SERVICE_ACCOUNT_JSON` = the whole JSON file.
4. Now **Run workflow** with a track (internal/alpha/beta/production) uploads the bundle for you. Tags upload to internal. Keep status `draft` until the app has been published once, then `completed`.

## Test releases without signing keys
Every push to `main` publishes a pre-release `v<version>-preview.<build>` with the APK under **Releases**. **Actions › Android app › Run workflow** (keep "Also publish a GitHub Release" ticked) builds and publishes a release: `v<version>` when signed, `v<version>-preview.<build>` while the signing secrets are missing. Or push a tag yourself. A tag with a suffix, like `v1.0.0-preview.1`, or any tag while the `ISHTO_*` secrets are missing, makes a GitHub **pre-release** with the debug APK (install it straight on a phone) and an unsigned bundle. Nothing goes to Play. The part before the dash must match `app/package.json`'s version.

## Releasing an update
1. Bump `version` in `app/package.json` (e.g. 1.0.1) and write `store/whatsnew/whatsnew-en-US`.
2. Merge to `main`, then tag: `git tag v1.0.1 && git push origin v1.0.1`.
3. CI builds the signed bundle (version code goes up by itself) and attaches it to a GitHub Release, and uploads it to Play if step 9 is set up.

**Bot retuning does not need a release:** the app reads the live config from the stats Worker at start-up (on top of its bundled `tuning.json`), so retuning is a config change, not a new build. Only code or art changes need a new build.
